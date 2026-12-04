-- v1.0 Entrega A: cobro en la web. Precios desde la base, descuento repartido, stock reservado y consumido,
-- pedido idempotente, abandono libera el stock, permisos solo del servidor. Todo se deshace al final.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'admin-co@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000c1', 'admin');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $$
begin
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Topos prueba', 'slug', 'topos-prueba'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'CO-A', 'title', 'Única', 'price_cents', 2500))));
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'cadenas',
    'translation', jsonb_build_object('name', 'Cadena prueba', 'slug', 'cadena-prueba'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'CO-B', 'title', 'Única', 'price_cents', 4000))));
end $$;
reset role;

update public.products set status = 'active'
 where id in (select product_id from public.product_variants where sku in ('CO-A', 'CO-B'));
update public.inventory_levels set on_hand = 3 where variant_id in (select id from public.product_variants where sku in ('CO-A', 'CO-B'));
insert into public.variant_costs (variant_id, original_currency, original_amount, is_current)
select id, 'USD', 8, true from public.product_variants where sku = 'CO-A';
update public.shipping_methods set is_active = false;
insert into public.shipping_methods (id, code, type, price_cents, free_over_cents, eta_min_days, eta_max_days, is_active)
values ('00000000-0000-0000-0000-00000000c5a1', 'co_std', 'standard', 599, 10000, 3, 6, true);
insert into public.discounts (code, type, percent_off, scope, is_active) values ('PRUEBA10', 'percentage', 10, 'all', true);
update public.business_settings set warranty_reserve_pct = 5 where id = 1;
select set_config('t.a', (select id::text from public.product_variants where sku = 'CO-A'), true);
select set_config('t.b', (select id::text from public.product_variants where sku = 'CO-B'), true);

-- ---------- W1: solo el servidor puede usar estas funciones ----------
do $$
begin
  assert not has_function_privilege('anon', 'public.checkout_start(jsonb)', 'execute'), 'anon no abre cobros';
  assert not has_function_privilege('authenticated', 'public.checkout_complete(jsonb)', 'execute'), 'nadie con sesión crea pedidos';
  assert has_function_privilege('service_role', 'public.checkout_complete(jsonb)', 'execute'), 'el servidor sí';
  raise notice 'OK W1 — cobro y pedido solo desde el servidor';
end $$;

-- ---------- W2: tienda cerrada y piezas inválidas se rechazan ----------
do $$
declare e text;
begin
  begin perform public.checkout_start(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 1))));
  exception when others then e := sqlerrm; end;
  assert e = 'STORE_NOT_SELLING', 'tienda en Próximamente no vende: ' || coalesce(e, 'null');
  e := null;
  begin perform public.checkout_start(jsonb_build_object('preview', true, 'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 4))));
  exception when others then e := sqlerrm; end;
  assert e = 'INSUFFICIENT_STOCK', 'no se vende más de lo que hay: ' || coalesce(e, 'null');
  e := null;
  begin perform public.checkout_start(jsonb_build_object('preview', true, 'discount_code', 'NOEXISTE', 'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 1))));
  exception when others then e := sqlerrm; end;
  assert e = 'DISCOUNT_INVALID', 'código inexistente: ' || coalesce(e, 'null');
  assert (select reserved from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 0, 'un intento fallido no deja reservas';
  raise notice 'OK W2 — tienda cerrada, sin stock o código inválido: no se abre el cobro ni se reserva nada';
end $$;

-- ---------- W3: abrir cobro calcula todo en la base y reserva ----------
do $$
declare r jsonb; s jsonb;
begin
  r := public.checkout_start(jsonb_build_object('preview', true, 'discount_code', 'prueba10', 'email', 'Clienta@Test.com',
        'items', jsonb_build_array(
          jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 2, 'unit_price_cents', 1),
          jsonb_build_object('variant_id', current_setting('t.b'), 'quantity', 1))));
  assert (r ->> 'subtotal_cents')::int = 9000, 'precio de la base, no del navegador: ' || r;
  assert (r ->> 'discount_cents')::int = 900, '10 %';
  select x into s from jsonb_array_elements(r -> 'shipping') x limit 1;
  assert (s ->> 'price_cents')::int = 599, 'envío normal (8100 < 10000)';
  assert (select reserved from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 2, 'reserva 2';
  perform public.checkout_attach_session((r ->> 'checkout_id')::uuid, 'cs_test_1');
  perform set_config('t.co', r ->> 'checkout_id', true);
  raise notice 'OK W3 — subtotal, descuento y envío calculados en la base; stock reservado';
end $$;

-- ---------- W4: pago confirmado → pedido completo, una sola vez ----------
do $$
declare r jsonb; r2 jsonb; o public.orders; n int; sd int;
begin
  r := public.checkout_complete(jsonb_build_object('session_id', 'cs_test_1', 'payment_intent', 'pi_test_1',
        'email', 'clienta@test.com', 'name', 'Clienta Prueba', 'amount_total', 8100 + 599 + 50, 'amount_tax', 50,
        'amount_shipping', 599, 'shipping_method_id', '00000000-0000-0000-0000-00000000c5a1', 'method_label', 'Tarjeta', 'fee_cents', 284));
  select * into o from public.orders where id = (r ->> 'order_id')::uuid;
  assert o.status = 'paid' and o.payment_status = 'paid' and o.channel = 'web', 'pagado web';
  assert o.total_cents = 8749 and o.tax_cents = 50 and not o.needs_attention, 'totales cuadran: ' || o.total_cents;
  select count(*), sum(discount_cents) into n, sd from public.order_items where order_id = o.id;
  assert n = 2 and sd = 900, 'descuento repartido exacto: ' || sd;
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 1, 'stock descontado';
  assert (select reserved from public.inventory_levels where variant_id = current_setting('t.a')::uuid) = 0, 'reserva consumida';
  assert (select unit_cost_cents from public.order_item_costs c join public.order_items i on i.id = c.order_item_id
           where i.order_id = o.id and i.sku = 'CO-A') = 800, 'costo congelado';
  assert o.warranty_reserve_cents = 405, 'reserva de garantía 5 % de 8100: ' || o.warranty_reserve_cents;
  assert (select times_used from public.discounts where code = 'PRUEBA10') = 1, 'uso del código';
  assert (select fee_cents from public.payments where order_id = o.id) = 284, 'comisión real';
  assert (select warranty_months from public.order_items where order_id = o.id and sku = 'CO-A') > 0, 'garantía congelada en la línea';
  r2 := public.checkout_complete(jsonb_build_object('session_id', 'cs_test_1', 'amount_total', 8749));
  assert not (r2 ->> 'created')::boolean and r2 ->> 'order_id' = o.id::text, 'el mismo pago no crea 2 pedidos';
  assert (select count(*) from public.orders where stripe_checkout_session_id = 'cs_test_1') = 1, 'un solo pedido';
  assert public.checkout_receipt('cs_test_1') ->> 'email' = 'c•••@test.com', 'recibo con correo oculto';
  raise notice 'OK W4 — pedido, líneas, costo, garantía, comisión y descuento registrados; idempotente';
end $$;

-- ---------- W5: abandonar libera el stock; un pago que no cuadra se marca para revisar ----------
do $$
declare r jsonb; c jsonb;
begin
  r := public.checkout_start(jsonb_build_object('preview', true, 'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.b'), 'quantity', 2))));
  assert (select reserved from public.inventory_levels where variant_id = current_setting('t.b')::uuid) = 2, 'reservado';
  assert public.checkout_abandon((r ->> 'checkout_id')::uuid), 'abandono';
  assert (select reserved from public.inventory_levels where variant_id = current_setting('t.b')::uuid) = 0, 'liberado';
  assert not public.checkout_abandon((r ->> 'checkout_id')::uuid), 'abandonar dos veces no hace nada';

  r := public.checkout_start(jsonb_build_object('preview', true, 'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.b'), 'quantity', 1))));
  perform public.checkout_attach_session((r ->> 'checkout_id')::uuid, 'cs_test_2');
  c := public.checkout_complete(jsonb_build_object('session_id', 'cs_test_2', 'email', 'otra@test.com', 'amount_total', 1,
        'amount_shipping', 599, 'shipping_method_id', '00000000-0000-0000-0000-00000000c5a1'));
  assert (c ->> 'needs_attention')::boolean, 'monto distinto = revisar';
  assert (select attention_reason from public.orders where id = (c ->> 'order_id')::uuid) like '%Stripe cobró 1%', 'explica por qué';
  raise notice 'OK W5 — abandono libera stock; pagos que no cuadran quedan marcados para revisar';
end $$;

-- ---------- W6: idempotencia de eventos de Stripe ----------
do $$
begin
  assert public.stripe_event_claim('evt_1', 'checkout.session.completed'), 'primera vez';
  perform public.stripe_event_done('evt_1', 'processed');
  assert not public.stripe_event_claim('evt_1', 'checkout.session.completed'), 'repetido: no se procesa';
  assert public.stripe_event_claim('evt_2', 'x'), 'otro';
  perform public.stripe_event_done('evt_2', 'failed', 'boom');
  assert public.stripe_event_claim('evt_2', 'x'), 'uno fallido se reintenta';
  raise notice 'OK W6 — cada evento de Stripe se procesa una sola vez';
end $$;

rollback;
