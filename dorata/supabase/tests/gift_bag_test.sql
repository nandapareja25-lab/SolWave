-- Bolsa de regalo: opcional, máx. 1 por joya, precio y existencias desde la base, sale del inventario de
-- empaques al venderse, suma al total y al costo de lo vendido. Todo se deshace al final.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'admin-gb@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
do $$ begin
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Topos bolsa', 'slug', 'topos-bolsa'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'GB-A', 'title', 'Única', 'price_cents', 2500))));
end $$;
reset role;
update public.products set status = 'active' where id in (select product_id from public.product_variants where sku = 'GB-A');
update public.inventory_levels set on_hand = 5 where variant_id in (select id from public.product_variants where sku = 'GB-A');
update public.shipping_methods set is_active = false;
insert into public.shipping_methods (id, code, type, price_cents, is_active, eta_min_days, eta_max_days)
values ('00000000-0000-0000-0000-00000000d5a1', 'gb_std', 'standard', 599, true, 3, 6);
insert into public.materials (id, name, unit, category, purchase_unit, yield_per_unit)
values ('00000000-0000-0000-0000-00000000d0b1', 'Bolsa prueba', 'unidad', 'packaging', 'unidad', 1);
insert into public.material_costs (material_id, unit_cost_usd, source) values ('00000000-0000-0000-0000-00000000d0b1', 0.5046, 'adjustment');
insert into public.material_movements (material_id, kind, quantity, unit_cost_usd, cost_usd)
values ('00000000-0000-0000-0000-00000000d0b1', 'initial_count', 2, 0.5046, 1.0092);
update public.store_addons set material_id = '00000000-0000-0000-0000-00000000d0b1', is_active = true where code = 'gift_bag';
select set_config('t.a', (select id::text from public.product_variants where sku = 'GB-A'), true);

do $$
declare r jsonb;
begin
  assert (select price_cents from public.store_addons where code = 'gift_bag') = 299, 'precio $2.99';
  assert has_function_privilege('anon', 'public.public_store_addons()', 'execute'), 'la tienda puede ver la opción';
  assert not has_function_privilege('anon', 'public.admin_update_addon(uuid, jsonb)', 'execute'), 'solo el panel la edita';
  r := public.public_store_addons();
  assert (r -> 0 ->> 'available')::int = 2 and r::text not like '%cost%', 'muestra existencias, nunca costos: ' || r;
  raise notice 'OK G1 — bolsa visible con precio y existencias, sin costos; solo el panel la edita';
end $$;

do $$
declare e text; r jsonb;
begin
  r := public.checkout_start(jsonb_build_object('preview', true, 'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 2))));
  assert (r ->> 'addons_cents')::int = 0, 'sin elegirla no se agrega';
  perform public.checkout_abandon((r ->> 'checkout_id')::uuid);
  begin perform public.checkout_start(jsonb_build_object('preview', true, 'addons', jsonb_build_array(jsonb_build_object('code', 'gift_bag', 'quantity', 2)),
          'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 1))));
  exception when others then e := sqlerrm; end;
  assert e = 'ADDON_TOO_MANY', 'no más bolsas que joyas: ' || coalesce(e, 'null');
  e := null;
  begin perform public.checkout_start(jsonb_build_object('preview', true, 'addons', jsonb_build_array(jsonb_build_object('code', 'gift_bag', 'quantity', 3)),
          'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 3))));
  exception when others then e := sqlerrm; end;
  assert e = 'ADDON_SHORT', 'no se venden bolsas que no hay: ' || coalesce(e, 'null');
  raise notice 'OK G2 — nunca preseleccionada, máx. 1 por joya y limitada por existencias';
end $$;

do $$
declare r jsonb; o jsonb; ord public.orders;
begin
  r := public.checkout_start(jsonb_build_object('preview', true, 'addons', jsonb_build_array(jsonb_build_object('code', 'gift_bag', 'quantity', 2, 'unit_price_cents', 1)),
        'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.a'), 'quantity', 2))));
  assert (r ->> 'addons_cents')::int = 598, 'precio de la base: ' || r;
  assert (public.public_store_addons() -> 0 ->> 'available')::int = 0, 'apartadas mientras se paga';
  perform public.checkout_attach_session((r ->> 'checkout_id')::uuid, 'cs_test_gb');
  o := public.checkout_complete(jsonb_build_object('session_id', 'cs_test_gb', 'payment_intent', 'pi_gb', 'email', 'gb@test.com',
        'amount_total', 5000 + 598 + 599, 'amount_tax', 0, 'amount_shipping', 599, 'shipping_method_id', '00000000-0000-0000-0000-00000000d5a1', 'fee_cents', 210));
  select * into ord from public.orders where id = (o ->> 'order_id')::uuid;
  assert ord.addons_cents = 598 and ord.total_cents = 6197 and not ord.needs_attention, 'total con bolsas y sin alertas: ' || row_to_json(ord);
  assert (select quantity from public.order_addons where order_id = ord.id) = 2, 'renglón de bolsas';
  assert (select round(cost_usd, 4) from public.order_addons where order_id = ord.id) = 1.0092, 'costo real del material';
  assert (select sum(quantity) from public.material_movements where material_id = '00000000-0000-0000-0000-00000000d0b1') = 0, 'salieron del inventario';
  assert (public.order_email_data(ord.id) -> 'addons' -> 0 ->> 'quantity')::int = 2, 'el correo las muestra';
  raise notice 'OK G3 — pago: bolsas en el pedido, en el total, en el correo y descontadas del inventario a su costo';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","aal":"aal2","role":"authenticated"}', true);
do $$
declare f jsonb;
begin
  f := public.admin_finance_overview();
  assert (f ->> 'cogs_cents')::int >= 101, 'las bolsas entran al costo de lo vendido: ' || f;
  perform public.admin_update_addon((select id from public.store_addons where code = 'gift_bag'), jsonb_build_object('price_cents', 349, 'is_active', false));
  assert (select price_cents from public.store_addons where code = 'gift_bag') = 349, 'precio editable';
  assert jsonb_array_length(public.public_store_addons()) = 0, 'apagada no se ofrece';
  raise notice 'OK G4 — finanzas incluyen su costo; el panel cambia precio y disponibilidad';
end $$;
rollback;
