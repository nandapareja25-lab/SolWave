-- =============================================================================
-- Fase 1 · Control manual del lanzamiento (aprobado por la dueña, 29-nov-2026)
--  * Cuatro modos: próximamente · catálogo · venta activa · mantenimiento.
--  * La tienda NUNCA se abre sola por fecha: store_settings.live_at pasa a ser solo una
--    "fecha anunciada" opcional (para mostrar una cuenta regresiva).
--  * "Venta activa" exige requisitos indispensables, comprobados en la base (no solo en pantalla).
--  * Capacidades públicas (¿se puede comprar?, ¿hay envíos?, ¿hay certificados?) para que la tienda
--    no prometa funciones que todavía no existen.
-- =============================================================================

-- 1) Configuración del negocio: impuestos (por definir) y capacidades que activa el sistema -------------
alter table public.business_settings
  add column if not exists tax_mode text not null default 'undecided'
    check (tax_mode in ('undecided', 'stripe_tax', 'manual_rates', 'not_collected')),
  -- Las tres siguientes las enciende el propio sistema cuando la función existe y está verificada
  -- (pago: fase 5 · correos: fase 5 · certificados: fase 4). Nadie las enciende "a mano" para aparentar.
  add column if not exists payments_ready boolean not null default false,
  add column if not exists email_ready boolean not null default false,
  add column if not exists certificates_ready boolean not null default false;

comment on column public.store_settings.live_at is
  'Fecha anunciada del lanzamiento (opcional). Solo informativa: la tienda no se abre sola.';

-- 2) Requisitos para vender (lista con estado de cada uno) -------------------------------------------
create or replace function public._store_readiness()
returns jsonb language sql stable security definer set search_path = '' as $$
  with b as (select * from public.business_settings where id = 1),
       s as (select * from public.store_settings where id = 1),
       legal_missing as (
         select coalesce(jsonb_agg(k order by k), '[]'::jsonb) ks from unnest(array[
           'privacy','cookies','terms','shipping','returns','refunds','warranty','contact']::public.page_kind[]) k
         where not exists (
           select 1 from public.pages p join public.page_versions v on v.page_id = p.id and v.locale = 'es'
            where p.kind = k and p.region_code is null and p.is_published and v.effective_at <= now())),
       sellable as (
         select count(*) n from public.products p
           join public.product_variants v on v.product_id = p.id and v.is_active
           join public.variant_costs c on c.variant_id = v.id and c.is_current
          where p.status = 'active' and v.price_cents > 0 and c.total_unit_cost_cents is not null),
       below_cost as (
         select count(*) n from public.products p
           join public.product_variants v on v.product_id = p.id and v.is_active
           join public.variant_costs c on c.variant_id = v.id and c.is_current
          where p.status = 'active' and c.total_unit_cost_cents is not null and v.price_cents < c.total_unit_cost_cents),
       checks as (
         select * from (values
           (1, 'payments', 'Pago en línea conectado y verificado (Stripe)', (select payments_ready from b)),
           (2, 'email', 'Correos de confirmación de pedido funcionando', (select email_ready from b)),
           (3, 'products', 'Al menos una pieza activa con precio y costo', (select n > 0 from sellable)),
           (4, 'pricing', 'Ninguna pieza activa por debajo de su costo', (select n = 0 from below_cost)),
           (5, 'shipping', 'Al menos un método de envío activo con tiempos de entrega', exists (
              select 1 from public.shipping_methods m where m.is_active and m.eta_min_days is not null and m.eta_max_days is not null
                and (m.type = 'free' or m.price_cents > 0))),
           (6, 'tax', 'Impuestos definidos', (select tax_mode <> 'undecided' from b)),
           (7, 'legal', 'Políticas legales publicadas', (select jsonb_array_length(ks) = 0 from legal_missing)),
           (8, 'business', 'Nombre legal, correo de contacto y correo de privacidad', (select legal_name is not null and contact_email is not null and privacy_email is not null from s))
         ) x(ord, key, label, ok))
  select jsonb_build_object(
    'ready', bool_and(ok),
    'checks', jsonb_agg(jsonb_build_object('key', key, 'label', label, 'ok', ok) order by ord),
    'legal_missing', (select ks from legal_missing))
  from checks;
$$;
revoke all on function public._store_readiness() from public, anon, authenticated;
grant execute on function public._store_readiness() to service_role;

-- Para el panel (solo administración)
create or replace function public.admin_store_readiness()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return public._store_readiness();
end $$;
revoke all on function public.admin_store_readiness() from public, anon;
grant execute on function public.admin_store_readiness() to authenticated, service_role;

-- 3) La base impide abrir la venta si falta un requisito (aunque alguien salte la pantalla) -------------
create or replace function public.store_settings_guard_live()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if new.store_mode = 'live' and old.store_mode is distinct from 'live' then
    r := public._store_readiness();
    if not (r ->> 'ready')::boolean then
      raise exception 'STORE_NOT_READY' using errcode = 'P0001',
        detail = (select string_agg(c ->> 'key', ',') from jsonb_array_elements(r -> 'checks') c where not (c ->> 'ok')::boolean);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists store_settings_guard_live on public.store_settings;
create trigger store_settings_guard_live before update of store_mode on public.store_settings
  for each row execute function public.store_settings_guard_live();

-- 4) Modo efectivo: sin apertura automática + capacidades públicas -------------------------------------
create or replace function public.effective_store_mode(p_now timestamptz default now())
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mode', s.store_mode::text,
    'live_at', s.live_at,               -- fecha anunciada (solo informativa)
    'timezone', s.timezone,
    -- Solo se puede comprar en "venta activa" y con el pago verificado.
    'can_sell', s.store_mode = 'live' and b.payments_ready,
    'shipping_ready', exists (select 1 from public.shipping_methods m where m.is_active and m.eta_min_days is not null),
    'certificates_ready', b.certificates_ready)
  from public.store_settings s cross join public.business_settings b
  where s.id = 1 and b.id = 1;
$$;
grant execute on function public.effective_store_mode(timestamptz) to anon, authenticated, service_role;
