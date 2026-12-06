-- P1 · Cambios y devoluciones desde "Mi pedido" (política aprobada 6-dic):
--  · 14 días desde la entrega · aretes/topitos sin cambio por cambio de opinión · sets completos
--  · voluntarias: la clienta paga el envío y envía con número de seguimiento · defecto/error de MAXLO: MAXLO organiza y paga
--  · 7 días naturales para enviar tras la autorización · inspección en 3 días hábiles al recibir · reembolso en 5 días hábiles
-- La dirección de devolución es PRIVADA: solo el equipo la ve y se envía por correo al aprobar.

-- 1. Columnas nuevas -------------------------------------------------------------------------------
alter table public.return_requests add column if not exists source text not null default 'admin' check (source in ('admin', 'web'));
alter table public.return_requests add column if not exists ship_by date;              -- 7 días naturales desde la aprobación
alter table public.return_requests add column if not exists return_tracking text check (return_tracking is null or return_tracking ~ '^[A-Za-z0-9 -]{6,40}$');
alter table public.return_requests add column if not exists inspect_by date;           -- 3 días hábiles desde la recepción
alter table public.return_requests add column if not exists inspection_result text check (inspection_result in ('accepted', 'rejected'));
alter table public.return_requests add column if not exists inspection_notes text;
alter table public.return_requests add column if not exists inspected_at timestamptz;
alter table public.return_requests add column if not exists return_shipping_cents integer check (return_shipping_cents is null or return_shipping_cents >= 0);
alter table public.return_requests add column if not exists set_complete boolean;      -- la clienta confirma que el set va completo

-- 2. Dirección de devoluciones (privada) ------------------------------------------------------------
create table if not exists public.private_settings (
  id              smallint primary key default 1 check (id = 1),
  return_address  text check (return_address is null or char_length(return_address) between 10 and 400),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references auth.users (id)
);
insert into public.private_settings (id) values (1) on conflict do nothing;
alter table public.private_settings enable row level security;
drop policy if exists "staff read private_settings" on public.private_settings;
create policy "staff read private_settings" on public.private_settings for select to authenticated using ((select public.is_staff()));
revoke all on public.private_settings from anon;

create or replace function public.admin_set_return_address(p_address text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.private_settings set return_address = nullif(trim(coalesce(p_address, '')), ''), updated_at = now(), updated_by = (select auth.uid()) where id = 1;
end $$;
revoke all on function public.admin_set_return_address(text) from public, anon;
grant execute on function public.admin_set_return_address(text) to authenticated;

-- 3. Solicitud desde la web --------------------------------------------------------------------------
create or replace function public.public_submit_return(
  p_order_number bigint, p_email text, p_order_item_id uuid, p_kind text, p_cause text, p_reason text, p_set_complete boolean default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order uuid := public.match_order(p_order_number, p_email);
  o public.orders; v_excluded boolean; v_id uuid; v_number bigint;
begin
  if v_order is null then raise exception 'NOT_FOUND'; end if;
  select * into o from public.orders where id = v_order;
  if not exists (select 1 from public.order_items where id = p_order_item_id and order_id = v_order) then raise exception 'NOT_FOUND'; end if;
  if p_kind not in ('exchange', 'return') or p_cause not in ('change_of_mind', 'store_error', 'defective') then raise exception 'INVALID'; end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 1000 then raise exception 'INVALID_DESCRIPTION'; end if;
  if o.status in ('cancelled', 'refunded') or o.payment_status not in ('paid', 'partially_refunded') then raise exception 'ORDER_CLOSED'; end if;
  if o.delivered_at is null then raise exception 'NOT_DELIVERED'; end if;
  if current_date > (o.delivered_at at time zone 'America/New_York')::date + 14 then raise exception 'OUT_OF_WINDOW'; end if;
  select exists (select 1 from public.order_items oi join public.products p on p.id = oi.product_id
                   join public.category_translations ct on ct.category_id = p.primary_category_id
                  where oi.id = p_order_item_id and ct.locale = 'es' and ct.slug in ('aretes', 'topitos', 'topos')) into v_excluded;
  if v_excluded and p_cause = 'change_of_mind' then raise exception 'EXCLUDED_ITEM'; end if;
  if exists (select 1 from public.return_requests where order_item_id = p_order_item_id and status in ('requested', 'approved', 'received')) then
    raise exception 'ALREADY_OPEN';
  end if;
  if not public.rate_limit_hit('return:o:' || v_order::text, 3, 86400) then raise exception 'TOO_MANY'; end if;

  insert into public.return_requests (order_id, order_item_id, kind, cause, reason, within_window, excluded_item, customer_pays_return, source, set_complete)
  values (v_order, p_order_item_id, p_kind, p_cause, trim(p_reason), true, v_excluded, p_cause = 'change_of_mind', 'web', p_set_complete)
  returning id, request_number into v_id, v_number;
  insert into public.return_request_events (request_id, type, message) values (v_id, 'requested', 'Solicitud enviada por la clienta desde Mi pedido');
  insert into public.order_events (order_id, type, message)
  values (v_order, 'return_requested', case p_kind when 'exchange' then 'Solicitud de cambio (web)' else 'Solicitud de devolución (web)' end);
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
revoke all on function public.public_submit_return(bigint, text, uuid, text, text, text, boolean) from public;
grant execute on function public.public_submit_return(bigint, text, uuid, text, text, text, boolean) to anon, authenticated, service_role;

-- La clienta informa el número de seguimiento de su envío (solo devoluciones aprobadas).
create or replace function public.public_return_tracking(p_order_number bigint, p_email text, p_request_number bigint, p_tracking text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_order uuid := public.match_order(p_order_number, p_email); r public.return_requests;
begin
  if v_order is null then raise exception 'NOT_FOUND'; end if;
  select * into r from public.return_requests where order_id = v_order and request_number = p_request_number for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'approved' then raise exception 'INVALID_TRANSITION'; end if;
  if p_tracking is null or trim(p_tracking) !~ '^[A-Za-z0-9 -]{6,40}$' then raise exception 'INVALID_TRACKING'; end if;
  if not public.rate_limit_hit('rtrack:o:' || v_order::text, 10, 86400) then raise exception 'TOO_MANY'; end if;
  update public.return_requests set return_tracking = upper(regexp_replace(trim(p_tracking), '\s+', '', 'g')), updated_at = now() where id = r.id;
  insert into public.return_request_events (request_id, type, message) values (r.id, 'tracking', 'La clienta informó el número de seguimiento');
  return true;
end $$;
revoke all on function public.public_return_tracking(bigint, text, bigint, text) from public;
grant execute on function public.public_return_tracking(bigint, text, bigint, text) to anon, authenticated, service_role;

-- 4. Plazos al aprobar / recibir + inspección -------------------------------------------------------
create or replace function public.admin_update_return(p_id uuid, p_status text, p_notes text, p_refund_id uuid default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.return_requests; v_today date := (now() at time zone 'America/New_York')::date;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status in ('refunded', 'exchanged', 'closed', 'rejected') then raise exception 'INVALID_TRANSITION'; end if;
  if p_status not in ('approved', 'rejected', 'received', 'refunded', 'exchanged', 'closed') then raise exception 'INVALID_TRANSITION'; end if;
  if p_status = 'rejected' and coalesce(trim(p_notes), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_status = 'refunded' and r.kind <> 'return' then raise exception 'INVALID_TRANSITION'; end if;
  if p_status = 'exchanged' and r.kind <> 'exchange' then raise exception 'INVALID_TRANSITION'; end if;
  if p_status in ('refunded', 'exchanged') and coalesce(r.inspection_result, '') <> 'accepted' then raise exception 'INSPECTION_REQUIRED'; end if;
  if (p_status = 'refunded' or (p_status = 'closed' and r.kind = 'return' and r.inspection_result = 'accepted'))
     and p_refund_id is null and r.refund_id is null then raise exception 'REFUND_REQUIRED'; end if;
  if p_refund_id is not null and not exists (select 1 from public.refunds where id = p_refund_id and order_id = r.order_id) then
    raise exception 'NOT_FOUND';
  end if;
  update public.return_requests set
    status = p_status,
    decision_notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), decision_notes),
    approved_at = case when p_status = 'approved' then now() else approved_at end,
    ship_by = case when p_status = 'approved' then v_today + 7 else ship_by end,
    received_at = case when p_status = 'received' then now() else received_at end,
    inspect_by = case when p_status = 'received' then public.add_business_days(v_today, 3) else inspect_by end,
    refund_id = coalesce(p_refund_id, refund_id),
    closed_at = case when p_status in ('refunded', 'exchanged', 'closed', 'rejected') then now() else closed_at end,
    updated_at = now()
  where id = p_id;
  insert into public.return_request_events (request_id, type, message, actor_id)
  values (p_id, 'status', r.status || ' → ' || p_status, (select auth.uid()));
end $$;

-- Resultado de la inspección. Si se acepta una devolución, el reembolso vence en 5 días hábiles.
create or replace function public.admin_inspect_return(p_id uuid, p_result text, p_notes text, p_return_shipping_cents integer default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.return_requests; v_today date := (now() at time zone 'America/New_York')::date;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'received' then raise exception 'INVALID_TRANSITION'; end if;
  if p_result not in ('accepted', 'rejected') then raise exception 'INVALID'; end if;
  if p_result = 'rejected' and coalesce(trim(p_notes), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  update public.return_requests set
    inspection_result = p_result, inspection_notes = nullif(trim(coalesce(p_notes, '')), ''), inspected_at = now(),
    return_shipping_cents = coalesce(p_return_shipping_cents, return_shipping_cents),
    refund_due_on = case when p_result = 'accepted' and r.kind = 'return' then public.add_business_days(v_today, 5) else refund_due_on end,
    updated_at = now()
  where id = p_id;
  insert into public.return_request_events (request_id, type, message, actor_id)
  values (p_id, 'inspection', case p_result when 'accepted' then 'Inspección aprobada' else 'Inspección no aprobada' end, (select auth.uid()));
end $$;
revoke all on function public.admin_inspect_return(uuid, text, text, integer) from public, anon;
grant execute on function public.admin_inspect_return(uuid, text, text, integer) to authenticated;

-- 5. Datos para los correos (solo servidor) -----------------------------------------------------------
create or replace function public.return_email_data(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', r.request_number, 'kind', r.kind, 'cause', r.cause, 'status', r.status, 'reason', r.reason,
    'decision_notes', r.decision_notes, 'ship_by', r.ship_by, 'inspection_result', r.inspection_result,
    'inspection_notes', r.inspection_notes, 'refund_due_on', r.refund_due_on, 'customer_pays_return', r.customer_pays_return,
    'order_number', o.order_number, 'locale', o.locale, 'email', o.email::text, 'name', o.customer_name,
    'item', (select concat_ws(' · ', i.product_name, i.variant_title) from public.order_items i where i.id = r.order_item_id),
    'refund_cents', (select f.amount_cents from public.refunds f where f.id = r.refund_id),
    'return_address', case when r.status = 'approved' then (select ps.return_address from public.private_settings ps where ps.id = 1) end,
    'store', (select jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name)
                from public.store_settings s where s.id = 1))
  from public.return_requests r join public.orders o on o.id = r.order_id where r.id = p_id;
$$;
revoke all on function public.return_email_data(uuid) from public, anon, authenticated;
grant execute on function public.return_email_data(uuid) to service_role;

create or replace function public.claim_email_data(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', c.claim_number, 'status', c.status, 'reason', c.reason_category, 'description', c.description,
    'decision_notes', c.decision_notes, 'resolution', c.resolution,
    'order_number', o.order_number, 'locale', o.locale, 'email', o.email::text, 'name', o.customer_name,
    'item', (select concat_ws(' · ', i.product_name, i.variant_title) from public.order_items i where i.id = c.order_item_id),
    'store', (select jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name)
                from public.store_settings s where s.id = 1))
  from public.warranty_claims c join public.orders o on o.id = c.order_id where c.id = p_id;
$$;
revoke all on function public.claim_email_data(uuid) from public, anon, authenticated;
grant execute on function public.claim_email_data(uuid) to service_role;

-- 6. Mi pedido muestra también los cambios/devoluciones -------------------------------------------
create or replace function public.public_order_lookup(p_order_number bigint, p_email text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := public.match_order(p_order_number, p_email);
  o public.orders;
begin
  if v_id is null then return null; end if;
  select * into o from public.orders where id = v_id;
  return jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'placed_at', o.placed_at,
    'paid_at', o.paid_at,
    'shipped_at', o.shipped_at,
    'delivered_at', o.delivered_at,
    'total_cents', o.total_cents,
    'return_window_ends_on', case when o.delivered_at is null then null else (o.delivered_at at time zone 'America/New_York')::date + 14 end,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', oi.id, 'name', oi.product_name, 'variant', oi.variant_title, 'quantity', oi.quantity,
                'warranty_months', oi.warranty_months, 'warranty_ends_on', oi.warranty_ends_on,
                'no_change_of_mind', exists (select 1 from public.products p join public.category_translations ct on ct.category_id = p.primary_category_id
                                              where p.id = oi.product_id and ct.locale = 'es' and ct.slug in ('aretes', 'topitos', 'topos')),
                'is_set', exists (select 1 from public.products p left join public.category_translations ct on ct.category_id = p.primary_category_id and ct.locale = 'es'
                                   where p.id = oi.product_id and (p.kit_role = 'set_base' or ct.slug = 'cadenas-con-dije'))
                ) order by oi.created_at), '[]'::jsonb)
                from public.order_items oi where oi.order_id = v_id),
    'shipments', (select coalesce(jsonb_agg(jsonb_build_object(
                'carrier', s.carrier, 'tracking_number', s.tracking_number, 'tracking_url', s.tracking_url,
                'shipped_at', s.shipped_at, 'delivered_at', s.delivered_at) order by s.created_at), '[]'::jsonb)
                from public.shipments s where s.order_id = v_id),
    'certificates', (select coalesce(jsonb_agg(jsonb_build_object('code', ac.public_code, 'card', ac.sequence) order by ac.sequence), '[]'::jsonb)
                from public.authenticity_certificates ac where ac.order_id = v_id),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object(
                'number', wc.claim_number, 'status', wc.status, 'created_at', wc.created_at, 'order_item_id', wc.order_item_id,
                'resolution', wc.resolution) order by wc.created_at desc), '[]'::jsonb)
                from public.warranty_claims wc where wc.order_id = v_id),
    'returns', (select coalesce(jsonb_agg(jsonb_build_object(
                'number', rr.request_number, 'kind', rr.kind, 'status', rr.status, 'created_at', rr.created_at,
                'order_item_id', rr.order_item_id, 'ship_by', rr.ship_by, 'has_tracking', rr.return_tracking is not null,
                'customer_pays_return', rr.customer_pays_return) order by rr.created_at desc), '[]'::jsonb)
                from public.return_requests rr where rr.order_id = v_id));
end $$;

-- 7. Garantía: la pérdida de componentes causada por un defecto verificable SÍ se cubre.
--    Una pieza incompleta ya no bloquea la aprobación; exige nota de decisión que lo justifique.
create or replace function public.admin_update_claim(
  p_claim_id uuid, p_status public.warranty_claim_status, p_resolution public.warranty_resolution, p_decision_notes text, p_internal_notes text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.warranty_claims;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.warranty_claims where id = p_claim_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if c.status = 'resolved' and p_status <> 'resolved' then raise exception 'INVALID_TRANSITION'; end if;
  if p_status in ('approved', 'resolved') and not c.piece_is_complete and coalesce(trim(p_decision_notes), '') = '' then
    raise exception 'DEFECT_NOTE_REQUIRED';
  end if;
  if p_status = 'resolved' and p_resolution is null then raise exception 'RESOLUTION_REQUIRED'; end if;
  if p_status in ('rejected') and coalesce(trim(p_decision_notes), '') = '' then raise exception 'REASON_REQUIRED'; end if;

  update public.warranty_claims set
    status = p_status,
    resolution = coalesce(p_resolution, resolution),
    decision_notes = nullif(trim(coalesce(p_decision_notes, '')), ''),
    internal_notes = nullif(trim(coalesce(p_internal_notes, '')), ''),
    decided_at = case when p_status in ('approved', 'rejected') and c.status not in ('approved', 'rejected') then now() else decided_at end,
    decided_by = case when p_status in ('approved', 'rejected') and c.status not in ('approved', 'rejected') then (select auth.uid()) else decided_by end,
    resolved_at = case when p_status = 'resolved' and c.status <> 'resolved' then now() else resolved_at end
  where id = p_claim_id;
  if p_status <> c.status then
    insert into public.warranty_claim_events (claim_id, type, message, actor_id)
    values (p_claim_id, 'status', c.status || ' → ' || p_status, (select auth.uid()));
  end if;
end $$;

-- 8. Contacto de la tienda para los avisos internos (solo servidor).
create or replace function public.store_email_contact()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('store', jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name))
    from public.store_settings s where s.id = 1;
$$;
revoke all on function public.store_email_contact() from public, anon, authenticated;
grant execute on function public.store_email_contact() to service_role;
