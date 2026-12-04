-- v1.0 Entrega B: pedidos manuales, estados, envío, cancelación y reembolso con devolución de stock.
-- Todo se deshace al final (nada toca datos reales).
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'admin-ord@test.local'),
                                          ('00000000-0000-0000-0000-0000000000d2', 'staff-ord@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin'),
                                                     ('00000000-0000-0000-0000-0000000000d2', 'staff');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
do $$
begin
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Topos pedido', 'slug', 'topos-pedido'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'OR-A', 'title', 'Única', 'price_cents', 3000))));
end $$;
reset role;
update public.inventory_levels set on_hand = 5 where variant_id = (select id from public.product_variants where sku = 'OR-A');
insert into public.variant_costs (variant_id, original_currency, original_amount, is_current)
select id, 'USD', 10, true from public.product_variants where sku = 'OR-A';
update public.business_settings set warranty_reserve_pct = 5 where id = 1;
select set_config('t.a', (select id::text from public.product_variants where sku = 'OR-A'), true);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);

-- ---------- O1: venta manual pagada usa el mismo inventario ----------
do $$
declare r jsonb; o public.orders;
begin
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'instagram', 'customer_name', 'Ana', 'email', 'ana@test.com',
        'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 2, 'unit_price_cents', 2800)),
        'discount_cents', 100, 'shipping_cents', 500, 'paid', true, 'method_label', 'Zelle'));
  select * into o from public.orders where id = (r ->> 'order_id')::uuid;
  assert o.status = 'paid' and o.channel = 'instagram' and o.total_cents = 5600 - 100 + 500, 'pagado: ' || o.total_cents;
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 3, 'stock 5 → 3';
  assert (select sum(discount_cents) from public.order_items where order_id = o.id) = 100, 'descuento en líneas';
  assert o.warranty_reserve_cents = 275, 'reserva 5 % de 5500: ' || o.warranty_reserve_cents;
  assert (select unit_cost_cents from public.order_item_costs c join public.order_items i on i.id = c.order_item_id where i.order_id = o.id) = 1000, 'costo';
  perform set_config('t.o1', o.id::text, true);
  raise notice 'OK O1 — venta manual: mismo inventario, descuento, costo y reserva de garantía';
end $$;

-- ---------- O2: sin stock no se registra nada ----------
do $$
declare e text;
begin
  begin perform public.admin_create_manual_order(jsonb_build_object('channel', 'whatsapp', 'customer_name', 'Bea',
          'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 4, 'unit_price_cents', 3000))));
  exception when others then e := sqlerrm; end;
  assert e = 'INSUFFICIENT_STOCK', 'sin stock: ' || coalesce(e, 'null');
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 3, 'stock intacto';
  assert (select count(*) from public.orders where customer_name = 'Bea') = 0, 'sin pedido a medias';
  e := null;
  begin perform public.admin_create_manual_order(jsonb_build_object('channel', 'web', 'customer_name', 'X',
          'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 1, 'unit_price_cents', 3000))));
  exception when others then e := sqlerrm; end;
  assert e = 'USE_WEB_CHECKOUT', 'la web solo entra por Stripe';
  raise notice 'OK O2 — sin stock o canal web: no se crea nada';
end $$;

-- ---------- O3: estados, envío y entrega (el equipo también puede) ----------
do $$
declare e text;
begin
  begin perform public.admin_order_set_status(current_setting('t.o1')::uuid, 'delivered'); exception when others then e := sqlerrm; end;
  assert e = 'INVALID_TRANSITION', 'no se salta a entregado sin enviar';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  perform public.admin_order_set_status(current_setting('t.o1')::uuid, 'preparing');
  perform public.admin_order_ship(current_setting('t.o1')::uuid, jsonb_build_object('carrier', 'USPS', 'tracking_number', '9400', 'label_cost_cents', 450));
  perform public.admin_order_set_status(current_setting('t.o1')::uuid, 'delivered');
  assert (select status from public.orders where id = current_setting('t.o1')::uuid) = 'delivered', 'entregado';
  assert (select label_cost_cents from public.shipments where order_id = current_setting('t.o1')::uuid) = 450, 'costo de envío real';
  e := null;
  begin perform public.admin_order_refund(current_setting('t.o1')::uuid, 100, 'x', false); exception when others then e := sqlerrm; end;
  assert e = 'FORBIDDEN', 'el equipo no maneja dinero';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  raise notice 'OK O3 — preparando → enviado (guía y costo) → entregado; reembolsos solo administradoras';
end $$;

-- ---------- O4: reembolso parcial y total con devolución al inventario ----------
do $$
declare r jsonb; f jsonb; c0 bigint;
begin
  c0 := (public.admin_finance_overview() ->> 'cogs_cents')::bigint;
  r := public.admin_order_refund(current_setting('t.o1')::uuid, 1000, 'Pieza rayada', false);
  assert not (r ->> 'full')::boolean and (select payment_status from public.orders where id = current_setting('t.o1')::uuid) = 'partially_refunded', 'parcial';
  r := public.admin_order_refund(current_setting('t.o1')::uuid, 5000, 'Devolución completa', true);
  assert (r ->> 'full')::boolean and r ->> 'status' = 'refunded', 'total: ' || r;
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 5, 'stock devuelto 3 → 5';
  assert (select warranty_reserve_cents from public.orders where id = current_setting('t.o1')::uuid) = 0, 'sin reserva';
  f := public.admin_finance_overview();
  assert (f ->> 'cogs_cents')::bigint = c0 - 2000, 'el costo devuelto deja de contar';
  r := null;
  begin perform public.admin_order_refund(current_setting('t.o1')::uuid, 1, 'otra', true); exception when others then r := to_jsonb(sqlerrm); end;
  assert r #>> '{}' = 'NOT_PAID', 'no se reembolsa más de lo cobrado';
  raise notice 'OK O4 — reembolso parcial y total; stock devuelto una sola vez; Finanzas sin ese costo';
end $$;

-- ---------- O5: venta pendiente → cobrar o cancelar ----------
do $$
declare r jsonb; r2 jsonb; e text;
begin
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'in_person', 'customer_name', 'Cata', 'paid', false,
        'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 1, 'unit_price_cents', 3000))));
  assert (select status from public.orders where id = (r ->> 'order_id')::uuid) = 'pending', 'pendiente';
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 4, 'apartada';
  perform public.admin_order_mark_paid((r ->> 'order_id')::uuid, 'Efectivo');
  assert (select status from public.orders where id = (r ->> 'order_id')::uuid) = 'paid', 'cobrada';
  perform public.admin_order_set_status((r ->> 'order_id')::uuid, 'delivered');   -- en persona: entrega directa

  r2 := public.admin_create_manual_order(jsonb_build_object('channel', 'tiktok', 'customer_name', 'Dani', 'paid', false,
        'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 2, 'unit_price_cents', 3000))));
  perform public.admin_order_cancel((r2 ->> 'order_id')::uuid, 'No respondió');
  assert (select status from public.orders where id = (r2 ->> 'order_id')::uuid) = 'cancelled', 'cancelado';
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 4, 'stock vuelve';
  begin perform public.admin_order_cancel((r ->> 'order_id')::uuid, 'x'); exception when others then e := sqlerrm; end;
  assert e = 'USE_REFUND', 'un pedido cobrado se cancela con reembolso';
  e := null;
  begin perform public.admin_order_pack((r ->> 'order_id')::uuid, gen_random_uuid()); exception when others then e := sqlerrm; end;
  assert e = 'INVALID_TRANSITION', 'no se empaca lo ya entregado';
  raise notice 'OK O5 — venta pendiente: cobrar o cancelar (vuelve el stock); entrega en persona';
end $$;

reset role;
do $$
begin
  assert not has_function_privilege('anon', 'public.admin_create_manual_order(jsonb)', 'execute'), 'anon no';
  assert not has_function_privilege('authenticated', 'public._order_restock(uuid, public.inventory_movement_type)', 'execute'), 'interna';
  raise notice 'OK O6 — permisos: nada público; funciones internas cerradas';
end $$;
rollback;
