-- En vivo: el panel distingue Google Ads (medio «pago») de Google orgánico en fuentes y registro de actividad.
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
      select coalesce(source, 'directo') source, coalesce(medium, '') medium, count(*) n from online group by 1, 2) x), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(x order by x.n desc) from (
      select coalesce(device, 'otro') device, count(*) n from online group by 1) x), '[]'::jsonb),
    'viewing', coalesce((select jsonb_agg(x order by x.n desc) from (
      select o.product_id, coalesce(t.name, '—') name, count(*) n from online o
        left join public.product_translations t on t.product_id = o.product_id and t.locale = 'es'
       where o.product_id is not null group by 1, 2 limit 8) x), '[]'::jsonb),
    'feed', coalesce((select jsonb_agg(x order by x.at desc) from (
      select e.id, e.at, e.kind, e.lid, e.path, e.quantity, e.value_cents, e.source, lv.medium, e.device, e.country, e.region, e.city,
             t.name product, v.title variant, ord.order_number
        from public.live_events e
        left join public.live_visitors lv on lv.lid = e.lid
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
