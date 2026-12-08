-- Embudo de 5 etapas (llegada → producto → carrito → pago → compra), en dos grupos que NUNCA se mezclan:
--  · Conteo anónimo: pasos "alcanzados" una vez por pestaña (sin identificadores ni cookies).
--  · Con permiso de estadísticas: visitas medidas, ahora también con "checkout_started".

-- 1) Conteo anónimo: nuevos tipos de paso.
alter table public.analytics_anon_hourly drop constraint if exists analytics_anon_hourly_kind_check;
alter table public.analytics_anon_hourly add constraint analytics_anon_hourly_kind_check
  check (kind = any (array['entry', 'view', 'product', 'reach_product', 'reach_cart', 'reach_checkout']));

create or replace function public.track_anon(p jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_kind text := p ->> 'kind';
  v_product uuid;
  v_test boolean := public._is_test_campaign(p ->> 'campaign');
  v_step boolean := v_kind in ('reach_product', 'reach_cart', 'reach_checkout');
begin
  if v_kind is null or v_kind not in ('entry', 'view', 'product', 'reach_product', 'reach_cart', 'reach_checkout') then raise exception 'INVALID_KIND'; end if;
  if v_kind = 'product' then
    if coalesce(p ->> 'product_id', '') !~ '^[0-9a-f-]{36}$' then return; end if;
    select id into v_product from public.products where id = (p ->> 'product_id')::uuid;
    if v_product is null then return; end if;
  end if;

  insert into public.analytics_anon_hourly as h
    (hour, kind, path, product_id, source, medium, campaign, device, country, region, city, locale, is_test, n)
  values (
    date_trunc('hour', now()), v_kind,
    case when v_kind = 'product' or v_step then '' else coalesce(left(p ->> 'path', 200), '') end,
    v_product,
    case when v_kind = 'entry' then coalesce(nullif(left(p ->> 'source', 40), ''), 'directo') else '' end,
    case when v_kind = 'entry' then coalesce(left(p ->> 'medium', 40), '') else '' end,
    case when v_kind = 'entry' then coalesce(lower(left(p ->> 'campaign', 80)), '') else '' end,
    case when v_kind = 'entry' then case when p ->> 'device' in ('mobile', 'tablet', 'desktop') then p ->> 'device' else 'other' end else '' end,
    case when v_kind = 'entry' and (p ->> 'country') ~ '^[A-Z]{2}$' then p ->> 'country' else '' end,
    case when v_kind = 'entry' then coalesce(left(p ->> 'region', 60), '') else '' end,
    case when v_kind = 'entry' then coalesce(left(p ->> 'city', 60), '') else '' end,
    case when v_kind in ('entry', 'view') and p ->> 'locale' in ('es', 'en') then p ->> 'locale' else '' end,
    v_test, 1)
  on conflict on constraint analytics_anon_hourly_dims do update set n = h.n + 1;

  if v_kind = 'view' and not v_test then
    insert into public.analytics_anon_pulse as u (minute, n) values (date_trunc('minute', now()), 1)
    on conflict (minute) do update set n = u.n + 1;
    delete from public.analytics_anon_pulse where minute < now() - interval '1 hour';
  end if;
end $function$;
revoke all on function public.track_anon(jsonb) from public, anon, authenticated;
grant execute on function public.track_anon(jsonb) to service_role;

-- 2) Con permiso: aceptar "checkout_started" (la tabla ya lo admitía). Se edita solo la lista de tipos.
do $$
declare d text;
begin
  select pg_get_functiondef('public.track_activity(jsonb)'::regprocedure) into d;
  if position('''checkout_started''' in d) = 0 then
    d := replace(d, '(''page_view'', ''product_view'', ''add_to_cart'', ''remove_from_cart'')',
                    '(''page_view'', ''product_view'', ''add_to_cart'', ''remove_from_cart'', ''checkout_started'')');
    execute d;
  end if;
end $$;

-- 3) Embudo para el panel. Cada grupo con sus propios conteos; las compras web pagadas son un total real.
create or replace function public.admin_funnel(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_to <= p_from or p_to - p_from > interval '400 days' then raise exception 'INVALID_RANGE'; end if;
  return (
    with an as (select kind, sum(n)::bigint n from public.analytics_anon_hourly where hour >= p_from and hour < p_to and not is_test group by kind),
    ses as (select id from public.analytics_sessions where started_at >= p_from and started_at < p_to and not is_test and page_views > 0),
    ev as (select e.type, e.session_id from public.analytics_events e join ses s on s.id = e.session_id where e.occurred_at >= p_from and e.occurred_at < p_to)
    select jsonb_build_object(
      'anon', jsonb_build_object(
        'entries', coalesce((select n from an where kind = 'entry'), 0),
        'product', coalesce((select n from an where kind = 'reach_product'), 0),
        'cart', coalesce((select n from an where kind = 'reach_cart'), 0),
        'checkout', coalesce((select n from an where kind = 'reach_checkout'), 0),
        'steps_since', (select min(hour) from public.analytics_anon_hourly where kind = 'reach_product')),
      'measured', jsonb_build_object(
        'sessions', (select count(*) from ses),
        'product', (select count(distinct session_id) from ev where type = 'product_view'),
        'cart', (select count(distinct session_id) from ev where type = 'add_to_cart'),
        'checkout', (select count(distinct session_id) from ev where type = 'checkout_started'),
        'checkout_since', (select min(occurred_at) from public.analytics_events where type = 'checkout_started')),
      'web_orders', (select count(*) from public.orders o where o.channel = 'web' and o.paid_at >= p_from and o.paid_at < p_to))
  );
end $function$;
revoke all on function public.admin_funnel(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_funnel(timestamptz, timestamptz) to authenticated;
