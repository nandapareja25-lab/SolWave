-- ============================================================================
-- Sincronización del catálogo con Stripe (producción).
--  * Supabase es la fuente de verdad: Stripe solo refleja nombre, descripción, foto y precio.
--  * stripe_products: un producto de Stripe por pieza publicada (o por la bolsa de regalo).
--  * stripe_prices: cada precio creado en Stripe (historial). Solo uno activo por variante/bolsa.
--    Un cambio de precio crea un precio nuevo y desactiva el anterior (Stripe no permite editar montos).
--  * Solo el equipo lo lee; se escribe únicamente con las funciones de abajo (equipo con 2 pasos).
--  * Nada de costos ni márgenes viaja a Stripe.
-- ============================================================================
create table public.stripe_products (
  entity            text not null check (entity in ('product', 'addon')),
  entity_id         uuid not null,
  stripe_product_id text,
  status            text not null default 'pending' check (status in ('pending', 'synced', 'error', 'archived')),
  synced_hash       text,
  last_error        text check (last_error is null or length(last_error) <= 500),
  last_synced_at    timestamptz,
  livemode          boolean,
  updated_at        timestamptz not null default now(),
  primary key (entity, entity_id)
);
create unique index stripe_products_stripe_id on public.stripe_products (stripe_product_id) where stripe_product_id is not null;

create table public.stripe_prices (
  stripe_price_id text primary key,
  entity          text not null check (entity in ('variant', 'addon')),
  entity_id       uuid not null,
  amount_cents    integer not null check (amount_cents >= 0),
  active          boolean not null default true,
  livemode        boolean,
  created_at      timestamptz not null default now(),
  deactivated_at  timestamptz
);
create unique index stripe_prices_one_active on public.stripe_prices (entity, entity_id) where active;
create index stripe_prices_entity on public.stripe_prices (entity, entity_id, created_at desc);

alter table public.stripe_products enable row level security;
alter table public.stripe_prices enable row level security;
create policy stripe_products_staff_read on public.stripe_products for select to authenticated using ((select public.is_staff()));
create policy stripe_prices_staff_read on public.stripe_prices for select to authenticated using ((select public.is_staff()));

-- Lo que hay que reflejar en Stripe, con su estado de sincronización. Sin costos.
-- Incluye: piezas publicadas con precio, piezas que estuvieron en Stripe y ya no se venden (para archivarlas)
-- y la bolsa de regalo. Excluye materiales, componentes reservados, regalos, archivadas nunca sincronizadas
-- y pulseras pendientes (todas siguen en borrador).
create or replace function public.admin_stripe_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(x order by x ->> 'kind', x ->> 'name') from (
      select jsonb_build_object(
        'kind', 'product', 'id', p.id, 'status', p.status,
        'name', es.name, 'name_en', en.name,
        'description', coalesce(nullif(es.short_description, ''), left(es.description_md, 300)),
        'category', ct.name,
        'image_path', (select coalesce(m.variants ->> '800', m.storage_path) from public.product_media m
                        where m.product_id = p.id order by m.position, m.created_at limit 1),
        'variants', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'sku', v.sku, 'code', v.internal_code,
                        'title', v.title, 'price_cents', v.price_cents,
                        'stripe_price_id', sp.stripe_price_id, 'stripe_amount', sp.amount_cents) order by v.position, v.sku), '[]'::jsonb)
                       from public.product_variants v
                       left join public.stripe_prices sp on sp.entity = 'variant' and sp.entity_id = v.id and sp.active
                      where v.product_id = p.id and v.is_active and v.price_cents > 0),
        'sync', (select to_jsonb(s) - 'entity' - 'entity_id' from public.stripe_products s where s.entity = 'product' and s.entity_id = p.id)
      ) x
      from public.products p
      left join public.product_translations es on es.product_id = p.id and es.locale = 'es'
      left join public.product_translations en on en.product_id = p.id and en.locale = 'en'
      left join public.category_translations ct on ct.category_id = p.primary_category_id and ct.locale = 'es'
      where (p.status = 'active' and exists (select 1 from public.product_variants v where v.product_id = p.id and v.is_active and v.price_cents > 0))
         or exists (select 1 from public.stripe_products s where s.entity = 'product' and s.entity_id = p.id and s.status <> 'archived')
      union all
      select jsonb_build_object(
        'kind', 'addon', 'id', a.id, 'status', case when a.is_active then 'active' else 'draft' end,
        'name', a.name ->> 'es', 'name_en', a.name ->> 'en', 'description', a.description ->> 'es', 'category', 'Complementos',
        'image_path', a.image_path,
        'variants', jsonb_build_array(jsonb_build_object('id', a.id, 'sku', a.sku, 'code', null, 'title', null, 'price_cents', a.price_cents,
                       'stripe_price_id', sp.stripe_price_id, 'stripe_amount', sp.amount_cents)),
        'sync', (select to_jsonb(s) - 'entity' - 'entity_id' from public.stripe_products s where s.entity = 'addon' and s.entity_id = a.id)
      )
      from public.store_addons a
      left join public.stripe_prices sp on sp.entity = 'addon' and sp.entity_id = a.id and sp.active
      where a.price_cents > 0 and (a.is_active or exists (select 1 from public.stripe_products s where s.entity = 'addon' and s.entity_id = a.id and s.status <> 'archived'))
    ) q), '[]'::jsonb) end;
$$;

-- Guarda el resultado de un intento (éxito o error). Un precio nuevo pasa a ser el único activo.
create or replace function public.admin_stripe_record(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_entity text := p ->> 'entity';
  v_id uuid := (p ->> 'entity_id')::uuid;
  v_price jsonb;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_entity not in ('product', 'addon') then raise exception 'INVALID'; end if;

  insert into public.stripe_products as s (entity, entity_id, stripe_product_id, status, synced_hash, last_error, last_synced_at, livemode, updated_at)
  values (v_entity, v_id, nullif(p ->> 'stripe_product_id', ''), p ->> 'status', nullif(p ->> 'hash', ''),
          left(nullif(p ->> 'error', ''), 500), case when p ->> 'status' <> 'error' then now() end,
          (p ->> 'livemode')::boolean, now())
  on conflict (entity, entity_id) do update set
    stripe_product_id = coalesce(excluded.stripe_product_id, s.stripe_product_id),
    status = excluded.status,
    synced_hash = case when excluded.status = 'error' then s.synced_hash else excluded.synced_hash end,
    last_error = excluded.last_error,
    last_synced_at = coalesce(excluded.last_synced_at, s.last_synced_at),
    livemode = coalesce(excluded.livemode, s.livemode),
    updated_at = now();

  for v_price in select * from jsonb_array_elements(coalesce(p -> 'prices', '[]'::jsonb)) loop
    if not exists (select 1 from public.stripe_prices where stripe_price_id = v_price ->> 'stripe_price_id') then
      update public.stripe_prices set active = false, deactivated_at = now()
       where entity = v_price ->> 'entity' and entity_id = (v_price ->> 'entity_id')::uuid and active;
      insert into public.stripe_prices (stripe_price_id, entity, entity_id, amount_cents, livemode)
      values (v_price ->> 'stripe_price_id', v_price ->> 'entity', (v_price ->> 'entity_id')::uuid,
              (v_price ->> 'amount_cents')::integer, (p ->> 'livemode')::boolean);
    end if;
  end loop;
end $$;

revoke all on function public.admin_stripe_catalog() from public, anon;
revoke all on function public.admin_stripe_record(jsonb) from public, anon;
grant execute on function public.admin_stripe_catalog() to authenticated;
grant execute on function public.admin_stripe_record(jsonb) to authenticated;
