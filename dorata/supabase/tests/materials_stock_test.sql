-- F2.7: compras en dólares con impuestos/descuentos repartidos al centavo, rendimientos pendientes,
-- existencias de materiales y consumo por fabricación o pedido.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'admin-mat@test.local'),
                                         ('00000000-0000-0000-0000-0000000000f2', 'staff-mat@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000f1', 'admin'),
                                                    ('00000000-0000-0000-0000-0000000000f2', 'staff');
insert into public.suppliers (id, name) values ('00000000-0000-0000-0000-00000000f001', 'Tienda prueba');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);

do $$
declare p uuid; i int := 0; r record;
begin
  insert into public.materials (name, category, purchase_unit, unit, yield_per_unit) values
    ('T cajas', 'packaging', 'unidad', 'unidad', 1), ('T bolsas', 'packaging', 'unidad', 'unidad', 1),
    ('T hilo azul', 'bracelet_raw', 'rollo', 'cm', null), ('T hilo negro', 'bracelet_raw', 'rollo', 'cm', null),
    ('T hilo rosado', 'bracelet_raw', 'rollo', 'cm', null), ('T vinilo', 'packaging', 'rollo', 'unidad', null),
    ('T contenedores', 'tools', 'unidad', 'unidad', 1);
  insert into public.purchases (supplier_id, reference, purchased_at, currency, status)
  values ('00000000-0000-0000-0000-00000000f001', 'T-112-1', '2026-11-28', 'USD', 'draft') returning id into p;
  perform set_config('t.p', p::text, true);
  for r in select * from (values ('T cajas', 24, 24.99), ('T bolsas', 50, 23.75), ('T hilo azul', 1, 6.29), ('T hilo negro', 1, 4.99),
                                 ('T hilo rosado', 1, 5.03), ('T vinilo', 1, 7.69), ('T contenedores', 24, 13.56)) x(n, q, total) loop
    insert into public.purchase_lines (purchase_id, kind, material_id, description, quantity, unit_amount, position)
    values (p, 'material', (select id from public.materials where name = r.n), r.n, r.q, r.total / r.q, i);
    i := i + 1;
  end loop;
  insert into public.purchase_charges (purchase_id, kind, currency, amount) values (p, 'tax', 'USD', 5.70), (p, 'discount', 'USD', 0.31);
end $$;

-- ---------- M1: impuesto y descuento repartidos en proporción; la suma cuadra al centavo ----------
do $$
declare s numeric; t numeric; caja numeric;
begin
  perform public.admin_confirm_purchase(current_setting('t.p')::uuid);
  select sum(line_total_usd) into s from public.purchase_lines where purchase_id = current_setting('t.p')::uuid;
  assert s = 91.69, 'suma de renglones = total pagado: ' || s;
  select total_usd into t from public.v_purchase_totals where purchase_id = current_setting('t.p')::uuid;
  assert round(t, 2) = 91.69, 'total de la compra con descuento restado: ' || t;
  select line_total_usd into caja from public.purchase_lines l join public.materials m on m.id = l.material_id
   where l.purchase_id = current_setting('t.p')::uuid and m.name = 'T cajas';
  -- 24.99 × 91.69 / 86.30 = 26.5506…
  assert caja in (26.55, 26.56), 'cajas con su parte de impuesto: ' || caja;
  raise notice 'OK M1 — impuesto y descuento repartidos; la suma de renglones da 91.69 exacto';
end $$;

-- ---------- M2: existencias por compra; rendimiento pendiente = sin costo por cm y sin consumo ----------
do $$
declare e text; st numeric; c numeric;
begin
  select on_hand into st from public.v_material_stock v join public.materials m on m.id = v.material_id where m.name = 'T cajas';
  assert st = 24, 'entran 24 cajas: ' || st;
  select usage_unit_cost_usd into c from public.v_material_costs where name = 'T hilo azul';
  assert c is null, 'hilo sin largo: sin costo por cm';
  begin perform public.admin_consume_material((select id from public.materials where name = 'T hilo azul'), 20, 'Prueba');
  exception when others then e := sqlerrm; end;
  assert e like 'MATERIAL_YIELD_PENDING%', 'no se consume sin rendimiento: ' || coalesce(e, 'null');
  update public.materials set yield_per_unit = 5000 where name = 'T hilo azul';
  select usage_unit_cost_usd, purchase_unit_cost_usd into c, st from public.v_material_costs where name = 'T hilo azul';
  assert c = round(st / 5000, 6), 'costo por cm = rollo ÷ largo';
  raise notice 'OK M2 — existencias por compra; rendimiento pendiente bloquea el costo por cm y el consumo';
end $$;

-- ---------- M3: consumo, fabricación y preparación de pedidos descuentan existencias ----------
do $$
declare e text; v uuid; c numeric; st numeric; t uuid; it uuid;
begin
  v := (public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'pulseras',
        'translation', jsonb_build_object('name', 'Pulsera hilo prueba', 'slug', 'pulsera-hilo-prueba'),
        'variants', jsonb_build_array(jsonb_build_object('sku', 'T-PUL', 'title', 'Única', 'price_cents', 0)))));
  select id into v from public.product_variants where sku = 'T-PUL';
  -- Herramientas fuera de recetas.
  begin perform public.admin_save_recipe(v, jsonb_build_object('items', jsonb_build_array(
          jsonb_build_object('material_id', (select id from public.materials where name = 'T contenedores'), 'quantity', 1))));
  exception when others then e := sqlerrm; end;
  assert e like 'MATERIAL_IS_TOOL%', 'una herramienta no entra en la receta: ' || coalesce(e, 'null');
  perform public.admin_save_recipe(v, jsonb_build_object('items', jsonb_build_array(
          jsonb_build_object('material_id', (select id from public.materials where name = 'T hilo azul'), 'quantity', 40))));
  c := public.admin_fabricate(v, 2);
  select on_hand into st from public.v_material_stock vs join public.materials m on m.id = vs.material_id where m.name = 'T hilo azul';
  assert st = 1 - round(80 / 5000.0, 4), 'se descuentan 80 cm: ' || st;
  assert (select on_hand from public.inventory_levels where variant_id = v) = 2, 'entran 2 pulseras al inventario';
  -- Empaque ligado a material
  insert into public.packaging_items (kind, name, material_id) values ('box', 'T caja ligada', (select id from public.materials where name = 'T cajas')) returning id into it;
  insert into public.packaging_types (name) values ('T premium') returning id into t;
  insert into public.packaging_type_items (packaging_type_id, item_id, quantity) values (t, it, 1);
  assert (select source from public.v_packaging_item_costs where item_id = it) = 'material', 'costo del empaque viene del material';
  c := public.admin_prepare_orders(t, 3);
  select on_hand into st from public.v_material_stock vs join public.materials m on m.id = vs.material_id where m.name = 'T cajas';
  assert st = 21, 'preparar 3 pedidos descuenta 3 cajas: ' || st;
  e := null;
  begin perform public.admin_prepare_orders(t, 30); exception when others then e := sqlerrm; end;
  assert e like 'MATERIAL_SHORT%', 'no alcanza: ' || coalesce(e, 'null');
  e := null;
  begin update public.material_movements set quantity = 1 where material_id = (select id from public.materials where name = 'T cajas');
  exception when others then e := sqlerrm; end;
  assert e is not null, 'los movimientos no se editan';
  raise notice 'OK M3 — fabricar y preparar pedidos descuentan materiales; herramientas fuera de recetas';
end $$;

-- ---------- M4: el personal no ve los movimientos ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', true);
do $$
begin
  assert (select count(*) from public.material_movements) = 0, 'staff no ve movimientos';
  raise notice 'OK M4 — movimientos de materiales solo para administración';
end $$;
rollback;
