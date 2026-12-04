-- F2.6: SKU por proveedor + código interno, conjuntos por componentes, ajustes de compra, empaques y publicidad.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'admin-kits@test.local'),
                                         ('00000000-0000-0000-0000-0000000000d2', 'staff-kits@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin'),
                                                    ('00000000-0000-0000-0000-0000000000d2', 'staff');
insert into public.suppliers (id, name) values ('00000000-0000-0000-0000-00000000e001', 'Proveedor A'),
                                              ('00000000-0000-0000-0000-00000000e002', 'Proveedor B');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);

do $$
declare c uuid; d uuid; k uuid;
begin
  c := public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'cadenas',
        'translation', jsonb_build_object('name', 'Cadena kit', 'slug', 'cadena-kit'),
        'variants', jsonb_build_array(jsonb_build_object('sku', '9401', 'title', 'Única', 'price_cents', 0))));
  d := public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'dijes',
        'translation', jsonb_build_object('name', 'Dije kit', 'slug', 'dije-kit'),
        'variants', jsonb_build_array(jsonb_build_object('sku', '9428', 'title', 'Única', 'price_cents', 0))));
  k := public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'sets',
        'translation', jsonb_build_object('name', 'Conjunto kit', 'slug', 'conjunto-kit'),
        'variants', jsonb_build_array(jsonb_build_object('sku', '9401-9428', 'title', 'Única', 'price_cents', 0))));
  perform set_config('t.c', (select id::text from public.product_variants where sku = '9401'), true);
  perform set_config('t.d', (select id::text from public.product_variants where sku = '9428'), true);
  perform set_config('t.k', (select id::text from public.product_variants where sku = '9401-9428'), true);
end $$;

-- ---------- S1: código interno automático, único e inmutable; SKU único por proveedor ----------
do $$
declare e text; v text;
begin
  select internal_code into v from public.product_variants where id = current_setting('t.c')::uuid;
  assert v ~ '^P[0-9]{5,}$', 'código interno: ' || coalesce(v, 'null');
  begin update public.product_variants set internal_code = 'P99999' where id = current_setting('t.c')::uuid;
  exception when others then e := sqlerrm; end;
  assert e = 'INTERNAL_CODE_FROZEN', 'código interno inmutable: ' || coalesce(e, 'null');
  update public.product_variants set supplier_id = '00000000-0000-0000-0000-00000000e001' where id = current_setting('t.c')::uuid;
  -- Otro proveedor puede tener su propia referencia 9401 (mismo número, otro producto).
  update public.product_variants set supplier_id = '00000000-0000-0000-0000-00000000e002', sku = '9401'
   where id = current_setting('t.d')::uuid;
  e := null;
  begin update public.product_variants set supplier_id = '00000000-0000-0000-0000-00000000e001' where id = current_setting('t.d')::uuid;
  exception when unique_violation then e := 'dup'; end;
  assert e = 'dup', 'el mismo proveedor no repite SKU';
  update public.product_variants set sku = '9428' where id = current_setting('t.d')::uuid;
  raise notice 'OK S1 — código interno P00000 único e inmutable; SKU único por proveedor';
end $$;

-- ---------- S2: armar un conjunto descuenta componentes y pasa el costo completo; desarmar devuelve ----------
do $$
declare e text; r record; cost uuid;
begin
  perform public.adjust_inventory(current_setting('t.c')::uuid, 'restock', 2, 'Compra');
  perform public.adjust_inventory(current_setting('t.d')::uuid, 'restock', 1, 'Compra');
  insert into public.kit_components (kit_variant_id, component_variant_id, position) values
    (current_setting('t.k')::uuid, current_setting('t.c')::uuid, 0), (current_setting('t.k')::uuid, current_setting('t.d')::uuid, 1);
  -- Sin costo en un componente no se arma (nunca cuenta como 0).
  begin perform public.admin_assemble_kit(current_setting('t.k')::uuid, 1); exception when others then e := sqlerrm; end;
  assert e like 'KIT_COMPONENT_NO_COST%', 'componente sin costo: ' || coalesce(e, 'null');
  insert into public.variant_costs (variant_id, original_currency, original_amount, fx_cop_per_usd, source)
  values (current_setting('t.c')::uuid, 'COP', 40000, 3400, 'manual'), (current_setting('t.d')::uuid, 'COP', 12500, 3400, 'manual');
  cost := public.admin_assemble_kit(current_setting('t.k')::uuid, 1);
  select (select on_hand from public.inventory_levels where variant_id = current_setting('t.c')::uuid) c,
         (select on_hand from public.inventory_levels where variant_id = current_setting('t.d')::uuid) d,
         (select on_hand from public.inventory_levels where variant_id = current_setting('t.k')::uuid) k,
         (select total_unit_cost_cents from public.variant_costs where id = cost) kc,
         (select source from public.variant_costs where id = cost) src into r;
  -- 40.000/3.400 = $11.76 + 12.500/3.400 = $3.68 → $15.44. La cadena sobrante queda disponible.
  assert r.c = 1 and r.d = 0 and r.k = 1 and r.kc = 1544 and r.src = 'assembly', r::text;
  e := null;
  begin perform public.admin_assemble_kit(current_setting('t.k')::uuid, 1); exception when others then e := sqlerrm; end;
  assert e like 'KIT_COMPONENT_SHORT%', 'sin dije no se arma otro: ' || coalesce(e, 'null');
  perform public.admin_disassemble_kit(current_setting('t.k')::uuid, 1);
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.d')::uuid) = 1;
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.k')::uuid) = 0;
  -- Un conjunto no puede ser componente de otro.
  e := null;
  begin insert into public.kit_components (kit_variant_id, component_variant_id) values (current_setting('t.c')::uuid, current_setting('t.k')::uuid);
  exception when others then e := sqlerrm; end;
  assert e = 'KIT_NESTED', 'sin conjuntos anidados: ' || coalesce(e, 'null');
  raise notice 'OK S2 — conjunto: descuenta piezas, costo = suma, sobrantes disponibles, desarmar devuelve';
end $$;

-- ---------- S3: ajustes de compra cuadran el total y se congelan al confirmar ----------
do $$
declare p uuid; e text; t record;
begin
  p := public.admin_save_purchase(jsonb_build_object('reference', 'T-ADJ', 'purchased_at', '2026-12-01', 'currency', 'COP',
        'fx_cop_per_usd', 3400, 'lines', jsonb_build_array(
          jsonb_build_object('kind', 'product', 'variant_id', current_setting('t.c'), 'description', 'Cadena', 'quantity', 3, 'unit_amount', 39999.996667))));
  insert into public.purchase_adjustments (purchase_id, kind, description, currency, amount)
  values (p, 'rounding', 'Redondeo de la factura', 'COP', -0.07), (p, 'unused_material', 'Estuches que no se usan', 'COP', 15000);
  perform public.admin_confirm_purchase(p);
  select * into t from public.v_purchase_totals where purchase_id = p;
  assert t.total_cop = 134999.92, 'total COP ' || t.total_cop;
  e := null;
  begin insert into public.purchase_adjustments (purchase_id, kind, description, currency, amount) values (p, 'other', 'Tarde', 'COP', 1);
  exception when others then e := sqlerrm; end;
  assert e = 'PURCHASE_CONFIRMED', 'ajuste congelado: ' || coalesce(e, 'null');
  raise notice 'OK S3 — ajustes (redondeo, material no usado) suman al total y se congelan con la compra';
end $$;

-- ---------- S4: empaques con costo pendiente (NULL), publicidad sin definir, reserva y descuento ----------
do $$
declare b record;
begin
  assert (select count(*) from public.packaging_items where unit_cost_usd is null) >= 7, 'insumos con costo pendiente';
  select ads_pct, warranty_reserve_pct, launch_discount_max_pct into b from public.business_settings where id = 1;
  assert b.ads_pct is null and b.warranty_reserve_pct = 5 and b.launch_discount_max_pct = 10, b::text;
  insert into public.ad_campaigns (name, platform, starts_on, spend_usd) values ('Prueba', 'meta', '2026-12-01', 25.50);
  raise notice 'OK S4 — empaques pendientes no valen 0; publicidad sin definir; reserva 5 %% y descuento 10 %%';
end $$;

-- ---------- S5: el equipo (staff) no ve costos de empaque, ajustes ni publicidad ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
begin
  assert (select count(*) from public.packaging_items) = 0;
  assert (select count(*) from public.ad_campaigns) = 0;
  assert (select count(*) from public.purchase_adjustments) = 0;
  assert (select count(*) from public.kit_components) = 0;
  raise notice 'OK S5 — empaques, publicidad, ajustes y conjuntos: solo administración';
end $$;
rollback;
