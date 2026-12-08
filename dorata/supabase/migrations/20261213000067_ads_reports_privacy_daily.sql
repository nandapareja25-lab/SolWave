-- 67 · Publicidad: presupuesto y cifras que reporta la plataforma (Instagram/TikTok), separadas de lo medido por MAXLO.
--      Privacidad: el conteo anónimo pasa de totales por hora a totales por DÍA, y los valores de enlaces
--      (campaña y ruta) se limpian para que nunca se guarde un correo, teléfono o parámetro.
--      Panel: ingresos online, compras de visitas con permiso e inversión del período.

-- ── 1. Limpieza de valores de enlaces (defensa también en la base de datos) ────────────────
create or replace function public._safe_campaign(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p is null or btrim(p) = '' then null
    when lower(btrim(p)) ~ '^[a-z0-9][a-z0-9._-]{0,79}$' and lower(btrim(p)) !~ '@|%40|[0-9]{7,}' then lower(btrim(p))
    else 'otra' end
$$;
create or replace function public._safe_path(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p is null then null
    when split_part(split_part(p, '?', 1), '#', 1) ~ '@|%40|[0-9]{7,}' or left(p, 1) <> '/' then '/otra'
    else left(split_part(split_part(p, '?', 1), '#', 1), 200) end
$$;
revoke all on function public._safe_campaign(text) from public, anon, authenticated;
revoke all on function public._safe_path(text) from public, anon, authenticated;

create or replace function public.analytics_sessions_clean() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.campaign := public._safe_campaign(new.campaign);
  new.landing_path := public._safe_path(new.landing_path);
  return new;
end $$;
drop trigger if exists analytics_sessions_clean on public.analytics_sessions;
create trigger analytics_sessions_clean before insert or update of campaign, landing_path on public.analytics_sessions
  for each row execute function public.analytics_sessions_clean();

create or replace function public.analytics_events_clean() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.path := public._safe_path(new.path);
  return new;
end $$;
drop trigger if exists analytics_events_clean on public.analytics_events;
create trigger analytics_events_clean before insert or update of path on public.analytics_events
  for each row execute function public.analytics_events_clean();

-- Valores ya guardados: se limpian igual (solo cambia algo si traían un dato personal o parámetros).
update public.analytics_sessions set campaign = campaign
 where campaign is distinct from public._safe_campaign(campaign) or landing_path is distinct from public._safe_path(landing_path);
update public.analytics_events set path = path where path is distinct from public._safe_path(path);

-- ── 2. Conteo anónimo: totales por día (en la zona horaria de la tienda) ───────────────────
-- Con totales por hora, en una tienda pequeña una fila podía corresponder a una sola llegada en una hora concreta.
-- Por día, sin identificadores y sin enlazar llegadas con páginas, no se puede reconstruir el recorrido de nadie.
-- (La columna sigue llamándose "hour"; ahora guarda el inicio del día.)
create or replace function public.analytics_anon_clean() returns trigger
language plpgsql set search_path = '' as $$
declare v_tz text;
begin
  select coalesce(timezone, 'America/New_York') into v_tz from public.store_settings where id = 1;
  new.hour := (date_trunc('day', new.hour at time zone coalesce(v_tz, 'America/New_York'))) at time zone coalesce(v_tz, 'America/New_York');
  new.campaign := coalesce(public._safe_campaign(nullif(new.campaign, '')), '');
  new.path := case when new.path = '' then '' else coalesce(public._safe_path(new.path), '') end;
  return new;
end $$;
drop trigger if exists analytics_anon_clean on public.analytics_anon_hourly;
create trigger analytics_anon_clean before insert on public.analytics_anon_hourly
  for each row execute function public.analytics_anon_clean();

-- Las filas por hora que ya existen se agrupan por día (los totales no cambian; nada se pierde).
do $$
declare v_before bigint; v_after bigint;
begin
  select coalesce(sum(n), 0) into v_before from public.analytics_anon_hourly;
  create temp table _anon_old on commit drop as select * from public.analytics_anon_hourly;
  delete from public.analytics_anon_hourly;
  insert into public.analytics_anon_hourly as h (hour, kind, path, product_id, source, medium, campaign, device, country, region, city, locale, is_test, n)
  select hour, kind, path, product_id, source, medium, campaign, device, country, region, city, locale, is_test, n from _anon_old
  on conflict on constraint analytics_anon_hourly_dims do update set n = h.n + excluded.n;
  select coalesce(sum(n), 0) into v_after from public.analytics_anon_hourly;
  if v_before <> v_after then raise exception 'ANON_ROLLUP_MISMATCH % <> %', v_before, v_after; end if;
end $$;

-- ── 3. Publicidad: presupuesto y cifras reportadas por la plataforma ───────────────────────
alter table public.ad_campaigns add column if not exists budget_cents integer check (budget_cents is null or budget_cents between 0 and 100000000);

-- Lo que dice Instagram/TikTok de la campaña, anotado a mano para comparar. NO es un gasto: la inversión real
-- sale solo de Gastos › Publicidad (una sola fuente), así que nada de esta tabla se suma a la contabilidad.
create table if not exists public.ad_platform_reports (
  id                  uuid primary key default gen_random_uuid(),
  campaign_id         uuid not null references public.ad_campaigns (id) on delete cascade,
  period_start        date not null,
  period_end          date not null,
  impressions         integer check (impressions is null or impressions between 0 and 1000000000),
  reach               integer check (reach is null or reach between 0 and 1000000000),
  link_clicks         integer check (link_clicks is null or link_clicks between 0 and 100000000),
  reported_purchases  integer check (reported_purchases is null or reported_purchases between 0 and 1000000),
  reported_spend_cents integer check (reported_spend_cents is null or reported_spend_cents between 0 and 100000000),
  notes               text check (notes is null or length(notes) <= 300),
  created_by          uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  check (period_end >= period_start)
);
create index if not exists ad_platform_reports_campaign_idx on public.ad_platform_reports (campaign_id, period_end desc);
alter table public.ad_platform_reports enable row level security;
alter table public.ad_platform_reports force row level security;
drop policy if exists "admin all ad_platform_reports" on public.ad_platform_reports;
create policy "admin all ad_platform_reports" on public.ad_platform_reports for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.ad_platform_reports from anon;
drop trigger if exists ad_platform_reports_audit on public.ad_platform_reports;
create trigger ad_platform_reports_audit after insert or update or delete on public.ad_platform_reports
  for each row execute function public.audit_row();

-- ── 4. Panel: cifras adicionales del período ────────────────────────────────────────────────
-- online_*: solo pedidos web pagados. measured_orders: pedidos web cuyo carrito viene de una visita con permiso
-- (así la conversión "con permiso" divide compras y visitas del MISMO grupo). ad_spend_cents: gastos de publicidad
-- registrados con fecha dentro del período (la misma fuente que Finanzas; no se duplica nada).
create or replace function public.admin_analytics_extra(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_tz text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_to <= p_from or p_to - p_from > interval '400 days' then raise exception 'INVALID_RANGE'; end if;
  select coalesce(timezone, 'America/New_York') into v_tz from public.store_settings where id = 1;
  return (
    with paid as (select * from public.orders where placed_at >= p_from and placed_at < p_to
                    and payment_status in ('paid', 'partially_refunded') and status not in ('cancelled')),
         ses as (select id from public.analytics_sessions where started_at >= p_from and started_at < p_to and not is_test and page_views > 0)
    select jsonb_build_object(
      'online_total_cents', (select coalesce(sum(total_cents), 0) from paid where channel = 'web'),
      'online_orders', (select count(*) from paid where channel = 'web'),
      'all_total_cents', (select coalesce(sum(total_cents), 0) from paid),
      'all_orders', (select count(*) from paid),
      'measured_orders', (select count(distinct p.id) from paid p join public.carts c on c.order_id = p.id join ses s on s.id = c.session_id
                           where p.channel = 'web' and not c.is_test),
      'checkouts_paid', (select count(*) from public.checkouts k where not k.is_test and k.created_at >= p_from and k.created_at < p_to and k.order_id is not null),
      'ad_spend_cents', (select coalesce(sum(e.amount_usd_cents), 0) from public.expenses e join public.expense_categories c on c.id = e.category_id
                          where c.code = 'ads' and e.voided_at is null
                            and e.incurred_on >= (p_from at time zone v_tz)::date and e.incurred_on <= ((p_to - interval '1 second') at time zone v_tz)::date),
      'ad_campaigns_active', (select count(*) from public.ad_campaigns a
                          where a.starts_on <= ((p_to - interval '1 second') at time zone v_tz)::date
                            and (a.ends_on is null or a.ends_on >= (p_from at time zone v_tz)::date)),
      -- Canal = fuente + tipo (pagado, orgánico, Shopping gratis…), para separar Google Ads de Google orgánico y de Merchant Center.
      'anon_channels', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'medium', medium, 'count', n) order by n desc), '[]'::jsonb) from (
                          select source, medium, sum(n)::bigint n from public.analytics_anon_hourly
                           where kind = 'entry' and not is_test and hour >= p_from and hour < p_to group by 1, 2) x),
      'measured_channels', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'medium', medium, 'count', n) order by n desc), '[]'::jsonb) from (
                          select s.source, coalesce(s.medium, '') medium, count(*) n from public.analytics_sessions s
                           where s.started_at >= p_from and s.started_at < p_to and not s.is_test and s.page_views > 0 group by 1, 2) x)
    )
  );
end $$;
revoke all on function public.admin_analytics_extra(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_analytics_extra(timestamptz, timestamptz) to authenticated;
