-- «En vivo» (inspirado en Shopify Live View): visitantes activos (últimos 5 min) y actividad de compra en tiempo real.
-- Privacidad: un identificador TEMPORAL y aleatorio por visitante (lid) que el navegador borra tras 30 min sin
-- actividad. Nada de IP, correo, nombre ni huellas del dispositivo. Ubicación aproximada (ciudad, ~11 km) de la red.
-- Se apaga con Global Privacy Control / No rastrear y en los dispositivos del equipo. Datos borrados a los 7 días.

create table if not exists public.live_visitors (
  lid         uuid primary key,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  path        text,
  product_id  uuid references public.products(id) on delete set null,
  cart_id     uuid,
  source      text,
  medium      text,
  campaign    text,
  device      text,
  country     char(2),
  region      text,
  city        text,
  lat         numeric(4,1),
  lon         numeric(5,1),
  locale      text,
  page_views  integer not null default 0,
  is_test     boolean not null default false
);
create index if not exists live_visitors_last_seen on public.live_visitors (last_seen desc);
create index if not exists live_visitors_cart on public.live_visitors (cart_id) where cart_id is not null;

create table if not exists public.live_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  lid         uuid,
  kind        text not null check (kind in ('page_view', 'product_view', 'add_to_cart', 'remove_from_cart', 'checkout_started', 'purchase')),
  path        text,
  product_id  uuid references public.products(id) on delete set null,
  variant_id  uuid references public.product_variants(id) on delete set null,
  quantity    integer,
  value_cents integer,
  order_id    uuid references public.orders(id) on delete set null,
  source      text,
  device      text,
  country     char(2),
  region      text,
  city        text,
  is_test     boolean not null default false
);
create index if not exists live_events_at on public.live_events (at desc);
create index if not exists live_events_lid on public.live_events (lid, at desc);
create unique index if not exists live_events_one_purchase on public.live_events (order_id) where kind = 'purchase';

alter table public.live_visitors enable row level security;
alter table public.live_events enable row level security;
drop policy if exists "admin read live_visitors" on public.live_visitors;
create policy "admin read live_visitors" on public.live_visitors for select to authenticated using ((select public.is_admin()));
drop policy if exists "admin read live_events" on public.live_events;
create policy "admin read live_events" on public.live_events for select to authenticated using ((select public.is_admin()));
revoke all on public.live_visitors, public.live_events from anon;
grant select on public.live_visitors, public.live_events to authenticated;

-- Tiempo real (Supabase Realtime respeta la RLS: solo el equipo admin recibe los cambios).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'live_events') then
      alter publication supabase_realtime add table public.live_events;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'live_visitors') then
      alter publication supabase_realtime add table public.live_visitors;
    end if;
  end if;
end $$;

-- Registro desde el servidor de la tienda (clave secreta). Los precios los pone la base, nunca el navegador.
create or replace function public.live_track(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_lid uuid;
  v_kind text := p ->> 'kind';
  v_m jsonb := coalesce(p -> 'meta', '{}'::jsonb);
  v_product uuid;
  v_variant uuid;
  v_qty int;
  v_value int;
  v_cart uuid;
  v_test boolean := public._is_test_campaign(v_m ->> 'campaign');
  v jsonb;
begin
  if coalesce(p ->> 'lid', '') !~ '^[0-9a-f-]{36}$' then return; end if;
  v_lid := (p ->> 'lid')::uuid;
  if v_kind is null or v_kind not in ('page_view', 'product_view', 'add_to_cart', 'remove_from_cart', 'checkout_started', 'heartbeat') then
    raise exception 'INVALID_KIND';
  end if;
  if coalesce(p ->> 'cart_id', '') ~ '^[0-9a-f-]{36}$' then v_cart := (p ->> 'cart_id')::uuid; end if;
  if coalesce(p ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then
    select id into v_product from public.products where id = (p ->> 'product_id')::uuid;
  end if;
  if coalesce(p ->> 'variant_id', '') ~ '^[0-9a-f-]{36}$' then
    select id, product_id, price_cents into v_variant, v_product, v_value from public.product_variants where id = (p ->> 'variant_id')::uuid;
  end if;
  v_qty := least(greatest(coalesce((p ->> 'quantity')::int, 1), 1), 50);

  insert into public.live_visitors as lv (lid, path, product_id, cart_id, source, medium, campaign, device, country, region, city, lat, lon, locale, page_views, is_test)
  values (v_lid, left(p ->> 'path', 300), case when v_kind = 'product_view' then v_product end, v_cart,
          left(v_m ->> 'source', 40), left(v_m ->> 'medium', 40), left(v_m ->> 'campaign', 80), left(v_m ->> 'device', 20),
          nullif(left(v_m ->> 'country', 2), ''), left(v_m ->> 'region', 60), left(v_m ->> 'city', 60),
          round((v_m ->> 'lat')::numeric, 1), round((v_m ->> 'lon')::numeric, 1), left(v_m ->> 'locale', 5),
          case when v_kind = 'page_view' then 1 else 0 end, v_test)
  on conflict (lid) do update set
    last_seen  = now(),
    path       = coalesce(excluded.path, lv.path),
    product_id = case when v_kind = 'product_view' then excluded.product_id when v_kind = 'page_view' then null else lv.product_id end,
    cart_id    = coalesce(excluded.cart_id, lv.cart_id),
    page_views = lv.page_views + excluded.page_views,
    -- ubicación y origen: los de la primera actividad (como Shopify, por sesión)
    country    = coalesce(lv.country, excluded.country),
    region     = coalesce(lv.region, excluded.region),
    city       = coalesce(lv.city, excluded.city),
    lat        = coalesce(lv.lat, excluded.lat),
    lon        = coalesce(lv.lon, excluded.lon),
    source     = coalesce(lv.source, excluded.source),
    medium     = coalesce(lv.medium, excluded.medium),
    campaign   = coalesce(lv.campaign, excluded.campaign),
    is_test    = lv.is_test or excluded.is_test;

  if v_kind = 'heartbeat' then return; end if;
  if v_kind in ('add_to_cart', 'remove_from_cart') and v_variant is null then return; end if;
  -- el primer page_view en la misma ruta en menos de 2 s (recarga doble) no se repite
  if v_kind = 'page_view' and exists (select 1 from public.live_events e where e.lid = v_lid and e.kind = 'page_view'
      and e.path is not distinct from left(p ->> 'path', 300) and e.at > now() - interval '2 seconds') then return; end if;

  select to_jsonb(lv) into v from public.live_visitors lv where lv.lid = v_lid;
  insert into public.live_events (lid, kind, path, product_id, variant_id, quantity, value_cents, source, device, country, region, city, is_test)
  values (v_lid, v_kind, left(p ->> 'path', 300), v_product, v_variant,
          case when v_kind in ('add_to_cart', 'remove_from_cart') then v_qty end,
          case when v_kind in ('add_to_cart', 'remove_from_cart') then v_value * v_qty end,
          v ->> 'source', v ->> 'device', v ->> 'country', v ->> 'region', v ->> 'city', (v ->> 'is_test')::boolean);
end $$;
revoke all on function public.live_track(jsonb) from public, anon, authenticated;
grant execute on function public.live_track(jsonb) to service_role;

-- Compra confirmada por el webhook FIRMADO de Stripe (nunca por llegar a la página de gracias). Idempotente.
create or replace function public.live_purchase(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o record; v_lid uuid; v jsonb;
begin
  select id, total_cents, channel, payment_status into o from public.orders where id = p_order;
  if o.id is null or o.payment_status::text <> 'paid' then return; end if;
  select lv.lid into v_lid from public.carts c join public.live_visitors lv on lv.cart_id = c.id
   where c.order_id = p_order order by lv.last_seen desc limit 1;
  if v_lid is not null then select to_jsonb(lv) into v from public.live_visitors lv where lv.lid = v_lid; end if;
  insert into public.live_events (lid, kind, value_cents, order_id, source, device, country, region, city, is_test)
  values (v_lid, 'purchase', o.total_cents, o.id, v ->> 'source', v ->> 'device', v ->> 'country', v ->> 'region', v ->> 'city', coalesce((v ->> 'is_test')::boolean, false))
  on conflict (order_id) where kind = 'purchase' do nothing;
end $$;
revoke all on function public.live_purchase(uuid) from public, anon, authenticated;
grant execute on function public.live_purchase(uuid) to service_role;

-- Foto del momento para el panel (solo admin). «Hoy» en la hora de la tienda (Nueva York).
create or replace function public.live_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
  r jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  with online as (
    select * from public.live_visitors where last_seen > now() - interval '5 minutes' and not is_test
  ), carts_on as (
    select o.lid, c.subtotal_cents, c.item_count from online o join public.carts c on c.id = o.cart_id
     where c.status = 'active' and c.item_count > 0 and not c.is_test
  ), checking as (
    select distinct e.lid from public.live_events e join online o on o.lid = e.lid
     where e.kind = 'checkout_started' and e.at > now() - interval '10 minutes'
       and not exists (select 1 from public.live_events p where p.lid = e.lid and p.kind = 'purchase' and p.at >= e.at)
  ), today as (
    select * from public.live_events where at >= v_today and not is_test
  )
  select jsonb_build_object(
    'now', now(),
    'online', (select count(*) from online),
    'active_carts', (select count(*) from carts_on),
    'active_carts_value_cents', (select coalesce(sum(subtotal_cents), 0) from carts_on),
    'checking_out', (select count(*) from checking),
    'purchased_10m', (select count(*) from public.live_events where kind = 'purchase' and at > now() - interval '10 minutes' and not is_test),
    'today', jsonb_build_object(
      'visitors', (select count(distinct lid) from public.live_visitors where last_seen >= v_today and not is_test),
      'page_views', (select count(*) from today where kind = 'page_view'),
      'product_views', (select count(*) from today where kind = 'product_view'),
      'adds', (select count(*) from today where kind = 'add_to_cart'),
      'removes', (select count(*) from today where kind = 'remove_from_cart'),
      'checkouts', (select count(*) from today where kind = 'checkout_started'),
      'purchases', (select count(*) from today where kind = 'purchase'),
      'sales_cents', (select coalesce(sum(value_cents), 0) from today where kind = 'purchase'),
      'v_viewed', (select count(distinct lid) from today where kind = 'product_view'),
      'v_added', (select count(distinct lid) from today where kind = 'add_to_cart'),
      'v_checkout', (select count(distinct lid) from today where kind = 'checkout_started'),
      'v_purchased', (select count(*) from today where kind = 'purchase')
    ),
    'places', coalesce((select jsonb_agg(x order by x.n desc) from (
      select country, region, city, lat, lon, count(*) n from online group by 1, 2, 3, 4, 5) x), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(x order by x.n desc) from (
      select coalesce(source, 'directo') source, count(*) n from online group by 1) x), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(x order by x.n desc) from (
      select coalesce(device, 'otro') device, count(*) n from online group by 1) x), '[]'::jsonb),
    'viewing', coalesce((select jsonb_agg(x order by x.n desc) from (
      select o.product_id, coalesce(t.name, '—') name, count(*) n from online o
        left join public.product_translations t on t.product_id = o.product_id and t.locale = 'es'
       where o.product_id is not null group by 1, 2 limit 8) x), '[]'::jsonb),
    'feed', coalesce((select jsonb_agg(x order by x.at desc) from (
      select e.id, e.at, e.kind, e.lid, e.path, e.quantity, e.value_cents, e.source, e.device, e.country, e.region, e.city,
             t.name product, v.title variant, ord.order_number
        from public.live_events e
        left join public.product_translations t on t.product_id = e.product_id and t.locale = 'es'
        left join public.product_variants v on v.id = e.variant_id
        left join public.orders ord on ord.id = e.order_id
       where not e.is_test and e.at > now() - interval '24 hours'
       order by e.at desc limit 60) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.live_snapshot() from public, anon;
grant execute on function public.live_snapshot() to authenticated;

-- Limpieza: la actividad en vivo se conserva 7 días (la analítica histórica no se toca).
create or replace function public.live_cleanup() returns void language sql security definer set search_path = '' as $$
  delete from public.live_events where at < now() - interval '7 days';
  delete from public.live_visitors where last_seen < now() - interval '7 days';
$$;
revoke all on function public.live_cleanup() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'live-cleanup';
    perform cron.schedule('live-cleanup', '17 4 * * *', 'select public.live_cleanup()');
  end if;
end $$;
