-- Fase 2: compras con tasa real, reparto de gastos, historial inmutable, recetas, márgenes y mercado.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin-costos@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'staff-costos@test.local');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin'), ('00000000-0000-0000-0000-0000000000c2', 'staff');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);

-- Dos piezas para probar.
do $$
declare a uuid; b uuid;
begin
  a := public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
        'translation', jsonb_build_object('name', 'Aretes prueba costos', 'slug', 'aretes-prueba-costos'),
        'variants', jsonb_build_array(jsonb_build_object('sku', 'T-COST-A', 'title', 'Única', 'price_cents', 0))));
  b := public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'pulseras',
        'translation', jsonb_build_object('name', 'Pulsera prueba costos', 'slug', 'pulsera-prueba-costos'),
        'variants', jsonb_build_array(jsonb_build_object('sku', 'T-COST-B', 'title', 'Única', 'price_cents', 0))));
  perform set_config('t.va', (select id::text from public.product_variants where sku = 'T-COST-A'), true);
  perform set_config('t.vb', (select id::text from public.product_variants where sku = 'T-COST-B'), true);
end $$;

-- ---------- P1: confirmar exige la tasa real; reparto por valor ----------
do $$
declare p uuid; e text; r record;
begin
  -- Compra en pesos: 2 aretes de 40.000 y 1 de 20.000 (otra línea), gastos 4.000 COP + 2 USD.
  p := public.admin_save_purchase(jsonb_build_object('reference', 'T-001', 'purchased_at', '2026-12-01', 'currency', 'COP',
        'allocation_method', 'value',
        'lines', jsonb_build_array(
          jsonb_build_object('kind', 'product', 'variant_id', current_setting('t.va'), 'description', 'Aretes A', 'quantity', 2, 'unit_amount', 40000),
          jsonb_build_object('kind', 'product', 'variant_id', current_setting('t.vb'), 'description', 'Pulsera B', 'quantity', 1, 'unit_amount', 20000)),
        'charges', jsonb_build_array(
          jsonb_build_object('kind', 'shipping', 'currency', 'COP', 'amount', 4000),
          jsonb_build_object('kind', 'transfer_fee', 'currency', 'USD', 'amount', 2))));
  begin perform public.admin_confirm_purchase(p); exception when others then e := sqlerrm; end;
  assert e = 'FX_REQUIRED', 'sin tasa no se confirma: ' || coalesce(e, 'null');

  perform public.admin_save_purchase(jsonb_build_object('id', p, 'reference', 'T-001', 'purchased_at', '2026-12-01', 'currency', 'COP',
        'fx_cop_per_usd', 4000, 'fx_note', 'Tasa de la remesa', 'allocation_method', 'value'));
  assert public.admin_confirm_purchase(p) = 2;
  -- Totales: líneas 100.000 COP = $25; gastos 4.000 COP ($1) + $2 = $3. Aretes: $20 + 3*0.8 = $22.40 / 2 = $11.20 c/u.
  select (select total_unit_cost_cents from public.variant_costs where variant_id = current_setting('t.va')::uuid and is_current) as a,
         (select total_unit_cost_cents from public.variant_costs where variant_id = current_setting('t.vb')::uuid and is_current) as b,
         (select source from public.variant_costs where variant_id = current_setting('t.va')::uuid and is_current) as src
    into r;
  assert r.a = 1120 and r.b = 560 and r.src = 'purchase', r::text;  -- pulsera: $5 + $0.60 = $5.60
  perform set_config('t.p1', p::text, true);
  raise notice 'OK P1 — la compra exige la tasa real y reparte los gastos por valor (11,20 y 5,60 USD)';
end $$;

-- ---------- P2: compra confirmada congelada; historial de costos inmutable ----------
do $$
declare e text; n int;
begin
  begin update public.purchases set notes = 'cambio' where id = current_setting('t.p1')::uuid; exception when others then e := sqlerrm; end;
  assert e = 'PURCHASE_CONFIRMED', 'cabecera: ' || coalesce(e, 'null'); e := null;
  begin update public.purchase_lines set unit_amount = 1 where purchase_id = current_setting('t.p1')::uuid; exception when others then e := sqlerrm; end;
  assert e = 'PURCHASE_CONFIRMED', 'líneas: ' || coalesce(e, 'null'); e := null;
  begin perform public.admin_delete_purchase(current_setting('t.p1')::uuid); exception when others then e := sqlerrm; end;
  assert e = 'PURCHASE_CONFIRMED', 'borrar: ' || coalesce(e, 'null'); e := null;
  begin update public.variant_costs set original_amount = 1 where variant_id = current_setting('t.va')::uuid; exception when others then e := sqlstate; end;
  assert e = '42501', 'editar costo: ' || coalesce(e, 'null'); e := null;
  begin delete from public.variant_costs where variant_id = current_setting('t.va')::uuid; exception when others then e := sqlstate; end;
  assert e = '42501', 'borrar costo: ' || coalesce(e, 'null');
  -- Corrección: agrega un costo nuevo y conserva el anterior.
  perform public.admin_adjust_cost('variant', current_setting('t.va')::uuid, 12.5, 'Faltó el empaque del proveedor');
  select count(*) into n from public.variant_costs where variant_id = current_setting('t.va')::uuid;
  assert n = 2 and (select total_unit_cost_cents from public.variant_costs where variant_id = current_setting('t.va')::uuid and is_current) = 1250;
  e := null;
  begin perform public.admin_adjust_cost('variant', current_setting('t.va')::uuid, 12.5, ''); exception when others then e := sqlerrm; end;
  assert e = 'REASON_REQUIRED';
  raise notice 'OK P2 — compra confirmada congelada; los costos no se editan ni se borran; la corrección agrega un costo con motivo';
end $$;

-- ---------- P3: reparto por unidades y compra en dólares ----------
do $$
declare p uuid; c int;
begin
  insert into public.materials (name, unit) values ('Balín 4 mm prueba', 'unidad'), ('Neopreno prueba', 'cm');
  p := public.admin_save_purchase(jsonb_build_object('reference', 'T-002', 'purchased_at', '2026-12-02', 'currency', 'USD', 'allocation_method', 'units',
        'lines', jsonb_build_array(
          jsonb_build_object('kind', 'material', 'material_id', (select id from public.materials where name = 'Balín 4 mm prueba'), 'description', 'Balines', 'quantity', 100, 'unit_amount', 0.10),
          jsonb_build_object('kind', 'material', 'material_id', (select id from public.materials where name = 'Neopreno prueba'), 'description', 'Neopreno', 'quantity', 100, 'unit_amount', 0.02)),
        'charges', jsonb_build_array(jsonb_build_object('kind', 'shipping', 'currency', 'USD', 'amount', 2))));
  perform public.admin_confirm_purchase(p);
  -- $2 entre 200 unidades = $0.01 por unidad → balín 0.11, neopreno 0.03
  assert (select unit_cost_usd from public.material_costs mc join public.materials m on m.id = mc.material_id where m.name = 'Balín 4 mm prueba' and mc.is_current) = 0.11;
  assert (select unit_cost_usd from public.material_costs mc join public.materials m on m.id = mc.material_id where m.name = 'Neopreno prueba' and mc.is_current) = 0.03;
  raise notice 'OK P3 — compra en dólares de materiales con reparto por unidades';
end $$;

-- ---------- P4: receta de pulsera (materiales + desperdicio + trabajo + ajuste) ----------
do $$
declare r jsonb; e text;
begin
  -- Sin tarifa de trabajo definida, con minutos → error claro.
  begin
    perform public.admin_save_recipe(current_setting('t.vb')::uuid, jsonb_build_object('labor_minutes', 30, 'waste_pct', 10,
      'items', jsonb_build_array(jsonb_build_object('material_id', (select id from public.materials where name = 'Balín 4 mm prueba'), 'quantity', 20))));
  exception when others then e := sqlerrm; end;
  assert e = 'LABOR_RATE_MISSING', coalesce(e, 'null');
  update public.business_settings set labor_rate_cents_per_hour = 1200 where id = 1;
  r := public.admin_save_recipe(current_setting('t.vb')::uuid, jsonb_build_object('labor_minutes', 30, 'waste_pct', 10,
      'adjustment_cents', 50, 'adjustment_note', 'Bolsita de regalo',
      'items', jsonb_build_array(
        jsonb_build_object('material_id', (select id from public.materials where name = 'Balín 4 mm prueba'), 'quantity', 20),
        jsonb_build_object('material_id', (select id from public.materials where name = 'Neopreno prueba'), 'quantity', 20))));
  -- materiales 20*0.11 + 20*0.03 = 2.80; desperdicio 10% = 0.28; trabajo 30 min a $12/h = 6.00; ajuste 0.50 → 9.58
  assert (r ->> 'total_usd')::numeric = 9.58, r::text;
  assert (select total_unit_cost_cents from public.variant_costs where variant_id = current_setting('t.vb')::uuid and is_current) = 958;
  assert (select source from public.variant_costs where variant_id = current_setting('t.vb')::uuid and is_current) = 'fabrication';
  e := null;
  begin
    insert into public.materials (name) values ('Herraje sin costo prueba');
    perform public.admin_save_recipe(current_setting('t.vb')::uuid, jsonb_build_object('items',
      jsonb_build_array(jsonb_build_object('material_id', (select id from public.materials where name = 'Herraje sin costo prueba'), 'quantity', 1))));
  exception when others then e := sqlerrm; end;
  assert e like 'MATERIAL_WITHOUT_COST%', coalesce(e, 'null');
  raise notice 'OK P4 — receta: materiales + 10%% desperdicio + 30 min de trabajo + ajuste = 9,58 USD; avisa materiales sin costo';
end $$;

-- ---------- P5: márgenes ordenados, mercado sin igualar oro sólido, precio solo si se pide ----------
do $$
declare e text; v_rec uuid;
begin
  begin update public.business_settings set minimum_margin_pct = 50, competitive_margin_pct = 40 where id = 1; exception when others then e := sqlstate; end;
  assert e = '23514', 'márgenes desordenados: ' || coalesce(e, 'null'); e := null;
  update public.business_settings set minimum_margin_pct = 30, competitive_margin_pct = 45, target_margin_pct = 55, premium_margin_pct = 65 where id = 1;

  begin
    insert into public.market_references (category_id, competitor_name, url, observed_price_cents, material_class, is_comparable)
    values ((select category_id from public.category_translations where slug = 'aretes' and locale = 'es'), 'Tienda X', 'https://ejemplo.com/a', 30000, 'solid_gold', true);
  exception when others then e := sqlstate; end;
  assert e = '23514', 'oro sólido comparable: ' || coalesce(e, 'null'); e := null;
  begin
    insert into public.market_references (category_id, competitor_name, url, observed_price_cents, material_class)
    values ((select category_id from public.category_translations where slug = 'aretes' and locale = 'es'), 'Tienda X', null, 3000, 'gold_filled');
  exception when others then e := sqlstate; end;
  assert e = '23514', 'sin enlace: ' || coalesce(e, 'null');
  insert into public.market_references (category_id, competitor_name, url, observed_price_cents, material_class, is_comparable)
  values ((select category_id from public.category_translations where slug = 'aretes' and locale = 'es'), 'Tienda X', 'https://ejemplo.com/b', 3500, 'oro_laminado', true);

  v_rec := public.admin_record_price(current_setting('t.va')::uuid, jsonb_build_object('total_cost_cents', 1250, 'minimum_price_cents', 2199,
            'competitive_price_cents', 2599, 'recommended_price_cents', 2999, 'premium_price_cents', 3699, 'inputs', '{}'::jsonb));
  assert (select price_cents from public.product_variants where id = current_setting('t.va')::uuid) = 0, 'no cambia el precio sin pedirlo';
  perform public.admin_record_price(current_setting('t.va')::uuid, jsonb_build_object('total_cost_cents', 1250, 'minimum_price_cents', 2199,
            'recommended_price_cents', 2999, 'premium_price_cents', 3699), 2999);
  assert (select price_cents from public.product_variants where id = current_setting('t.va')::uuid) = 2999;
  assert (select count(*) from public.price_recommendations where variant_id = current_setting('t.va')::uuid and applied_price_cents = 2999) = 1;
  raise notice 'OK P5 — márgenes en orden; oro sólido nunca comparable; referencias con enlace; el precio cambia solo al aplicarlo';
end $$;

-- ---------- P6: el personal (staff) no ve costos ni compras ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
do $$
declare e text;
begin
  assert (select count(*) from public.purchases) = 0 and (select count(*) from public.variant_costs) = 0
     and (select count(*) from public.materials) = 0 and (select count(*) from public.market_references) = 0, 'staff ve costos';
  begin perform public.admin_save_purchase(jsonb_build_object('reference', 'X', 'purchased_at', '2026-12-01')); exception when others then e := sqlstate; end;
  assert e = '42501';
  raise notice 'OK P6 — el personal no ve costos, compras, materiales ni mercado';
end $$;

rollback;
