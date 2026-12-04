-- =============================================================================
-- MAXLO v1.0 · Entrega B — Pedidos (web y manuales)
-- Reutiliza: orders, order_items, order_item_costs, payments, refunds, shipments, order_events,
-- consume_stock_for_order (inventario), admin_prepare_orders (empaque), warranty_reserve_cents.
-- Reglas:
--   * Una venta manual usa el MISMO inventario que la web; si no hay stock, no se registra.
--   * Estados: pending (sin pagar) → paid → preparing → shipped → delivered. Nada se borra.
--   * Cancelar/reembolsar con "devolver al inventario" suma las piezas y deja de contar su costo.
--   * Dinero (ventas, reembolsos) = solo administradoras; empaque y envíos = también el equipo.
-- =============================================================================

alter table public.orders
  add column if not exists packaged_at timestamptz,
  add column if not exists packaging_type_id uuid references public.packaging_types (id) on delete set null,
  add column if not exists restocked_at timestamptz;

-- Línea de un pedido + garantía + costo congelado (compartido por ventas manuales).
create or replace function public._order_add_line(p_order uuid, p_variant uuid, p_qty integer, p_unit integer,
                                                  p_disc integer, p_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v record; v_policy uuid; v_months integer; v_item uuid; v_cost record;
begin
  select pv.id, pv.sku, nullif(pv.title, 'Única') title, pr.id product_id, coalesce(t.name, pv.sku) name,
         coalesce(pr.warranty_policy_id, cat.default_warranty_policy_id) policy
    into v
    from public.product_variants pv join public.products pr on pr.id = pv.product_id
    left join public.categories cat on cat.id = pr.primary_category_id
    left join public.product_translations t on t.product_id = pr.id and t.locale = 'es'
   where pv.id = p_variant;
  if not found then raise exception 'VARIANT_UNAVAILABLE' using errcode = 'P0001'; end if;
  select duration_months into v_months from public.warranty_policies where id = v.policy;
  insert into public.order_items (order_id, variant_id, product_id, product_name, variant_title, sku, quantity,
    unit_price_cents, discount_cents, line_total_cents, warranty_policy_id, warranty_months, warranty_starts_on, warranty_ends_on)
  values (p_order, v.id, v.product_id, v.name, v.title, v.sku, p_qty, p_unit, p_disc, p_unit * p_qty - p_disc,
    v.policy, coalesce(v_months, 0), case when v_months > 0 then p_at::date end,
    case when v_months > 0 then (p_at + make_interval(months => v_months))::date end)
  returning id into v_item;
  select id, total_unit_cost_cents into v_cost from public.variant_costs where variant_id = p_variant and is_current;
  if v_cost.total_unit_cost_cents is not null then
    insert into public.order_item_costs (order_item_id, unit_cost_cents, variant_cost_id)
    values (v_item, v_cost.total_unit_cost_cents, v_cost.id);
  end if;
end $$;

-- 1. Venta manual (Instagram, TikTok, WhatsApp, en persona, otro) --------------------------------
-- p = {channel, customer_name, email?, phone?, instagram?, items:[{variant_id, quantity, unit_price_cents}],
--      discount_cents?, shipping_cents?, tax_cents?, paid (bool), method_label?, fee_cents?, note?, address?}
create or replace function public.admin_create_manual_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_channel public.sales_channel; v_paid boolean := coalesce((p ->> 'paid')::boolean, true);
  v_order uuid; v_number bigint; v_customer uuid; v_email text; v_sub integer := 0; v_disc integer;
  v_ship integer; v_tax integer; v_total integer; v_pct numeric; v_at timestamptz := now(); l jsonb;
  v_n integer; v_i integer := 0; v_left integer; v_line integer; v_ld integer; v_stock text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  v_channel := (p ->> 'channel')::public.sales_channel;
  if v_channel = 'web' then raise exception 'USE_WEB_CHECKOUT' using errcode = 'P0001'; end if;
  select count(*) into v_n from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb));
  if v_n < 1 or v_n > 30 then raise exception 'INVALID_ITEMS' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'items') x
              where coalesce((x ->> 'quantity')::integer, 0) not between 1 and 50
                 or coalesce((x ->> 'unit_price_cents')::integer, 0) <= 0) then
    raise exception 'INVALID_ITEMS' using errcode = 'P0001';
  end if;
  if (select count(distinct x ->> 'variant_id') from jsonb_array_elements(p -> 'items') x) <> v_n then
    raise exception 'DUPLICATE_ITEMS' using errcode = 'P0001';
  end if;
  select sum((x ->> 'quantity')::integer * (x ->> 'unit_price_cents')::integer) into v_sub from jsonb_array_elements(p -> 'items') x;
  v_disc := greatest(coalesce((p ->> 'discount_cents')::integer, 0), 0);
  v_ship := greatest(coalesce((p ->> 'shipping_cents')::integer, 0), 0);
  v_tax := greatest(coalesce((p ->> 'tax_cents')::integer, 0), 0);
  if v_disc > v_sub then raise exception 'DISCOUNT_TOO_HIGH' using errcode = 'P0001'; end if;
  v_total := v_sub - v_disc + v_ship + v_tax;
  if nullif(trim(p ->> 'customer_name'), '') is null then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;

  v_email := nullif(lower(trim(p ->> 'email')), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL' using errcode = 'P0001'; end if;
  if v_email is not null then
    insert into public.customers (email, full_name, phone_e164, instagram_handle)
    values (v_email, trim(p ->> 'customer_name'), nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'instagram'), ''))
    on conflict (email) do update set full_name = coalesce(public.customers.full_name, excluded.full_name),
      phone_e164 = coalesce(public.customers.phone_e164, excluded.phone_e164),
      instagram_handle = coalesce(public.customers.instagram_handle, excluded.instagram_handle), updated_at = now()
    returning id into v_customer;
  end if;

  insert into public.orders (channel, status, payment_status, customer_id, email, phone_e164, customer_name, shipping_address,
    subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents, payment_provider, payment_method_label,
    customer_note, created_by, paid_at)
  values (v_channel, (case when v_paid then 'paid' else 'pending' end)::public.order_status,
    (case when v_paid then 'paid' else 'unpaid' end)::public.payment_status,
    v_customer, v_email, nullif(trim(p ->> 'phone'), ''), trim(p ->> 'customer_name'), p -> 'address',
    v_sub, v_disc, v_ship, v_tax, v_total, 'manual', nullif(trim(p ->> 'method_label'), ''),
    nullif(trim(p ->> 'note'), ''), (select auth.uid()), case when v_paid then v_at end)
  returning id, order_number into v_order, v_number;

  -- El descuento del pedido se reparte entre las líneas (la última absorbe el redondeo).
  v_left := v_disc;
  for l in select x from jsonb_array_elements(p -> 'items') x loop
    v_i := v_i + 1;
    v_line := (l ->> 'quantity')::integer * (l ->> 'unit_price_cents')::integer;
    v_ld := case when v_i = v_n then v_left else least(v_left, round(v_disc::numeric * v_line / v_sub)::integer) end;
    v_left := v_left - v_ld;
    perform public._order_add_line(v_order, (l ->> 'variant_id')::uuid, (l ->> 'quantity')::integer,
                                   (l ->> 'unit_price_cents')::integer, v_ld, v_at);
  end loop;

  v_stock := public.consume_stock_for_order(v_order, null);
  if v_stock <> 'ok' then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if; -- se deshace todo

  if v_paid then
    insert into public.payments (order_id, provider, method_label, amount_cents, fee_cents, status)
    values (v_order, 'manual', nullif(trim(p ->> 'method_label'), ''), v_total, nullif(p ->> 'fee_cents', '')::integer, 'paid');
    select warranty_reserve_pct into v_pct from public.business_settings where id = 1;
    update public.orders set warranty_reserve_cents = round((v_sub - v_disc) * coalesce(v_pct, 0) / 100) where id = v_order;
    update public.business_settings set initial_investment_closed_at = coalesce(initial_investment_closed_at, now()) where id = 1;
  end if;
  insert into public.order_events (order_id, type, to_status, message, actor_id)
  values (v_order, 'created', case when v_paid then 'paid'::public.order_status else 'pending' end,
          format('Venta manual por %s', v_channel), (select auth.uid()));
  return jsonb_build_object('order_id', v_order, 'order_number', v_number);
end $$;

-- 2. Cobrar un pedido manual que quedó pendiente --------------------------------------------------
create or replace function public.admin_order_mark_paid(p_order uuid, p_method text, p_fee integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_pct numeric;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status <> 'pending' or o.payment_status <> 'unpaid' then raise exception 'INVALID_TRANSITION' using errcode = 'P0001'; end if;
  insert into public.payments (order_id, provider, method_label, amount_cents, fee_cents, status)
  values (p_order, 'manual', nullif(trim(p_method), ''), o.total_cents, p_fee, 'paid');
  select warranty_reserve_pct into v_pct from public.business_settings where id = 1;
  update public.orders set status = 'paid', payment_status = 'paid', paid_at = now(), updated_at = now(),
         payment_method_label = coalesce(nullif(trim(p_method), ''), payment_method_label),
         warranty_reserve_cents = round((subtotal_cents - discount_cents) * coalesce(v_pct, 0) / 100)
   where id = p_order;
  update public.business_settings set initial_investment_closed_at = coalesce(initial_investment_closed_at, now()) where id = 1;
  insert into public.order_events (order_id, type, from_status, to_status, message, actor_id)
  values (p_order, 'payment_succeeded', 'pending', 'paid', format('Pago registrado (%s)', coalesce(nullif(trim(p_method), ''), 'manual')), (select auth.uid()));
end $$;

-- 3. Avanzar el estado: preparando / entregado ----------------------------------------------------
create or replace function public.admin_order_set_status(p_order uuid, p_status public.order_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not ((o.status = 'paid' and p_status = 'preparing')
       or (o.status = 'shipped' and p_status = 'delivered')
       or (o.status in ('paid', 'preparing') and p_status = 'delivered' and o.channel = 'in_person')) then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;
  update public.orders set status = p_status, updated_at = now(),
         delivered_at = case when p_status = 'delivered' then now() else delivered_at end
   where id = p_order;
  update public.shipments set delivered_at = coalesce(delivered_at, now()) where order_id = p_order and p_status = 'delivered';
  insert into public.order_events (order_id, type, from_status, to_status, message, is_internal, actor_id)
  values (p_order, 'status_changed', o.status, p_status, nullif(trim(p_note), ''), false, (select auth.uid()));
end $$;

-- 4. Empacar: descuenta los insumos del tipo de empaque (una sola vez por pedido) ----------------
create or replace function public.admin_order_pack(p_order uuid, p_type uuid)
returns numeric language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_cost numeric;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.packaged_at is not null then raise exception 'ALREADY_PACKED' using errcode = 'P0001'; end if;
  if o.status not in ('paid', 'preparing') then raise exception 'INVALID_TRANSITION' using errcode = 'P0001'; end if;
  v_cost := public.admin_prepare_orders(p_type, 1, format('Pedido #%s', o.order_number));
  update public.orders set packaged_at = now(), packaging_type_id = p_type, updated_at = now(),
         status = (case when status = 'paid' then 'preparing' else status end)::public.order_status
   where id = p_order;
  insert into public.order_events (order_id, type, from_status, to_status, message, actor_id)
  values (p_order, 'packed', o.status, 'preparing', format('Empacado (insumos US$%s)', to_char(round(v_cost, 2), 'FM999990.00')), (select auth.uid()));
  return v_cost;
end $$;

-- 5. Enviar: guía, transportadora y costo real de la etiqueta ---------------------------------------
create or replace function public.admin_order_ship(p_order uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_url text := nullif(trim(p ->> 'tracking_url'), '');
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status not in ('paid', 'preparing') then raise exception 'INVALID_TRANSITION' using errcode = 'P0001'; end if;
  if v_url is not null and v_url !~ '^https://' then raise exception 'INVALID_URL' using errcode = 'P0001'; end if;
  insert into public.shipments (order_id, carrier, service, tracking_number, tracking_url, label_cost_cents, shipped_at)
  values (p_order, nullif(trim(p ->> 'carrier'), ''), nullif(trim(p ->> 'service'), ''), nullif(trim(p ->> 'tracking_number'), ''),
          v_url, nullif(p ->> 'label_cost_cents', '')::integer, now());
  update public.orders set status = 'shipped', shipped_at = now(), updated_at = now() where id = p_order;
  insert into public.order_events (order_id, type, from_status, to_status, message, is_internal, actor_id)
  values (p_order, 'status_changed', o.status, 'shipped',
          concat_ws(' · ', 'Enviado', nullif(trim(p ->> 'carrier'), ''), nullif(trim(p ->> 'tracking_number'), '')), false, (select auth.uid()));
end $$;

-- Devuelve al inventario todas las piezas de un pedido (una sola vez).
create or replace function public._order_restock(p_order uuid, p_type public.inventory_movement_type)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_after integer;
begin
  if exists (select 1 from public.orders where id = p_order and restocked_at is not null) then return; end if;
  -- Solo lo que de verdad salió del inventario por este pedido.
  for r in select variant_id, -sum(quantity_delta)::integer qty from public.inventory_movements
            where order_id = p_order and type = 'sale' group by 1 having -sum(quantity_delta) > 0 order by 1 loop
    update public.inventory_levels set on_hand = on_hand + r.qty, updated_at = now()
     where variant_id = r.variant_id returning on_hand into v_after;
    insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, order_id, reason, created_by)
    values (r.variant_id, p_type, r.qty, v_after, p_order, 'Devuelto por cancelación/reembolso', (select auth.uid()));
  end loop;
  update public.orders set restocked_at = now() where id = p_order;
end $$;

-- 6. Cancelar un pedido SIN cobrar (pendiente): vuelve el stock ----------------------------------
create or replace function public.admin_order_cancel(p_order uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.payment_status <> 'unpaid' or o.status <> 'pending' then raise exception 'USE_REFUND' using errcode = 'P0001'; end if;
  perform public._order_restock(p_order, 'cancellation');
  update public.orders set status = 'cancelled', cancelled_at = now(), updated_at = now() where id = p_order;
  insert into public.order_events (order_id, type, from_status, to_status, message, actor_id)
  values (p_order, 'cancelled', o.status, 'cancelled', nullif(trim(p_reason), ''), (select auth.uid()));
end $$;

-- 7. Reembolso (total o parcial). Con p_restock las piezas vuelven al inventario y su costo deja de
--    contar en Finanzas. Si es total, el pedido queda cancelado/reembolsado y sin reserva de garantía.
--    p_provider_ref = id del reembolso en Stripe (re_…), cuando aplica.
create or replace function public.admin_order_refund(p_order uuid, p_amount integer, p_reason text, p_restock boolean,
                                                     p_provider_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_pay uuid; v_full boolean; v_new integer; v_status public.order_status;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.payment_status not in ('paid', 'partially_refunded') then raise exception 'NOT_PAID' using errcode = 'P0001'; end if;
  if p_amount is null or p_amount < 1 or p_amount > o.total_cents - o.refunded_cents then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  v_new := o.refunded_cents + p_amount;
  v_full := v_new = o.total_cents;
  select id into v_pay from public.payments where order_id = p_order and status in ('paid', 'partially_refunded') order by created_at limit 1;
  insert into public.refunds (order_id, payment_id, amount_cents, reason, provider_ref, restocked, created_by)
  values (p_order, v_pay, p_amount, trim(p_reason), nullif(p_provider_ref, ''), coalesce(p_restock, false), (select auth.uid()));
  if p_restock then perform public._order_restock(p_order, 'return'); end if;
  v_status := case when v_full and o.status in ('paid', 'preparing', 'pending') then 'cancelled'
                   when v_full then 'refunded' else o.status end;
  update public.orders set refunded_cents = v_new, updated_at = now(),
         payment_status = (case when v_full then 'refunded' else 'partially_refunded' end)::public.payment_status,
         status = v_status, cancelled_at = case when v_status = 'cancelled' then now() else cancelled_at end,
         warranty_reserve_cents = case when v_full then 0 else warranty_reserve_cents end
   where id = p_order;
  update public.payments set status = (case when v_full then 'refunded' else 'partially_refunded' end)::public.payment_status where id = v_pay;
  insert into public.order_events (order_id, type, from_status, to_status, message, actor_id)
  values (p_order, 'refund', o.status, v_status,
          format('Reembolso US$%s%s: %s', to_char(p_amount / 100.0, 'FM999990.00'), case when p_restock then ' (piezas devueltas al inventario)' else '' end, trim(p_reason)),
          (select auth.uid()));
  return jsonb_build_object('full', v_full, 'refunded_cents', v_new, 'status', v_status);
end $$;

-- 8. Nota interna -----------------------------------------------------------------------------------
create or replace function public.admin_order_note(p_order uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if nullif(trim(p_note), '') is null or length(p_note) > 1000 then raise exception 'INVALID_NOTE' using errcode = 'P0001'; end if;
  insert into public.order_events (order_id, type, message, actor_id) values (p_order, 'note', trim(p_note), (select auth.uid()));
end $$;

-- 9. Finanzas: el costo de piezas devueltas al inventario ya no cuenta como costo vendido ----------
create or replace function public.admin_finance_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_initial bigint; v_additional bigint; v_sales bigint; v_cogs bigint; v_fees bigint; v_ship bigint;
  v_expenses bigint; v_pack bigint; v_reserved bigint; v_used bigint; v_orders integer; v_mat bigint; v_tools bigint;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(round(sum(t.total_usd) filter (where p.investment_phase = 'initial') * 100), 0),
         coalesce(round(sum(t.total_usd) filter (where p.investment_phase = 'additional') * 100), 0)
    into v_initial, v_additional
    from public.purchases p join public.v_purchase_totals t on t.purchase_id = p.id where p.status = 'confirmed';

  select count(*), coalesce(sum(o.total_cents - o.tax_cents - o.refunded_cents), 0), coalesce(sum(o.warranty_reserve_cents), 0)
    into v_orders, v_sales, v_reserved
    from public.orders o where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(c.unit_cost_cents * i.quantity), 0) into v_cogs
    from public.order_items i join public.order_item_costs c on c.order_item_id = i.id
    join public.orders o on o.id = i.order_id
   where o.payment_status in ('paid', 'partially_refunded', 'refunded') and o.restocked_at is null;
  select coalesce(sum(pay.fee_cents), 0) into v_fees
    from public.payments pay join public.orders o on o.id = pay.order_id where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(s.label_cost_cents), 0) into v_ship from public.shipments s;
  select coalesce(sum(e.amount_usd_cents), 0), coalesce(sum(e.amount_usd_cents) filter (where c.uses_warranty_reserve), 0)
    into v_expenses, v_used
    from public.expenses e left join public.expense_categories c on c.id = e.category_id where e.voided_at is null;
  select coalesce(round(sum(cost_usd) * 100), 0) into v_pack from public.material_movements where kind = 'order_prep';
  select coalesce(round(sum(s.on_hand * c.purchase_unit_cost_usd) filter (where m.category <> 'tools') * 100), 0),
         coalesce(round(sum(s.on_hand * c.purchase_unit_cost_usd) filter (where m.category = 'tools') * 100), 0)
    into v_mat, v_tools
    from public.materials m join public.v_material_stock s on s.material_id = m.id
    join public.v_material_costs c on c.material_id = m.id where m.is_active and s.on_hand > 0;

  return jsonb_build_object(
    'initial_cents', v_initial, 'additional_cents', v_additional, 'accumulated_cents', v_initial + v_additional,
    'initial_closed_at', (select initial_investment_closed_at from public.business_settings where id = 1),
    'materials_stock_cents', v_mat, 'tools_cents', v_tools,
    'paid_orders', v_orders, 'sales_cents', v_sales, 'cogs_cents', v_cogs,
    'gross_cents', v_sales - v_cogs,
    'fees_cents', v_fees, 'shipping_cents', v_ship, 'packaging_used_cents', v_pack, 'expenses_cents', v_expenses,
    'net_cents', v_sales - v_cogs - v_fees - v_ship - v_pack - v_expenses,
    'recovered_cents', v_sales - v_fees - v_ship - v_expenses,
    'pending_recovery_cents', greatest(v_initial - (v_sales - v_fees - v_ship - v_expenses), 0),
    'reserve_cents', v_reserved, 'reserve_used_cents', v_used, 'reserve_available_cents', v_reserved - v_used,
    'available_cents', (v_sales - v_fees - v_ship - v_expenses) - v_additional - (v_reserved - v_used)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array['public._order_add_line(uuid, uuid, integer, integer, integer, timestamptz)',
    'public._order_restock(uuid, public.inventory_movement_type)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['public.admin_create_manual_order(jsonb)', 'public.admin_order_mark_paid(uuid, text, integer)',
    'public.admin_order_set_status(uuid, public.order_status, text)', 'public.admin_order_pack(uuid, uuid)',
    'public.admin_order_ship(uuid, jsonb)', 'public.admin_order_cancel(uuid, text)',
    'public.admin_order_refund(uuid, integer, text, boolean, text)', 'public.admin_order_note(uuid, text)',
    'public.admin_finance_overview()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
