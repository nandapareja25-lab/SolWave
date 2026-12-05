-- =============================================================================
-- Fase 1 (plan aprobado 5-dic): clientas en el panel, cambios/devoluciones y
-- cupones individuales de la promoción de Instagram (sobre el sistema de cupones existente).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Clientas: lista con resumen de compras (staff)
-- -----------------------------------------------------------------------------
create or replace function public.admin_customer_list(p_search text default null, p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, email text, full_name text, instagram_handle text, phone_e164 text, anonymized_at timestamptz,
               created_at timestamptz, orders_count integer, spent_cents bigint, last_order_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(lower(trim(coalesce(p_search, ''))), '');
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  with base as (
    select c.* from public.customers c
     where q is null
        or lower(c.email::text) like '%' || q || '%'
        or lower(coalesce(c.full_name, '')) like '%' || q || '%'
        or lower(coalesce(c.instagram_handle, '')) like '%' || ltrim(q, '@') || '%'
        or coalesce(c.phone_e164, '') like '%' || regexp_replace(q, '\D', '', 'g') || '%' and regexp_replace(q, '\D', '', 'g') <> ''
  ), stats as (
    select o.customer_id, count(*)::integer as n,
           sum(o.total_cents - o.tax_cents - o.refunded_cents)::bigint as spent, max(o.placed_at) as last_at
      from public.orders o
     where o.customer_id in (select b.id from base b) and o.payment_status in ('paid', 'partially_refunded')
     group by o.customer_id
  )
  select b.id, b.email::text, b.full_name, b.instagram_handle, b.phone_e164, b.anonymized_at, b.created_at,
         coalesce(s.n, 0), coalesce(s.spent, 0), s.last_at, count(*) over ()
    from base b left join stats s on s.customer_id = b.id
   order by s.last_at desc nulls last, b.created_at desc
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;
revoke all on function public.admin_customer_list(text, integer, integer) from public, anon;
grant execute on function public.admin_customer_list(text, integer, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Cambios y devoluciones (14 días desde la recepción; aretes/topitos/personalizadas no aplican por cambio de opinión)
-- -----------------------------------------------------------------------------
create sequence if not exists public.return_request_number_seq start 1;
create table if not exists public.return_requests (
  id              uuid primary key default gen_random_uuid(),
  request_number  bigint not null unique default nextval('public.return_request_number_seq'),
  order_id        uuid not null references public.orders (id) on delete restrict,
  order_item_id   uuid references public.order_items (id) on delete set null,
  kind            text not null check (kind in ('exchange', 'return')),
  cause           text not null check (cause in ('change_of_mind', 'store_error', 'defective')),
  reason          text not null check (char_length(reason) between 3 and 1000),
  status          text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'received', 'refunded', 'exchanged', 'closed')),
  within_window   boolean,          -- dentro de los 14 días (null = sin fecha de entrega registrada)
  excluded_item   boolean not null default false,  -- aretes/topitos: sin cambio por cambio de opinión
  customer_pays_return boolean not null,
  decision_notes  text,
  approved_at     timestamptz,
  received_at     timestamptz,
  refund_due_on   date,             -- 5 días hábiles desde la aprobación del reembolso
  refund_id       uuid references public.refunds (id) on delete set null,
  closed_at       timestamptz,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists return_requests_order on public.return_requests (order_id);
create index if not exists return_requests_status on public.return_requests (status, created_at desc);
alter table public.return_requests enable row level security;
drop policy if exists "staff read return_requests" on public.return_requests;
create policy "staff read return_requests" on public.return_requests for select to authenticated using ((select public.is_staff()));

create table if not exists public.return_request_events (
  id         bigint generated always as identity primary key,
  request_id uuid not null references public.return_requests (id) on delete cascade,
  type       text not null,
  message    text,
  actor_id   uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists return_request_events_req on public.return_request_events (request_id);
alter table public.return_request_events enable row level security;
drop policy if exists "staff read return_request_events" on public.return_request_events;
create policy "staff read return_request_events" on public.return_request_events for select to authenticated using ((select public.is_staff()));

-- Suma n días hábiles (lunes a viernes; los festivos los ajusta la dueña a mano).
create or replace function public.add_business_days(p_from date, p_days integer)
returns date language plpgsql immutable set search_path = '' as $$
declare d date := p_from; n integer := 0;
begin
  while n < p_days loop
    d := d + 1;
    if extract(isodow from d) < 6 then n := n + 1; end if;
  end loop;
  return d;
end $$;

create or replace function public.admin_create_return(p_order_id uuid, p_order_item_id uuid, p_kind text, p_cause text, p_reason text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.orders; v_id uuid; v_excluded boolean := false; v_window boolean;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.payment_status not in ('paid', 'partially_refunded') then raise exception 'NOT_PAID'; end if;
  if p_order_item_id is not null and not exists (select 1 from public.order_items where id = p_order_item_id and order_id = p_order_id) then
    raise exception 'NOT_FOUND';
  end if;
  if p_order_item_id is not null then
    select exists (select 1 from public.order_items oi join public.product_variants v on v.id = oi.variant_id
                     join public.products p on p.id = v.product_id join public.category_translations ct on ct.category_id = p.primary_category_id
                    where oi.id = p_order_item_id and ct.locale = 'es' and ct.slug in ('aretes', 'topitos', 'topos')) into v_excluded;
  end if;
  v_window := case when o.delivered_at is null then null else current_date <= (o.delivered_at at time zone 'America/New_York')::date + 14 end;
  insert into public.return_requests (order_id, order_item_id, kind, cause, reason, within_window, excluded_item, customer_pays_return, created_by)
  values (p_order_id, p_order_item_id, p_kind, p_cause, trim(p_reason), v_window, v_excluded, p_cause = 'change_of_mind', (select auth.uid()))
  returning id into v_id;
  insert into public.return_request_events (request_id, type, message, actor_id)
  values (v_id, 'requested', 'Solicitud registrada', (select auth.uid()));
  insert into public.order_events (order_id, type, message, actor_id)
  values (p_order_id, 'return_requested', case p_kind when 'exchange' then 'Solicitud de cambio' else 'Solicitud de devolución' end, (select auth.uid()));
  return v_id;
end $$;
revoke all on function public.admin_create_return(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.admin_create_return(uuid, uuid, text, text, text) to authenticated;

create or replace function public.admin_update_return(p_id uuid, p_status text, p_notes text, p_refund_id uuid default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.return_requests;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status in ('refunded', 'exchanged', 'closed', 'rejected') then raise exception 'INVALID_TRANSITION'; end if;
  if p_status not in ('approved', 'rejected', 'received', 'refunded', 'exchanged', 'closed') then raise exception 'INVALID_TRANSITION'; end if;
  if p_status = 'rejected' and coalesce(trim(p_notes), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_status = 'refunded' and r.kind <> 'return' then raise exception 'INVALID_TRANSITION'; end if;
  if p_status = 'exchanged' and r.kind <> 'exchange' then raise exception 'INVALID_TRANSITION'; end if;
  if p_refund_id is not null and not exists (select 1 from public.refunds where id = p_refund_id and order_id = r.order_id) then
    raise exception 'NOT_FOUND';
  end if;
  update public.return_requests set
    status = p_status,
    decision_notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), decision_notes),
    approved_at = case when p_status = 'approved' then now() else approved_at end,
    refund_due_on = case when p_status = 'approved' and r.kind = 'return'
                         then public.add_business_days((now() at time zone 'America/New_York')::date, 5) else refund_due_on end,
    received_at = case when p_status = 'received' then now() else received_at end,
    refund_id = coalesce(p_refund_id, refund_id),
    closed_at = case when p_status in ('refunded', 'exchanged', 'closed', 'rejected') then now() else closed_at end,
    updated_at = now()
  where id = p_id;
  insert into public.return_request_events (request_id, type, message, actor_id)
  values (p_id, 'status', r.status || ' → ' || p_status, (select auth.uid()));
end $$;
revoke all on function public.admin_update_return(uuid, text, text, uuid) from public, anon;
grant execute on function public.admin_update_return(uuid, text, text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Cupones individuales de campaña (Instagram) sobre la tabla discounts existente
-- -----------------------------------------------------------------------------
alter table public.discounts add column if not exists campaign text check (campaign is null or campaign ~ '^[a-z0-9_]{2,40}$');
alter table public.discounts add column if not exists customer_id uuid references public.customers (id) on delete set null;
alter table public.discounts add column if not exists instagram_handle text check (instagram_handle is null or instagram_handle ~ '^[A-Za-z0-9._]{1,30}$');
alter table public.discounts add column if not exists delivered_at timestamptz;
alter table public.discounts add column if not exists created_by uuid references auth.users (id);
create index if not exists discounts_campaign on public.discounts (campaign, created_at desc) where campaign is not null;

-- Un código por clienta: 10 %, un solo uso, toda la tienda, activo al crearse. No acumulable (el pago acepta un solo código).
create or replace function public.admin_create_campaign_coupon(p_campaign text, p_percent numeric, p_instagram text, p_customer_id uuid, p_ends_at timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_handle text := nullif(ltrim(trim(coalesce(p_instagram, '')), '@'), '');
  v_code text; b bytea; v_id uuid; tries integer := 0;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_campaign is null or p_campaign !~ '^[a-z0-9_]{2,40}$' then raise exception 'INVALID_CAMPAIGN'; end if;
  if p_percent is null or p_percent <= 0 or p_percent > 50 then raise exception 'INVALID_PERCENT'; end if;
  if v_handle is not null and v_handle !~ '^[A-Za-z0-9._]{1,30}$' then raise exception 'INVALID_INSTAGRAM'; end if;
  if p_ends_at is not null and p_ends_at <= now() then raise exception 'INVALID_DATES'; end if;
  if p_customer_id is not null and not exists (select 1 from public.customers where id = p_customer_id) then raise exception 'NOT_FOUND'; end if;
  loop
    tries := tries + 1;
    b := uuid_send(gen_random_uuid());
    v_code := 'IG-';
    for i in 0..5 loop v_code := v_code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from public.discounts where lower(code::text) = lower(v_code));
    if tries > 5 then raise exception 'CODE_COLLISION'; end if;
  end loop;
  insert into public.discounts (code, description, type, percent_off, scope, ends_at, usage_limit, usage_limit_per_customer,
                                is_active, campaign, customer_id, instagram_handle, created_by)
  values (v_code, 'Promoción Instagram' || coalesce(' · @' || v_handle, ''), 'percentage', p_percent, 'all', p_ends_at, 1, null,
          true, p_campaign, p_customer_id, v_handle, (select auth.uid()))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;
revoke all on function public.admin_create_campaign_coupon(text, numeric, text, uuid, timestamptz) from public, anon;
grant execute on function public.admin_create_campaign_coupon(text, numeric, text, uuid, timestamptz) to authenticated;

-- Resultado de una campaña: códigos, entregados, usados, ventas, descuento total y ganancia sobre costo de piezas.
create or replace function public.admin_campaign_stats(p_campaign text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    with d as (select * from public.discounts where campaign = p_campaign),
    o as (
      select o.id, o.subtotal_cents - o.discount_cents as net_cents, r.amount_cents as disc_cents, o.refunded_cents
        from public.discount_redemptions r join d on d.id = r.discount_id join public.orders o on o.id = r.order_id
       where o.payment_status in ('paid', 'partially_refunded')),
    c as (
      select coalesce(sum(oc.unit_cost_cents * oi.quantity), 0)::bigint as cogs, count(*) filter (where oc.order_item_id is null) as missing
        from o join public.order_items oi on oi.order_id = o.id left join public.order_item_costs oc on oc.order_item_id = oi.id)
    select jsonb_build_object(
      'codes', (select count(*) from d),
      'active', (select count(*) from d where is_active and (ends_at is null or ends_at > now()) and times_used < coalesce(usage_limit, 2147483647)),
      'delivered', (select count(*) from d where delivered_at is not null),
      'used', (select count(*) from d where times_used > 0),
      'orders', (select count(*) from o),
      'net_sales_cents', (select coalesce(sum(net_cents - refunded_cents), 0) from o),
      'discount_cents', (select coalesce(sum(disc_cents), 0) from o),
      'cogs_cents', (select cogs from c),
      'cogs_missing_lines', (select missing from c),
      'gross_profit_cents', (select coalesce(sum(net_cents - refunded_cents), 0) from o) - (select cogs from c))
  );
end $$;
revoke all on function public.admin_campaign_stats(text) from public, anon;
grant execute on function public.admin_campaign_stats(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Certificados: solo físicos (5-dic). Se cierra la verificación pública; el registro administrativo sigue.
-- -----------------------------------------------------------------------------
revoke execute on function public.public_verify_certificate(text) from anon;

-- -----------------------------------------------------------------------------
-- 5. Hilo y neopreno: 30 días por defecto de fabricación (decisión 5-dic). Duración en días para lo que no son meses.
-- -----------------------------------------------------------------------------
alter table public.warranty_policies add column if not exists duration_days integer check (duration_days is null or duration_days between 1 and 365);
update public.warranty_policies set duration_days = 30, updated_at = now() where code = 'wear_components';
update public.warranty_policy_translations t
   set name = 'Hilo y neopreno', summary = '30 días por defectos de fabricación. Independiente de la garantía de los balines.'
  from public.warranty_policies p
 where p.id = t.warranty_policy_id and p.code = 'wear_components' and t.locale = 'es';
update public.warranty_policy_translations t
   set name = 'Thread and neoprene', summary = '30 days for manufacturing defects. Separate from the bead warranty.'
  from public.warranty_policies p
 where p.id = t.warranty_policy_id and p.code = 'wear_components' and t.locale = 'en';
