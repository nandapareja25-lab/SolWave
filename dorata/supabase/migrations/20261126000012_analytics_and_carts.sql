-- =============================================================================
-- D'ORATA — Analítica propia (tipo Shopify) y carritos en Supabase
-- -----------------------------------------------------------------------------
-- Principios:
--   * Sin datos personales: nunca IP, ni texto completo del navegador, ni nombres. Solo categoría de dispositivo,
--     navegador, país/estado (de Cloudflare) y origen del tráfico.
--   * Visitas y eventos SOLO con consentimiento de analítica (lo decide la tienda antes de llamar; GPC/DNT = no).
--   * Carritos: esenciales para vender → se registran siempre, con un id aleatorio y sin datos personales.
--     El correo para recuperación solo se guarda desde el checkout del servidor, con consentimiento (fase 4).
--   * Lectura: solo dueña/administración (con verificación en dos pasos). Escritura: solo por funciones.
--   * Retención: el detalle se borra a los N días (90 por defecto); quedan los totales diarios.
-- =============================================================================

-- 1) Ajustes editables desde el panel -------------------------------------------------------------
alter table public.business_settings
  add column cart_abandon_minutes integer not null default 60 check (cart_abandon_minutes between 15 and 10080),
  add column session_timeout_minutes integer not null default 30 check (session_timeout_minutes between 5 and 240),
  add column analytics_retention_days integer not null default 90 check (analytics_retention_days between 30 and 730);

-- 2) Sesiones anónimas (una visita; se cierra tras N minutos sin actividad) ----------------------
create table public.analytics_sessions (
  id              uuid primary key,                 -- aleatorio, generado en el navegador
  started_at      timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  landing_path    text check (landing_path is null or length(landing_path) <= 300),
  source          text not null default 'directo' check (length(source) <= 40),
  medium          text check (medium is null or length(medium) <= 40),
  campaign        text check (campaign is null or length(campaign) <= 80),
  referrer_domain text check (referrer_domain is null or length(referrer_domain) <= 120),
  device          text not null default 'other' check (device in ('mobile', 'tablet', 'desktop', 'other')),
  browser         text check (browser is null or length(browser) <= 30),
  country         char(2) check (country is null or country ~ '^[A-Z]{2}$'),
  region          text check (region is null or length(region) <= 60),
  page_views      integer not null default 0
);
create index analytics_sessions_started on public.analytics_sessions (started_at);
create index analytics_sessions_last_seen on public.analytics_sessions (last_seen_at);

-- 3) Eventos (qué pasó en cada visita) ------------------------------------------------------------
create table public.analytics_events (
  id          bigint generated always as identity primary key,
  session_id  uuid not null references public.analytics_sessions (id) on delete cascade,
  type        text not null check (type in ('page_view', 'product_view', 'add_to_cart', 'remove_from_cart', 'checkout_started', 'order_completed')),
  occurred_at timestamptz not null default now(),
  path        text check (path is null or length(path) <= 300),
  product_id  uuid references public.products (id) on delete set null,
  variant_id  uuid references public.product_variants (id) on delete set null,
  quantity    integer check (quantity is null or quantity between 1 and 50),
  value_cents integer check (value_cents is null or value_cents >= 0)
);
create index analytics_events_time on public.analytics_events (occurred_at);
create index analytics_events_type_time on public.analytics_events (type, occurred_at);
create index analytics_events_session on public.analytics_events (session_id);
create index analytics_events_product on public.analytics_events (product_id) where product_id is not null;

-- 4) Carritos anónimos ----------------------------------------------------------------------------
create table public.carts (
  id                   uuid primary key,              -- aleatorio, generado en el navegador
  session_id           uuid references public.analytics_sessions (id) on delete set null, -- solo con consentimiento
  status               text not null default 'active' check (status in ('active', 'abandoned', 'converted', 'emptied')),
  created_at           timestamptz not null default now(),
  last_activity_at     timestamptz not null default now(),
  abandoned_at         timestamptz,
  converted_at         timestamptz,
  order_id             uuid references public.orders (id) on delete set null,
  item_count           integer not null default 0 check (item_count >= 0),
  subtotal_cents       integer not null default 0 check (subtotal_cents >= 0),
  -- Recuperación por email (PREPARADO, sin envíos): solo se llena desde el checkout del servidor.
  email                extensions.citext,
  recovery_consent     boolean not null default false,
  recovery_consent_at  timestamptz,
  recovery_status      text not null default 'not_eligible'
                         check (recovery_status in ('not_eligible', 'eligible', 'sent', 'recovered', 'opted_out')),
  recovery_sent_at     timestamptz,
  check (not recovery_consent or email is not null)
);
create index carts_status_activity on public.carts (status, last_activity_at);
create index carts_abandoned_at on public.carts (abandoned_at) where abandoned_at is not null;
create index carts_session on public.carts (session_id);

create table public.cart_items (
  cart_id          uuid not null references public.carts (id) on delete cascade,
  variant_id       uuid not null references public.product_variants (id) on delete cascade,
  quantity         integer not null check (quantity between 1 and 20),
  unit_price_cents integer not null check (unit_price_cents >= 0),  -- precio del servidor en ese momento
  added_at         timestamptz not null default now(),
  primary key (cart_id, variant_id)
);
create index cart_items_variant on public.cart_items (variant_id);

-- 5) Totales diarios (se conservan cuando el detalle se borra) -----------------------------------
create table public.analytics_daily (
  day       date not null,
  metric    text not null check (metric in ('visitors', 'page_views', 'source', 'device', 'country')),
  dimension text not null default '',
  value     bigint not null default 0,
  primary key (day, metric, dimension)
);

-- 6) Seguridad: nadie lee ni escribe directo; solo administración lee -----------------------------
do $$
declare t text;
begin
  foreach t in array array['analytics_sessions', 'analytics_events', 'carts', 'cart_items', 'analytics_daily'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy "admin read %1$s" on public.%1$I for select to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;

-- 7) Registrar visita y eventos (la tienda llama solo si hay consentimiento) ----------------------
-- Devuelve el id de sesión vigente: si la anterior venció por inactividad, abre una nueva.
create or replace function public.track_activity(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_sid uuid := nullif(p ->> 'session_id', '')::uuid;
  v_timeout integer;
  v_last timestamptz;
  v_meta jsonb := coalesce(p -> 'meta', '{}'::jsonb);
  e jsonb;
  v_n integer := 0;
  v_pv integer := 0;
  v_type text;
  v_product uuid;
  v_variant uuid;
begin
  if jsonb_typeof(coalesce(p -> 'events', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'events', '[]'::jsonb)) > 20 then
    raise exception 'INVALID_EVENTS';
  end if;
  select session_timeout_minutes into v_timeout from public.business_settings where id = 1;
  v_timeout := coalesce(v_timeout, 30);

  if v_sid is not null then
    select last_seen_at into v_last from public.analytics_sessions where id = v_sid;
  end if;
  if v_sid is null or (v_last is not null and v_last < now() - make_interval(mins => v_timeout)) then
    v_sid := gen_random_uuid();   -- sesión nueva (la anterior se cerró por inactividad)
    v_last := null;
  end if;
  if v_last is null then
    insert into public.analytics_sessions (id, landing_path, source, medium, campaign, referrer_domain, device, browser, country, region)
    values (v_sid, left(v_meta ->> 'landing_path', 300), coalesce(left(v_meta ->> 'source', 40), 'directo'), left(v_meta ->> 'medium', 40),
            left(v_meta ->> 'campaign', 80), left(v_meta ->> 'referrer_domain', 120),
            case when v_meta ->> 'device' in ('mobile', 'tablet', 'desktop') then v_meta ->> 'device' else 'other' end,
            left(v_meta ->> 'browser', 30),
            case when (v_meta ->> 'country') ~ '^[A-Z]{2}$' then v_meta ->> 'country' end, left(v_meta ->> 'region', 60))
    on conflict (id) do nothing;
  end if;

  -- freno ante abusos: como máximo 600 eventos por visita en 10 minutos
  if (select count(*) from public.analytics_events where session_id = v_sid and occurred_at > now() - interval '10 minutes') < 600 then
    for e in select * from jsonb_array_elements(coalesce(p -> 'events', '[]'::jsonb)) loop
      v_type := e ->> 'type';
      if v_type = 'heartbeat' then continue; end if;   -- solo mantiene viva la visita
      if v_type not in ('page_view', 'product_view', 'add_to_cart', 'remove_from_cart') then continue; end if;
      v_product := (select id from public.products where id = nullif(e ->> 'product_id', '')::uuid);
      v_variant := (select id from public.product_variants where id = nullif(e ->> 'variant_id', '')::uuid);
      if v_product is null and v_variant is not null then
        v_product := (select product_id from public.product_variants where id = v_variant);
      end if;
      insert into public.analytics_events (session_id, type, path, product_id, variant_id, quantity)
      values (v_sid, v_type, left(e ->> 'path', 300), v_product, v_variant,
              case when (e ->> 'quantity') ~ '^[0-9]{1,2}$' and (e ->> 'quantity')::int between 1 and 50 then (e ->> 'quantity')::int end);
      v_n := v_n + 1;
      if v_type = 'page_view' then v_pv := v_pv + 1; end if;
    end loop;
  end if;

  update public.analytics_sessions set last_seen_at = now(), page_views = page_views + v_pv where id = v_sid;
  return v_sid;
end $$;

-- 8) Sincronizar el carrito (esencial). Precios SIEMPRE del servidor, nunca del navegador. --------
create or replace function public.cart_sync(p_cart uuid, p_session uuid, p_items jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  i jsonb;
  v_variant uuid;
  v_price integer;
  v_qty integer;
  v_count integer;
  v_sub integer;
begin
  if p_cart is null then raise exception 'CART_REQUIRED'; end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 30 then
    raise exception 'INVALID_ITEMS';
  end if;
  select status into v_status from public.carts where id = p_cart;
  if v_status = 'converted' then return 'converted'; end if;   -- el navegador debe empezar un carrito nuevo

  insert into public.carts (id, session_id) values (p_cart, (select id from public.analytics_sessions where id = p_session))
  on conflict (id) do update set session_id = coalesce(excluded.session_id, public.carts.session_id);

  delete from public.cart_items where cart_id = p_cart;
  for i in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_variant := nullif(i ->> 'variant_id', '')::uuid;
    v_qty := case when (i ->> 'quantity') ~ '^[0-9]{1,2}$' then least((i ->> 'quantity')::int, 20) else 0 end;
    select v.price_cents into v_price from public.product_variants v where v.id = v_variant and v.is_active;
    if v_price is null or v_qty < 1 then continue; end if;   -- piezas inexistentes o desactivadas no entran
    insert into public.cart_items (cart_id, variant_id, quantity, unit_price_cents) values (p_cart, v_variant, v_qty, v_price)
    on conflict (cart_id, variant_id) do update set quantity = excluded.quantity, unit_price_cents = excluded.unit_price_cents;
  end loop;

  select coalesce(sum(quantity), 0), coalesce(sum(quantity * unit_price_cents), 0) into v_count, v_sub from public.cart_items where cart_id = p_cart;
  update public.carts set
    item_count = v_count, subtotal_cents = v_sub, last_activity_at = now(),
    status = case when v_count = 0 then 'emptied' else 'active' end,
    abandoned_at = null,   -- si vuelve, deja de estar abandonado
    recovery_status = case when recovery_status = 'sent' then 'sent' else 'not_eligible' end
  where id = p_cart;
  return case when v_count = 0 then 'emptied' else 'active' end;
end $$;

-- 9) Recuperación (PREPARADO): solo el servidor del checkout puede guardar correo + consentimiento --
create or replace function public.cart_set_contact(p_cart uuid, p_email text, p_consent boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_email));
begin
  if v_email is null or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'INVALID_EMAIL'; end if;
  update public.carts set email = v_email, recovery_consent = coalesce(p_consent, false),
    recovery_consent_at = case when p_consent then now() end where id = p_cart;
end $$;

-- El pedido pagado convierte el carrito (lo llamará el webhook de Stripe en la fase 4).
create or replace function public.cart_mark_converted(p_cart uuid, p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.carts set status = 'converted', converted_at = now(), order_id = p_order, abandoned_at = null,
    recovery_status = case when recovery_status = 'sent' then 'recovered' else recovery_status end
  where id = p_cart;
end $$;

-- 10) Marcar abandonados: con productos y N minutos sin actividad (N editable en el panel) --------
create or replace function public.mark_abandoned_carts()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_min integer; n integer;
begin
  select cart_abandon_minutes into v_min from public.business_settings where id = 1;
  update public.carts set
    status = 'abandoned',
    abandoned_at = last_activity_at + make_interval(mins => coalesce(v_min, 60)),
    recovery_status = case when email is not null and recovery_consent then 'eligible' else 'not_eligible' end
  where status = 'active' and item_count > 0 and last_activity_at < now() - make_interval(mins => coalesce(v_min, 60));
  get diagnostics n = row_count;
  return n;
end $$;

-- 11) Retención: pasar a totales diarios y borrar el detalle viejo --------------------------------
create or replace function public.purge_analytics()
returns void language plpgsql security definer set search_path = '' as $$
declare v_days integer; v_cut timestamptz; v_tz text;
begin
  select analytics_retention_days into v_days from public.business_settings where id = 1;
  select timezone into v_tz from public.store_settings where id = 1;
  v_cut := date_trunc('day', now()) - make_interval(days => coalesce(v_days, 90));
  v_tz := coalesce(v_tz, 'America/New_York');

  insert into public.analytics_daily (day, metric, dimension, value)
  select d, m, dim, v from (
    select (started_at at time zone v_tz)::date d, 'visitors' m, '' dim, count(*) v from public.analytics_sessions where started_at < v_cut group by 1
    union all select (started_at at time zone v_tz)::date, 'page_views', '', sum(page_views) from public.analytics_sessions where started_at < v_cut group by 1
    union all select (started_at at time zone v_tz)::date, 'source', source, count(*) from public.analytics_sessions where started_at < v_cut group by 1, 3
    union all select (started_at at time zone v_tz)::date, 'device', device, count(*) from public.analytics_sessions where started_at < v_cut group by 1, 3
    union all select (started_at at time zone v_tz)::date, 'country', coalesce(country, '??'), count(*) from public.analytics_sessions where started_at < v_cut group by 1, 3
  ) x
  on conflict (day, metric, dimension) do update set value = public.analytics_daily.value + excluded.value;

  delete from public.analytics_sessions where started_at < v_cut;   -- borra también sus eventos
  delete from public.carts where status in ('emptied', 'abandoned') and last_activity_at < v_cut and order_id is null;
end $$;

-- 12) Resumen para el panel (solo administración) -------------------------------------------------
create or replace function public.admin_analytics(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text; v_abandon integer; v_timeout integer; v_days integer; r jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_to <= p_from or p_to - p_from > interval '400 days' then raise exception 'INVALID_RANGE'; end if;
  select timezone into v_tz from public.store_settings where id = 1;
  select cart_abandon_minutes, session_timeout_minutes, analytics_retention_days into v_abandon, v_timeout, v_days from public.business_settings where id = 1;
  v_tz := coalesce(v_tz, 'America/New_York');

  with
  ses as (select * from public.analytics_sessions where started_at >= p_from and started_at < p_to),
  ev as (select * from public.analytics_events where occurred_at >= p_from and occurred_at < p_to),
  days as (select generate_series((p_from at time zone v_tz)::date, ((p_to - interval '1 second') at time zone v_tz)::date, interval '1 day')::date d),
  daily_old as (select day, metric, dimension, value from public.analytics_daily
                where day >= (p_from at time zone v_tz)::date and day <= ((p_to - interval '1 second') at time zone v_tz)::date),
  paid as (select * from public.orders where placed_at >= p_from and placed_at < p_to
           and payment_status in ('paid', 'partially_refunded') and status not in ('cancelled'))
  select jsonb_build_object(
    'settings', jsonb_build_object('abandon_minutes', v_abandon, 'session_minutes', v_timeout, 'retention_days', v_days, 'timezone', v_tz),
    'live_visitors', (select count(*) from public.analytics_sessions where last_seen_at > now() - interval '5 minutes'),
    'visitors', (select count(*) from ses) + coalesce((select sum(value) from daily_old where metric = 'visitors'), 0),
    'page_views', coalesce((select sum(page_views) from ses), 0) + coalesce((select sum(value) from daily_old where metric = 'page_views'), 0),
    'series', (select coalesce(jsonb_agg(jsonb_build_object(
                 'day', d,
                 'visitors', (select count(*) from ses where (started_at at time zone v_tz)::date = d)
                             + coalesce((select sum(value) from daily_old where metric = 'visitors' and day = d), 0),
                 'sales_cents', coalesce((select sum(total_cents) from paid where (placed_at at time zone v_tz)::date = d), 0),
                 'orders', (select count(*) from paid where (placed_at at time zone v_tz)::date = d)
               ) order by d), '[]'::jsonb) from days),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                  select name, sum(n)::bigint n from (
                    select source name, count(*) n from ses group by 1
                    union all select dimension, sum(value) from daily_old where metric = 'source' group by 1) s group by 1) x),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                  select name, sum(n)::bigint n from (
                    select device name, count(*) n from ses group by 1
                    union all select dimension, sum(value) from daily_old where metric = 'device' group by 1) s group by 1) x),
    'countries', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                  select name, sum(n)::bigint n from (
                    select coalesce(country, '??') name, count(*) n from ses group by 1
                    union all select dimension, sum(value) from daily_old where metric = 'country' group by 1) s group by 1 order by 2 desc limit 8) x),
    'regions', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                  select country || ' · ' || region name, count(*) n from ses where region is not null group by 1 order by 2 desc limit 6) x),
    'top_pages', (select coalesce(jsonb_agg(jsonb_build_object('path', path, 'count', n) order by n desc), '[]'::jsonb) from (
                  select path, count(*) n from ev where type = 'page_view' and path is not null group by 1 order by 2 desc limit 10) x),
    'top_products', (select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                  select e.product_id, t.name, count(*) n from ev e
                  left join public.product_translations t on t.product_id = e.product_id and t.locale = 'es'
                  where e.type = 'product_view' and e.product_id is not null group by 1, 2 order by 3 desc limit 10) x),
    'top_added', (select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'name', name, 'carts', n, 'units', u) order by n desc), '[]'::jsonb) from (
                  select v.product_id, t.name, count(distinct ci.cart_id) n, sum(ci.quantity)::bigint u
                  from public.cart_items ci
                  join public.carts c on c.id = ci.cart_id and c.last_activity_at >= p_from and c.last_activity_at < p_to
                  join public.product_variants v on v.id = ci.variant_id
                  left join public.product_translations t on t.product_id = v.product_id and t.locale = 'es'
                  group by 1, 2 order by 3 desc limit 10) x),
    'add_to_cart_events', (select count(*) from ev where type = 'add_to_cart'),
    'carts', jsonb_build_object(
       'created', (select count(*) from public.carts where created_at >= p_from and created_at < p_to),
       'active_now', (select count(*) from public.carts where status = 'active' and item_count > 0),
       'active_now_value_cents', (select coalesce(sum(subtotal_cents), 0) from public.carts where status = 'active' and item_count > 0),
       'abandoned', (select count(*) from public.carts where abandoned_at >= p_from and abandoned_at < p_to and status = 'abandoned'),
       'abandoned_value_cents', (select coalesce(sum(subtotal_cents), 0) from public.carts where abandoned_at >= p_from and abandoned_at < p_to and status = 'abandoned'),
       'recoverable', (select count(*) from public.carts where status = 'abandoned' and recovery_status = 'eligible'),
       'converted', (select count(*) from public.carts where converted_at >= p_from and converted_at < p_to)),
    'funnel', jsonb_build_object(
       'sessions', (select count(*) from ses),
       'viewed_product', (select count(distinct session_id) from ev where type = 'product_view'),
       'added_to_cart', (select count(distinct session_id) from ev where type = 'add_to_cart'),
       'checkouts', (select count(*) from public.checkouts where created_at >= p_from and created_at < p_to),
       'orders', (select count(*) from paid)),
    'sales', jsonb_build_object(
       'orders', (select count(*) from paid),
       'total_cents', (select coalesce(sum(total_cents), 0) from paid),
       'average_cents', (select coalesce(round(avg(total_cents))::bigint, 0) from paid))
  ) into r;
  return r;
end $$;

-- 13) Permisos -------------------------------------------------------------------------------------
revoke all on function public.track_activity(jsonb) from public;
revoke all on function public.cart_sync(uuid, uuid, jsonb) from public;
revoke all on function public.cart_set_contact(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.cart_mark_converted(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mark_abandoned_carts() from public, anon, authenticated;
revoke all on function public.purge_analytics() from public, anon, authenticated;
revoke all on function public.admin_analytics(timestamptz, timestamptz) from public, anon;
-- La tienda (clave pública) puede registrar actividad y carritos; ambas funciones validan todo y no devuelven datos.
grant execute on function public.track_activity(jsonb) to anon, authenticated, service_role;
grant execute on function public.cart_sync(uuid, uuid, jsonb) to anon, authenticated, service_role;
grant execute on function public.cart_set_contact(uuid, text, boolean) to service_role;
grant execute on function public.cart_mark_converted(uuid, uuid) to service_role;
grant execute on function public.mark_abandoned_carts() to service_role;
grant execute on function public.purge_analytics() to service_role;
grant execute on function public.admin_analytics(timestamptz, timestamptz) to authenticated, service_role;

-- 14) Tareas programadas ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('mark-abandoned-carts', '*/5 * * * *', $cron$ select public.mark_abandoned_carts(); $cron$);
    perform cron.schedule('purge-analytics', '37 4 * * *', $cron$ select public.purge_analytics(); $cron$);
  end if;
end $$;

-- 15) Declaración en la política de cookies --------------------------------------------------------
insert into public.cookie_declarations (name, provider, category, storage, purpose, duration) values
  ('dorata_cart_id', 'D''ORATA', 'essential', 'local_storage',
   '{"es":"Identificador aleatorio de tu carrito para guardar los productos y reservarlos al pagar. No contiene datos personales."}', 'Hasta completar la compra o vaciar el carrito'),
  ('dorata_sid', 'D''ORATA', 'analytics', 'local_storage',
   '{"es":"Identificador aleatorio de tu visita para contar visitas y páginas vistas de forma agregada. Solo se usa si aceptas la analítica."}', '30 minutos sin actividad')
on conflict (name, provider) do nothing;
