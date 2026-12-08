-- 66 · Analítica: conteo anónimo agregado (sin cookies), visitantes con permiso, exclusión de pruebas,
--      resultados por campaña con atribución solo con evidencia, y políticas ES/EN actualizadas.
-- Nada se borra: las sesiones vacías y las pruebas quedan guardadas pero fuera de las estadísticas.

-- ── 1. Sesiones medidas con permiso ─────────────────────────────────────────
alter table public.analytics_sessions
  add column if not exists visitor_id   uuid,
  add column if not exists is_returning boolean not null default false,
  add column if not exists city         text,
  add column if not exists is_test      boolean not null default false;
create index if not exists analytics_sessions_visitor_idx on public.analytics_sessions (visitor_id, started_at) where visitor_id is not null;
create index if not exists analytics_sessions_campaign_idx on public.analytics_sessions (campaign) where campaign is not null;

create or replace function public._is_test_campaign(p text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p ~* '^(prueba-?qa|qa)([-_].*)?$', false)
$$;
revoke all on function public._is_test_campaign(text) from public, anon, authenticated;

update public.analytics_sessions set is_test = true where public._is_test_campaign(campaign) and not is_test;

-- Carritos y checkouts de prueba (no se borran; se excluyen de las estadísticas comerciales)
alter table public.carts     add column if not exists is_test boolean not null default false;
alter table public.checkouts add column if not exists is_test boolean not null default false;

-- ── 2. Conteo anónimo agregado ──────────────────────────────────────────────
-- Sin identificadores, sin IP, sin nada guardado en el navegador. Solo totales por hora.
-- entry   = llegada desde fuera (fuente, campaña, dispositivo, ubicación aproximada, idioma, página de llegada)
-- view    = página vista (solo la ruta y el idioma)
-- product = ficha de producto vista (solo el producto)
create table if not exists public.analytics_anon_hourly (
  hour       timestamptz not null,
  kind       text not null check (kind in ('entry', 'view', 'product')),
  path       text not null default '',
  product_id uuid references public.products (id) on delete cascade,
  source     text not null default '',
  medium     text not null default '',
  campaign   text not null default '',
  device     text not null default '',
  country    text not null default '',
  region     text not null default '',
  city       text not null default '',
  locale     text not null default '',
  is_test    boolean not null default false,
  n          integer not null default 0 check (n >= 0),
  constraint analytics_anon_hourly_dims unique nulls not distinct
    (hour, kind, path, product_id, source, medium, campaign, device, country, region, city, locale, is_test)
);
create index if not exists analytics_anon_hourly_hour_idx on public.analytics_anon_hourly (hour);
alter table public.analytics_anon_hourly enable row level security;
revoke all on public.analytics_anon_hourly from anon, authenticated;

-- Páginas vistas por minuto (última hora) para "actividad ahora".
create table if not exists public.analytics_anon_pulse (
  minute timestamptz primary key,
  n      integer not null default 0
);
alter table public.analytics_anon_pulse enable row level security;
revoke all on public.analytics_anon_pulse from anon, authenticated;

create or replace function public.track_anon(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := p ->> 'kind';
  v_product uuid;
  v_test boolean := public._is_test_campaign(p ->> 'campaign');
begin
  if v_kind is null or v_kind not in ('entry', 'view', 'product') then raise exception 'INVALID_KIND'; end if;
  if v_kind = 'product' then
    if coalesce(p ->> 'product_id', '') !~ '^[0-9a-f-]{36}$' then return; end if;
    select id into v_product from public.products where id = (p ->> 'product_id')::uuid;
    if v_product is null then return; end if;
  end if;

  insert into public.analytics_anon_hourly as h
    (hour, kind, path, product_id, source, medium, campaign, device, country, region, city, locale, is_test, n)
  values (
    date_trunc('hour', now()), v_kind,
    case when v_kind = 'product' then '' else coalesce(left(p ->> 'path', 200), '') end,
    v_product,
    case when v_kind = 'entry' then coalesce(nullif(left(p ->> 'source', 40), ''), 'directo') else '' end,
    case when v_kind = 'entry' then coalesce(left(p ->> 'medium', 40), '') else '' end,
    case when v_kind = 'entry' then coalesce(lower(left(p ->> 'campaign', 80)), '') else '' end,
    case when v_kind = 'entry' then case when p ->> 'device' in ('mobile', 'tablet', 'desktop') then p ->> 'device' else 'other' end else '' end,
    case when v_kind = 'entry' and (p ->> 'country') ~ '^[A-Z]{2}$' then p ->> 'country' else '' end,
    case when v_kind = 'entry' then coalesce(left(p ->> 'region', 60), '') else '' end,
    case when v_kind = 'entry' then coalesce(left(p ->> 'city', 60), '') else '' end,
    case when v_kind <> 'product' and p ->> 'locale' in ('es', 'en') then p ->> 'locale' else '' end,
    v_test, 1)
  on conflict on constraint analytics_anon_hourly_dims do update set n = h.n + 1;

  if v_kind = 'view' and not v_test then
    insert into public.analytics_anon_pulse as u (minute, n) values (date_trunc('minute', now()), 1)
    on conflict (minute) do update set n = u.n + 1;
    delete from public.analytics_anon_pulse where minute < now() - interval '1 hour';
  end if;
end $$;
revoke all on function public.track_anon(jsonb) from public, anon, authenticated;
grant execute on function public.track_anon(jsonb) to service_role;

-- ── 3. Sesiones con permiso: sin sesiones vacías, visitante recurrente, ciudad, pruebas ──
create or replace function public.track_activity(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_sid uuid := case when coalesce(p ->> 'session_id', '') ~ '^[0-9a-f-]{36}$' then (p ->> 'session_id')::uuid end;
  v_vid uuid := case when coalesce(p ->> 'visitor_id', '') ~ '^[0-9a-f-]{36}$' then (p ->> 'visitor_id')::uuid end;
  v_timeout integer;
  v_last timestamptz;
  v_meta jsonb := coalesce(p -> 'meta', '{}'::jsonb);
  e jsonb;
  v_pv integer := 0;
  v_type text;
  v_product uuid;
  v_variant uuid;
  v_real boolean;
begin
  if jsonb_typeof(coalesce(p -> 'events', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'events', '[]'::jsonb)) > 20 then
    raise exception 'INVALID_EVENTS';
  end if;
  select session_timeout_minutes into v_timeout from public.business_settings where id = 1;
  v_timeout := coalesce(v_timeout, 30);
  v_real := exists (select 1 from jsonb_array_elements(coalesce(p -> 'events', '[]'::jsonb)) x
                    where x ->> 'type' in ('page_view', 'product_view', 'add_to_cart', 'remove_from_cart'));

  if v_sid is not null then
    select last_seen_at into v_last from public.analytics_sessions where id = v_sid;
  end if;
  if v_sid is null or v_last is null or v_last < now() - make_interval(mins => v_timeout) then
    -- Un latido solo mantiene viva una sesión que existe; nunca abre una nueva (evita sesiones vacías).
    if not v_real then return null; end if;
    v_sid := gen_random_uuid();
    v_last := null;
    insert into public.analytics_sessions (id, landing_path, source, medium, campaign, referrer_domain, device, browser,
                                           country, region, city, visitor_id, is_returning, is_test)
    values (v_sid, left(v_meta ->> 'landing_path', 300), coalesce(left(v_meta ->> 'source', 40), 'directo'), left(v_meta ->> 'medium', 40),
            lower(left(v_meta ->> 'campaign', 80)), left(v_meta ->> 'referrer_domain', 120),
            case when v_meta ->> 'device' in ('mobile', 'tablet', 'desktop') then v_meta ->> 'device' else 'other' end,
            left(v_meta ->> 'browser', 30),
            case when (v_meta ->> 'country') ~ '^[A-Z]{2}$' then v_meta ->> 'country' end, left(v_meta ->> 'region', 60), left(v_meta ->> 'city', 60),
            v_vid,
            v_vid is not null and exists (select 1 from public.analytics_sessions s where s.visitor_id = v_vid and s.page_views > 0),
            public._is_test_campaign(v_meta ->> 'campaign'))
    on conflict (id) do nothing;
  end if;

  if (select count(*) from public.analytics_events where session_id = v_sid and occurred_at > now() - interval '10 minutes') < 600 then
    for e in select * from jsonb_array_elements(coalesce(p -> 'events', '[]'::jsonb)) loop
      v_type := e ->> 'type';
      if v_type is null or v_type not in ('page_view', 'product_view', 'add_to_cart', 'remove_from_cart') then continue; end if;
      v_product := (select id from public.products where id = case when coalesce(e ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then (e ->> 'product_id')::uuid end);
      v_variant := (select id from public.product_variants where id = case when coalesce(e ->> 'variant_id', '') ~ '^[0-9a-f-]{36}$' then (e ->> 'variant_id')::uuid end);
      if v_product is null and v_variant is not null then
        v_product := (select product_id from public.product_variants where id = v_variant);
      end if;
      insert into public.analytics_events (session_id, type, path, product_id, variant_id, quantity)
      values (v_sid, v_type, left(e ->> 'path', 300), v_product, v_variant,
              case when (e ->> 'quantity') ~ '^[0-9]{1,2}$' and (e ->> 'quantity')::int between 1 and 50 then (e ->> 'quantity')::int end);
      if v_type = 'page_view' then v_pv := v_pv + 1; end if;
    end loop;
  end if;

  update public.analytics_sessions
     set last_seen_at = now(), page_views = page_views + v_pv, visitor_id = coalesce(visitor_id, v_vid)
   where id = v_sid;
  return v_sid;
end $$;

-- Los carritos heredan la marca de prueba de su sesión.
create or replace function public.carts_mark_test()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.session_id is not null and not new.is_test
     and exists (select 1 from public.analytics_sessions s where s.id = new.session_id and s.is_test) then
    new.is_test := true;
  end if;
  return new;
end $$;
drop trigger if exists carts_mark_test on public.carts;
create trigger carts_mark_test before insert or update of session_id on public.carts
  for each row execute function public.carts_mark_test();

-- Pruebas QA ya registradas en producción (carritos/checkouts hechos por el equipo el 6-7 dic 2026).
update public.carts set is_test = true
 where id in ('1316eafc-e5cb-4a97-9ae6-f434a779c89e', '4e732229-86da-42ab-ac69-b321fa426a71', 'fb3d4b11-6565-4200-80d8-e536ab178c35',
              '094b7e5a-09cc-452a-841f-799769b3953b', 'abad0de8-8c86-416d-8fad-f3af5f84993c')
    or session_id in (select id from public.analytics_sessions where is_test);
update public.checkouts set is_test = true
 where id in ('340ba2e4-7df1-4ec1-b13d-bf603fd75164', '8620e9b5-de8b-43b0-9c6a-fd180e75a223',
              '53ffe06a-780b-4564-b562-bd7aad55ca12', '772fc1e1-7edb-429f-90f6-24fe6f835861');

-- ── 4. Limpieza periódica: el resumen diario no mezcla pruebas ni sesiones vacías ──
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
    select (started_at at time zone v_tz)::date d, 'visitors' m, '' dim, count(*) v from public.analytics_sessions where started_at < v_cut and not is_test and page_views > 0 group by 1
    union all select (started_at at time zone v_tz)::date, 'page_views', '', sum(page_views) from public.analytics_sessions where started_at < v_cut and not is_test and page_views > 0 group by 1
    union all select (started_at at time zone v_tz)::date, 'source', source, count(*) from public.analytics_sessions where started_at < v_cut and not is_test and page_views > 0 group by 1, 3
    union all select (started_at at time zone v_tz)::date, 'device', device, count(*) from public.analytics_sessions where started_at < v_cut and not is_test and page_views > 0 group by 1, 3
    union all select (started_at at time zone v_tz)::date, 'country', coalesce(country, '??'), count(*) from public.analytics_sessions where started_at < v_cut and not is_test and page_views > 0 group by 1, 3
  ) x
  on conflict (day, metric, dimension) do update set value = public.analytics_daily.value + excluded.value;

  delete from public.analytics_sessions where started_at < v_cut;
  delete from public.carts where status in ('emptied', 'abandoned') and last_activity_at < v_cut and order_id is null;
  -- Los totales anónimos no contienen datos personales; se guardan 25 meses para comparar año contra año.
  delete from public.analytics_anon_hourly where hour < now() - interval '25 months';
  delete from public.analytics_anon_pulse where minute < now() - interval '1 hour';
end $$;

-- ── 5. Panel de analíticas ──────────────────────────────────────────────────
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
  ses as (select * from public.analytics_sessions where started_at >= p_from and started_at < p_to and not is_test and page_views > 0),
  ev as (select e.* from public.analytics_events e join ses s on s.id = e.session_id where e.occurred_at >= p_from and e.occurred_at < p_to),
  crt as (select * from public.carts where not is_test),
  chk as (select * from public.checkouts where not is_test and created_at >= p_from and created_at < p_to),
  an as (select * from public.analytics_anon_hourly where hour >= p_from and hour < p_to and not is_test),
  days as (select generate_series((p_from at time zone v_tz)::date, ((p_to - interval '1 second') at time zone v_tz)::date, interval '1 day')::date d),
  daily_old as (select day, metric, dimension, value from public.analytics_daily
                where day >= (p_from at time zone v_tz)::date and day <= ((p_to - interval '1 second') at time zone v_tz)::date),
  paid as (select * from public.orders where placed_at >= p_from and placed_at < p_to
           and payment_status in ('paid', 'partially_refunded') and status not in ('cancelled'))
  select jsonb_build_object(
    'settings', jsonb_build_object('abandon_minutes', v_abandon, 'session_minutes', v_timeout, 'retention_days', v_days, 'timezone', v_tz,
                                   'anon_since', (select min(hour) from public.analytics_anon_hourly where not is_test),
                                   'visitor_id_since', (select min(started_at) from public.analytics_sessions where visitor_id is not null)),
    'live_visitors', (select count(*) from public.analytics_sessions where last_seen_at > now() - interval '5 minutes' and not is_test and page_views > 0),
    'visitors', (select count(*) from ses) + coalesce((select sum(value) from daily_old where metric = 'visitors'), 0),
    'page_views', coalesce((select sum(page_views) from ses), 0) + coalesce((select sum(value) from daily_old where metric = 'page_views'), 0),
    'series', (select coalesce(jsonb_agg(jsonb_build_object(
                 'day', d,
                 'visitors', (select count(*) from ses where (started_at at time zone v_tz)::date = d)
                             + coalesce((select sum(value) from daily_old where metric = 'visitors' and day = d), 0),
                 'entries', coalesce((select sum(n) from an where kind = 'entry' and (hour at time zone v_tz)::date = d), 0),
                 'views', coalesce((select sum(n) from an where kind = 'view' and (hour at time zone v_tz)::date = d), 0),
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
                  join crt c on c.id = ci.cart_id and c.last_activity_at >= p_from and c.last_activity_at < p_to
                  join public.product_variants v on v.id = ci.variant_id
                  left join public.product_translations t on t.product_id = v.product_id and t.locale = 'es'
                  group by 1, 2 order by 3 desc limit 10) x),
    'add_to_cart_events', (select count(*) from ev where type = 'add_to_cart'),
    'carts', jsonb_build_object(
       'created', (select count(*) from crt where created_at >= p_from and created_at < p_to),
       'active_now', (select count(*) from crt where status = 'active' and item_count > 0),
       'active_now_value_cents', (select coalesce(sum(subtotal_cents), 0) from crt where status = 'active' and item_count > 0),
       'abandoned', (select count(*) from crt where abandoned_at >= p_from and abandoned_at < p_to and status = 'abandoned'),
       'abandoned_value_cents', (select coalesce(sum(subtotal_cents), 0) from crt where abandoned_at >= p_from and abandoned_at < p_to and status = 'abandoned'),
       'recoverable', (select count(*) from crt where status = 'abandoned' and recovery_status = 'eligible'),
       'converted', (select count(*) from crt where converted_at >= p_from and converted_at < p_to)),
    'funnel', jsonb_build_object(
       'sessions', (select count(*) from ses),
       'viewed_product', (select count(distinct session_id) from ev where type = 'product_view'),
       'added_to_cart', (select count(distinct session_id) from ev where type = 'add_to_cart'),
       'checkouts', (select count(*) from chk),
       'orders', (select count(*) from paid where channel = 'web')),
    'sales', jsonb_build_object(
       'orders', (select count(*) from paid),
       'web_orders', (select count(*) from paid where channel = 'web'),
       'total_cents', (select coalesce(sum(total_cents), 0) from paid),
       'average_cents', (select coalesce(round(avg(total_cents))::bigint, 0) from paid)),
    'measured', jsonb_build_object(
       'sessions', (select count(*) from ses),
       'with_visitor_id', (select count(*) from ses where visitor_id is not null),
       'unique_visitors', (select count(distinct visitor_id) from ses),
       'new_visitors', (select count(distinct visitor_id) from ses where not is_returning),
       'returning_visitors', (select count(distinct visitor_id) from ses where is_returning),
       'avg_seconds', (select coalesce(round(avg(extract(epoch from last_seen_at - started_at)))::int, 0) from ses),
       'paid_sessions', (select count(*) from ses where medium = 'pago'),
       'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('name', campaign, 'count', n) order by n desc), '[]'::jsonb) from (
                      select campaign, count(*) n from ses where campaign is not null and campaign <> '' group by 1 order by 2 desc limit 10) x),
       'cities', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                      select city || ' · ' || coalesce(region, country) name, count(*) n from ses where city is not null and city <> '' group by 1 order by 2 desc limit 8) x)),
    'anon', jsonb_build_object(
       'entries', coalesce((select sum(n) from an where kind = 'entry'), 0),
       'views', coalesce((select sum(n) from an where kind = 'view'), 0),
       'product_views', coalesce((select sum(n) from an where kind = 'product'), 0),
       'live_views_5m', coalesce((select sum(n) from public.analytics_anon_pulse where minute >= date_trunc('minute', now()) - interval '4 minutes'), 0),
       'paid_entries', coalesce((select sum(n) from an where kind = 'entry' and medium = 'pago'), 0),
       'sources', (select coalesce(jsonb_agg(jsonb_build_object('name', source, 'count', n) order by n desc), '[]'::jsonb) from (
                     select source, sum(n)::bigint n from an where kind = 'entry' group by 1 order by 2 desc limit 10) x),
       'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('name', campaign, 'count', n) order by n desc), '[]'::jsonb) from (
                     select campaign, sum(n)::bigint n from an where kind = 'entry' and campaign <> '' group by 1 order by 2 desc limit 10) x),
       'devices', (select coalesce(jsonb_agg(jsonb_build_object('name', device, 'count', n) order by n desc), '[]'::jsonb) from (
                     select device, sum(n)::bigint n from an where kind = 'entry' group by 1) x),
       'locales', (select coalesce(jsonb_agg(jsonb_build_object('name', locale, 'count', n) order by n desc), '[]'::jsonb) from (
                     select locale, sum(n)::bigint n from an where kind = 'entry' and locale <> '' group by 1) x),
       'countries', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                     select coalesce(nullif(country, ''), '??') name, sum(n)::bigint n from an where kind = 'entry' group by 1 order by 2 desc limit 8) x),
       'regions', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                     select country || ' · ' || region name, sum(n)::bigint n from an where kind = 'entry' and region <> '' group by 1 order by 2 desc limit 8) x),
       'cities', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                     select city || ' · ' || coalesce(nullif(region, ''), country) name, sum(n)::bigint n from an where kind = 'entry' and city <> '' group by 1 order by 2 desc limit 8) x),
       'top_pages', (select coalesce(jsonb_agg(jsonb_build_object('path', path, 'count', n) order by n desc), '[]'::jsonb) from (
                     select path, sum(n)::bigint n from an where kind = 'view' and path <> '' group by 1 order by 2 desc limit 10) x),
       'top_products', (select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'name', name, 'count', n) order by n desc), '[]'::jsonb) from (
                     select a.product_id, t.name, sum(a.n)::bigint n from an a
                     left join public.product_translations t on t.product_id = a.product_id and t.locale = 'es'
                     where a.kind = 'product' group by 1, 2 order by 3 desc limit 10) x))
  ) into r;
  return r;
end $$;

-- ── 6. Publicidad: nombre de campaña para los enlaces (UTM) y resultados ──────
alter table public.ad_campaigns add column if not exists utm_campaign text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ad_campaigns_utm_campaign_format') then
    alter table public.ad_campaigns add constraint ad_campaigns_utm_campaign_format check (utm_campaign is null or utm_campaign ~ '^[a-z0-9][a-z0-9-]{1,59}$');
  end if;
end $$;
create unique index if not exists ad_campaigns_utm_campaign_key on public.ad_campaigns (utm_campaign) where utm_campaign is not null;

-- Una venta se atribuye a UNA sola campaña y solo con evidencia, en este orden:
--   1) usó un código de descuento de esa campaña (discounts.campaign);
--   2) el carrito que se pagó viene de una visita (con permiso) que llegó por el enlace de la campaña;
--   3) la misma clienta (identificador aleatorio con permiso) llegó por el enlace de la campaña en los 7 días anteriores.
-- Sin evidencia, la venta no se atribuye a ninguna campaña.
create or replace function public.admin_ad_results()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    with
    camp as (select c.id, c.utm_campaign k from public.ad_campaigns c where c.utm_campaign is not null),
    paid as (select o.id, o.placed_at from public.orders o
              where o.payment_status in ('paid', 'partially_refunded') and o.status not in ('cancelled')),
    ev as (
      select p.id order_id, d.campaign k, 1 prio, 'codigo' via, p.placed_at ts
        from paid p join public.discount_redemptions r on r.order_id = p.id join public.discounts d on d.id = r.discount_id
       where d.campaign is not null
      union all
      select p.id, s.campaign, 2, 'visita', s.started_at
        from paid p join public.carts c on c.order_id = p.id join public.analytics_sessions s on s.id = c.session_id
       where s.campaign is not null and not s.is_test
      union all
      select p.id, s2.campaign, 3, 'visitante', s2.started_at
        from paid p join public.carts c on c.order_id = p.id join public.analytics_sessions s on s.id = c.session_id
        join public.analytics_sessions s2 on s2.visitor_id = s.visitor_id
       where s.visitor_id is not null and s2.campaign is not null and not s2.is_test
         and s2.started_at between p.placed_at - interval '7 days' and p.placed_at),
    pick as (select distinct on (order_id) order_id, k, via from ev where k in (select k from camp) order by order_id, prio, ts desc),
    fin as (select pk.k, pk.via, public._order_financials(pk.order_id) f from pick pk)
    select coalesce(jsonb_object_agg(c.id, jsonb_build_object(
      'utm_campaign', c.k,
      'spend_cents', coalesce(sp.spend_cents, 0),
      'anon_entries', coalesce((select sum(n) from public.analytics_anon_hourly a where a.kind = 'entry' and a.campaign = c.k and not a.is_test), 0),
      'measured_sessions', (select count(*) from public.analytics_sessions s where s.campaign = c.k and not s.is_test and s.page_views > 0),
      'carts', (select count(*) from public.carts ct join public.analytics_sessions s on s.id = ct.session_id
                 where s.campaign = c.k and not s.is_test and not ct.is_test and ct.item_count > 0),
      'orders', (select count(*) from fin where fin.k = c.k),
      'orders_by_code', (select count(*) from fin where fin.k = c.k and fin.via = 'codigo'),
      'revenue_cents', (select coalesce(sum((fin.f ->> 'net_revenue_cents')::bigint), 0) from fin where fin.k = c.k),
      'profit_cents', (select coalesce(sum((fin.f ->> 'profit_cents')::bigint), 0) from fin where fin.k = c.k)
    )), '{}'::jsonb)
    from camp c left join public.v_campaign_spend sp on sp.campaign_id = c.id
  );
end $$;
revoke all on function public.admin_ad_results() from public, anon;
grant execute on function public.admin_ad_results() to authenticated;

-- ── 7. Declaración de cookies y almacenamiento ──────────────────────────────
insert into public.cookie_declarations (name, provider, category, storage, purpose, duration) values
  ('maxlo_vid', 'Maxlo', 'analytics', 'local_storage',
   '{"es":"Identificador aleatorio para saber si vuelves a visitar la tienda. Solo si aceptas estadísticas; se borra si las rechazas.","en":"Random ID to know whether you come back to the store. Only if you accept statistics; deleted if you reject them."}', '12 meses'),
  ('maxlo_coupon', 'Maxlo', 'essential', 'session_storage',
   '{"es":"Recuerda el código de descuento que escribiste en el carrito.","en":"Remembers the discount code you entered in the cart."}', 'Se borra al cerrar la pestaña'),
  ('maxlo_no_stats', 'Maxlo', 'essential', 'local_storage',
   '{"es":"Solo para el equipo de MAXLO: excluye sus propios dispositivos de las estadísticas.","en":"MAXLO team only: excludes the team''s own devices from statistics."}', 'Hasta que lo desactiven')
on conflict (name, provider) do update set category = excluded.category, storage = excluded.storage, purpose = excluded.purpose, duration = excluded.duration, is_active = true;

-- ── 8. Políticas: nuevas versiones ES/EN (se publican antes de activar el conteo) ──
do $$
declare
  v_cookies uuid := (select id from public.pages where kind = 'cookies' and region_code is null limit 1);
  v_privacy uuid := (select id from public.pages where kind = 'privacy' and region_code is null limit 1);
  c_es text := $md$## Qué son las cookies
Son pequeños archivos que el sitio guarda en tu navegador. Además de cookies, usamos el **almacenamiento local** del navegador para algunas funciones. Algunos son necesarios para que la tienda funcione; otros son opcionales y solo se usan si los aceptas.

## Categorías
- **Esenciales (siempre activas):** recuerdan tu carrito, tu idioma y tus preferencias de cookies, y mantienen el sitio seguro. Sin ellas la tienda no funciona.
- **Estadísticas (opcionales):** si las aceptas, medimos tu visita con más detalle: qué páginas recorres, cuánto dura la visita y si vuelves otro día (con un identificador aleatorio guardado en tu navegador). Las medimos nosotras mismas; no usamos Google Analytics ni otras herramientas de terceros.
- **Marketing (opcionales):** hoy no usamos cookies de publicidad. Si en el futuro las usamos, te pediremos permiso antes.
- **Personalización (opcionales):** hoy no usamos cookies de personalización.

## Conteo anónimo de visitas (sin cookies)
Aunque no aceptes las estadísticas, contamos de forma **agregada** cuántas páginas se ven en la tienda, de dónde llegan las visitas (por ejemplo, Instagram, Google o el nombre de la campaña que aparece en el enlace), el tipo de dispositivo (celular, tableta o computadora), el idioma y la ubicación aproximada (país, estado y ciudad, calculada por la red al momento de la visita). Este conteo:
- **no guarda nada** en tu navegador (ni cookies ni almacenamiento local);
- **no usa identificadores** ni huellas del dispositivo, y **no guarda tu dirección IP**;
- solo suma **totales por hora**, así que no permite saber quién eres ni seguir tus visitas;
- se desactiva si tu navegador envía la señal **Global Privacy Control** o **«No rastrear»** (Do Not Track).

Por eso son cifras aproximadas: una misma persona puede contarse más de una vez.

## Lista de cookies y almacenamiento
| Nombre | Tipo | Categoría | Para qué sirve | Duración |
|---|---|---|---|---|
| maxlo_consent | Cookie y almacenamiento local | Esencial | Guarda lo que elegiste en el aviso de cookies | 12 meses |
| maxlo_lang | Cookie y almacenamiento local | Esencial | Recuerda el idioma que elegiste | 12 meses |
| maxlo_cart | Almacenamiento local | Esencial | Recuerda las piezas de tu carrito en este dispositivo | Hasta vaciar el carrito |
| maxlo_cart_id | Almacenamiento local | Esencial | Identificador aleatorio para guardar tu carrito y reservar las piezas al pagar | Hasta completar la compra o vaciar el carrito |
| maxlo_gift_bags | Almacenamiento local | Esencial | Recuerda cuántas bolsas de regalo agregaste | Hasta vaciar el carrito |
| maxlo_coupon | Almacenamiento de sesión | Esencial | Recuerda el código de descuento que escribiste en el carrito | Se borra al cerrar la pestaña |
| maxlo_zip | Almacenamiento local | Esencial | Recuerda el código postal que escribiste para calcular el envío | Hasta que lo borres |
| maxlo_favs | Almacenamiento local | Esencial | Guarda las piezas que marcas como favoritas en este dispositivo | Hasta que las quites |
| maxlo_preview | Cookie | Esencial | Solo para el equipo de MAXLO (vista previa de la tienda) | 12 horas |
| maxlo_no_stats | Almacenamiento local | Esencial | Solo para el equipo de MAXLO: excluye sus propios dispositivos de las estadísticas | Hasta que lo desactiven |
| sb-… (Supabase) | Cookie | Esencial | Solo para el equipo de MAXLO que entra al panel; las clientas no tienen cuenta | Hasta cerrar sesión |
| maxlo_sid | Almacenamiento local | Estadísticas | Identifica tu visita de forma anónima | Solo si aceptas estadísticas; se renueva tras 30 minutos sin actividad |
| maxlo_vid | Almacenamiento local | Estadísticas | Identificador aleatorio para saber si vuelves a visitar la tienda | 12 meses, solo si aceptas estadísticas; se borra si las rechazas |
| maxlo_attr | Almacenamiento de sesión | Estadísticas | Recuerda de dónde llegaste (por ejemplo, Instagram) durante la visita | Se borra al cerrar la pestaña |

También usamos **Cloudflare Turnstile** para comprobar que los formularios los envía una persona y no un programa automático.

## Cómo cambiar tus preferencias
Puedes aceptar, rechazar o personalizar las opciones en el aviso que aparece al entrar, y cambiar tu elección cuando quieras desde el enlace **«Preferencias de cookies»** al pie de la página. Si retiras el permiso de estadísticas, borramos de tu navegador los identificadores de estadísticas. También puedes borrar todo desde la configuración de tu navegador.

Si tu navegador envía la señal **Global Privacy Control** (o «No rastrear»), desactivamos automáticamente las estadísticas, el conteo anónimo de visitas y las cookies opcionales de marketing.
$md$;
  c_en text := $md$## What cookies are
Cookies are small files the site stores in your browser. Besides cookies, we use your browser's **local storage** for some features. Some are needed for the store to work; others are optional and only used if you accept them.

## Categories
- **Essential (always on):** remember your cart, your language and your cookie choices, and keep the site secure. The store doesn't work without them.
- **Statistics (optional):** if you accept them, we measure your visit in more detail: which pages you view, how long the visit lasts and whether you come back another day (with a random ID stored in your browser). We measure this ourselves; we don't use Google Analytics or other third-party tools.
- **Marketing (optional):** we don't use advertising cookies today. If we do in the future, we'll ask for your permission first.
- **Personalization (optional):** we don't use personalization cookies today.

## Anonymous visit count (no cookies)
Even if you don't accept statistics, we keep an **aggregate** count of how many pages are viewed in the store, where visits come from (for example, Instagram, Google or the campaign name in the link), the device type (phone, tablet or computer), the language and the approximate location (country, state and city, determined by the network at the time of the visit). This count:
- **stores nothing** in your browser (no cookies, no local storage);
- **uses no identifiers** or device fingerprints, and **doesn't store your IP address**;
- only adds up **hourly totals**, so it can't tell who you are or follow your visits;
- is turned off if your browser sends a **Global Privacy Control** or **Do Not Track** signal.

That's why these figures are approximate: the same person may be counted more than once.

## Cookies and storage we use
| Name | Type | Category | Purpose | Duration |
|---|---|---|---|---|
| maxlo_consent | Cookie and local storage | Essential | Stores your choices in the cookie notice | 12 months |
| maxlo_lang | Cookie and local storage | Essential | Remembers the language you chose | 12 months |
| maxlo_cart | Local storage | Essential | Remembers the pieces in your cart on this device | Until the cart is emptied |
| maxlo_cart_id | Local storage | Essential | Random ID used to save your cart and reserve pieces at checkout | Until checkout is completed or the cart is emptied |
| maxlo_gift_bags | Local storage | Essential | Remembers how many gift bags you added | Until the cart is emptied |
| maxlo_coupon | Session storage | Essential | Remembers the discount code you entered in the cart | Deleted when you close the tab |
| maxlo_zip | Local storage | Essential | Remembers the ZIP code you entered to calculate shipping | Until you delete it |
| maxlo_favs | Local storage | Essential | Saves the pieces you mark as favorites on this device | Until you remove them |
| maxlo_preview | Cookie | Essential | MAXLO team only (store preview) | 12 hours |
| maxlo_no_stats | Local storage | Essential | MAXLO team only: excludes the team's own devices from statistics | Until turned off |
| sb-… (Supabase) | Cookie | Essential | Only for the MAXLO team signing in to the admin panel; customers don't have accounts | Until sign-out |
| maxlo_sid | Local storage | Statistics | Identifies your visit anonymously | Only if you accept statistics; renewed after 30 minutes of inactivity |
| maxlo_vid | Local storage | Statistics | Random ID to know whether you come back to the store | 12 months, only if you accept statistics; deleted if you reject them |
| maxlo_attr | Session storage | Statistics | Remembers where you came from (for example, Instagram) during the visit | Deleted when you close the tab |

We also use **Cloudflare Turnstile** to check that forms are sent by a person and not by an automated program.

## How to change your choices
You can accept, reject or customize the options in the notice shown when you arrive, and change your choice anytime from the **"Cookie preferences"** link at the bottom of the page. If you withdraw your statistics permission, we delete the statistics IDs from your browser. You can also delete everything in your browser settings.

If your browser sends a **Global Privacy Control** (or Do Not Track) signal, we automatically turn off statistics, the anonymous visit count and optional marketing cookies.
$md$;
  p_es text;
  p_en text;
  v_status public.legal_review_status;
begin
  if v_cookies is null or v_privacy is null then return; end if;

  -- Privacidad: parte de la versión vigente y cambia solo los párrafos de navegación, uso, conservación y GPC.
  select body_md into p_es from public.page_versions where page_id = v_privacy and locale = 'es' order by effective_at desc, published_at desc limit 1;
  select body_md into p_en from public.page_versions where page_id = v_privacy and locale = 'en' order by effective_at desc, published_at desc limit 1;
  if p_es is null or p_en is null then return; end if;

  p_es := replace(p_es,
    'Las estadísticas de visitas solo se recogen si las aceptas en el aviso de cookies, y las medimos nosotras mismas, sin herramientas de publicidad.',
    'Además contamos las visitas de forma **anónima y agregada** (páginas vistas, de dónde llegan, tipo de dispositivo, idioma y ubicación aproximada por país, estado y ciudad), sin cookies, sin identificadores y sin guardar tu dirección IP. Si aceptas las estadísticas en el aviso de cookies, medimos tu visita con más detalle, incluido si vuelves otro día, con un identificador aleatorio que se guarda hasta 12 meses en tu navegador. Todo lo medimos nosotras mismas, sin herramientas de publicidad.');
  p_es := replace(p_es,
    '- Entender cómo se usa la tienda para mejorarla, **solo si aceptas** las cookies de estadísticas.',
    '- Saber, con totales anónimos, cuántas visitas recibe la tienda y de dónde llegan (por ejemplo, de un anuncio).' || chr(10) ||
    '- Entender con más detalle cómo se usa la tienda para mejorarla, **solo si aceptas** las cookies de estadísticas.');
  p_es := replace(p_es,
    'Después los borramos o los dejamos anónimos.',
    'Después los borramos o los dejamos anónimos. Las estadísticas medidas con tu permiso se guardan 90 días; después solo quedan totales por día. Los totales anónimos por hora no contienen datos personales.');
  p_es := replace(p_es,
    'si la tienes activada, desactivamos las cookies opcionales de marketing.',
    'si la tienes activada (o «No rastrear»), desactivamos las estadísticas, el conteo anónimo de visitas y las cookies opcionales de marketing.');

  p_en := replace(p_en,
    'Visit statistics are only collected if you accept them in the cookie notice, and we measure them ourselves, without advertising tools.',
    'We also count visits in an **anonymous, aggregate** way (pages viewed, where visits come from, device type, language and approximate location by country, state and city), with no cookies, no identifiers and without storing your IP address. If you accept statistics in the cookie notice, we measure your visit in more detail, including whether you come back another day, with a random ID kept for up to 12 months in your browser. We measure everything ourselves, without advertising tools.');
  p_en := replace(p_en,
    '- To understand how the store is used and improve it, **only if you accept** statistics cookies.',
    '- To know, with anonymous totals, how many visits the store gets and where they come from (for example, an ad).' || chr(10) ||
    '- To understand in more detail how the store is used and improve it, **only if you accept** statistics cookies.');
  p_en := replace(p_en,
    'After that, we delete it or make it anonymous.',
    'After that, we delete it or make it anonymous. Statistics measured with your permission are kept for 90 days; after that only daily totals remain. Anonymous hourly totals contain no personal data.');
  p_en := replace(p_en,
    'if it''s on, we turn off optional marketing cookies.',
    'if it''s on (or Do Not Track), we turn off statistics, the anonymous visit count and optional marketing cookies.');

  if p_es !~ 'anónima y agregada' or p_en !~ 'anonymous, aggregate' then
    raise exception 'PRIVACY_TEXT_NOT_UPDATED';
  end if;

  select legal_review_status into v_status from public.page_versions where page_id = v_cookies and locale = 'es' order by effective_at desc limit 1;

  update public.page_translations set body_md = c_es where page_id = v_cookies and locale = 'es';
  update public.page_translations set body_md = c_en where page_id = v_cookies and locale = 'en';
  update public.page_translations set body_md = p_es where page_id = v_privacy and locale = 'es';
  update public.page_translations set body_md = p_en where page_id = v_privacy and locale = 'en';

  insert into public.page_versions (page_id, locale, version_label, title, body_md, change_summary, effective_at, legal_review_status)
  select v_cookies, 'es', '1.2', 'Política de Cookies', c_es, 'Conteo anónimo de visitas sin cookies; identificador de visitante recurrente (maxlo_vid) con permiso; lista completa de almacenamiento.', now(), v_status
  where not exists (select 1 from public.page_versions where page_id = v_cookies and locale = 'es' and version_label = '1.2');
  insert into public.page_versions (page_id, locale, version_label, title, body_md, change_summary, effective_at, legal_review_status)
  select v_cookies, 'en', '1.1', 'Cookie Policy', c_en, 'Anonymous cookieless visit count; returning-visitor ID (maxlo_vid) with consent; full storage list.', now(), v_status
  where not exists (select 1 from public.page_versions where page_id = v_cookies and locale = 'en' and version_label = '1.1');
  insert into public.page_versions (page_id, locale, version_label, title, body_md, change_summary, effective_at, legal_review_status)
  select v_privacy, 'es', '1.2', 'Política de Privacidad', p_es, 'Conteo anónimo y agregado de visitas; visitantes recurrentes con permiso; plazos de conservación de estadísticas; GPC y No rastrear.', now(), v_status
  where not exists (select 1 from public.page_versions where page_id = v_privacy and locale = 'es' and version_label = '1.2');
  insert into public.page_versions (page_id, locale, version_label, title, body_md, change_summary, effective_at, legal_review_status)
  select v_privacy, 'en', '1.1', 'Privacy Policy', p_en, 'Anonymous aggregate visit count; returning visitors with consent; statistics retention; GPC and Do Not Track.', now(), v_status
  where not exists (select 1 from public.page_versions where page_id = v_privacy and locale = 'en' and version_label = '1.1');
end $$;

-- Texto de empaque en inglés (antes solo existía en español y salía en español en /en).
update public.store_settings
   set packaging_note = packaging_note || jsonb_build_object('en', 'Your piece arrives carefully presented in a MAXLO jewelry box.')
 where id = 1
   and packaging_note->>'es' = 'Tu pieza llega cuidadosamente presentada en estuche Maxlo.'
   and coalesce(packaging_note->>'en', '') = '';
