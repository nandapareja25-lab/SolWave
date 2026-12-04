-- F2.8: inversión inicial (histórica) vs adicional, gastos operativos sin doble conteo,
-- reserva de garantías y recuperación de la inversión. Todo dentro de una transacción que se deshace.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'admin-fin@test.local'),
                                         ('00000000-0000-0000-0000-0000000000e2', 'staff-fin@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000e1', 'admin'),
                                                    ('00000000-0000-0000-0000-0000000000e2', 'staff');
insert into public.suppliers (id, name, display_name) values ('00000000-0000-0000-0000-00000000e001', 'Joyas Prueba S.A.S.', 'Joyas P');
update public.business_settings set initial_investment_closed_at = null where id = 1;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
select set_config('t.before', public.admin_finance_overview()::text, true);

-- Compra 1 (materiales, USD) antes de cerrar la inversión inicial.
do $$
declare p uuid;
begin
  insert into public.materials (name, category, purchase_unit, unit, yield_per_unit) values
    ('F cajas', 'packaging', 'unidad', 'unidad', 1), ('F telar', 'tools', 'unidad', 'unidad', 1);
  insert into public.purchases (supplier_id, reference, purchased_at, currency, status)
  values ('00000000-0000-0000-0000-00000000e001', 'F-001', '2026-11-28', 'USD', 'draft') returning id into p;
  insert into public.purchase_lines (purchase_id, kind, material_id, description, quantity, unit_amount, position) values
    (p, 'material', (select id from public.materials where name = 'F cajas'), 'cajas', 10, 2, 0),
    (p, 'material', (select id from public.materials where name = 'F telar'), 'telar', 1, 8, 1);
  insert into public.purchase_charges (purchase_id, kind, currency, amount) values (p, 'tax', 'USD', 2.80);
  perform public.admin_confirm_purchase(p);
  perform set_config('t.p1', p::text, true);
end $$;

-- ---------- F1: la inversión inicial queda congelada; lo posterior es adicional ----------
do $$
declare b jsonb := current_setting('t.before')::jsonb; o jsonb; p uuid; pk numeric; tl numeric;
begin
  assert (select investment_phase from public.purchases where id = current_setting('t.p1')::uuid) = 'initial', 'compra 1 inicial';
  reset role;
  update public.business_settings set initial_investment_closed_at = now() - interval '1 second' where id = 1;
  set local role authenticated;
  insert into public.purchases (supplier_id, reference, purchased_at, currency, status)
  values ('00000000-0000-0000-0000-00000000e001', 'F-002', '2026-12-10', 'USD', 'draft') returning id into p;
  insert into public.purchase_lines (purchase_id, kind, material_id, description, quantity, unit_amount)
  values (p, 'material', (select id from public.materials where name = 'F cajas'), 'cajas', 5, 2);
  perform public.admin_confirm_purchase(p);
  assert (select investment_phase from public.purchases where id = p) = 'additional', 'compra posterior = adicional';
  o := public.admin_finance_overview();
  assert (o->>'initial_cents')::bigint - (b->>'initial_cents')::bigint = 3080, 'inicial +30.80: ' || o;
  assert (o->>'additional_cents')::bigint - (b->>'additional_cents')::bigint = 1000, 'adicional +10.00';
  assert (o->>'accumulated_cents')::bigint = (o->>'initial_cents')::bigint + (o->>'additional_cents')::bigint, 'acumulada = suma';
  -- desglose por categoría del material, con el impuesto repartido en cada renglón
  select amount_usd into pk from public.v_investment_breakdown where phase = 'initial' and grp = 'packaging';
  select amount_usd into tl from public.v_investment_breakdown where phase = 'initial' and grp = 'tools';
  assert pk >= 22.00 and tl >= 8.80, 'desglose empaques/herramientas: ' || pk || ' / ' || tl;
  raise notice 'OK F1 — inversión inicial histórica, adicional aparte y desglose por categoría';
end $$;

-- ---------- F2: gastos en pesos con su tasa; nunca se borran, se anulan y se puede deshacer ----------
do $$
declare e uuid; c uuid; n int;
begin
  select id into c from public.expense_categories where code = 'domain_hosting';
  insert into public.expenses (incurred_on, category_id, description, original_currency, original_amount, fx_cop_per_usd,
                               supplier, reference, payment_method)
  values ('2026-12-05', c, 'Dominio un año', 'COP', 68000, 3400, 'Registrador', 'INV-77', 'credit_card') returning id into e;
  assert (select amount_usd_cents from public.expenses where id = e) = 2000, 'COP 68.000 / 3.400 = US$20,00';
  insert into public.exchange_rates (cop_per_usd) values (4100);
  assert (select amount_usd_cents from public.expenses where id = e) = 2000, 'cambiar el dólar no toca el histórico';
  begin
    delete from public.expenses where id = e;
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'EXPENSE_NO_DELETE', 'borrar bloqueado: ' || sqlerrm;
  end;
  update public.expenses set voided_at = now(), void_reason = 'duplicado' where id = e;
  begin
    update public.expenses set description = 'otro' where id = e;
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'EXPENSE_VOIDED', 'anulado no se edita: ' || sqlerrm;
  end;
  update public.expenses set voided_at = null, void_reason = null where id = e;   -- deshacer
  assert (select voided_at from public.expenses where id = e) is null, 'deshacer anulación';
  -- anti doble conteo: misma factura que una compra = coincidencia exacta; mismo monto cerca = aviso
  select count(*) into n from public.admin_expense_duplicates('2026-11-29', null, 'f-001') where source = 'purchase' and same_reference;
  assert n = 1, 'referencia de compra detectada';
  select count(*) into n from public.admin_expense_duplicates('2026-11-30', 30.80, null) where source = 'purchase';
  assert n = 1, 'mismo monto en ±7 días detectado';
  select count(*) into n from public.admin_expense_duplicates('2026-12-06', 20.00, null, e);
  assert n = 0, 'no se compara consigo mismo';
  raise notice 'OK F2 — gastos con tasa propia, sin borrado, anular/deshacer y detección de duplicados';
end $$;

-- ---------- F3: publicidad = suma de sus gastos; una campaña solo acepta gastos de publicidad ----------
do $$
declare camp uuid; ads uuid; oth uuid;
begin
  select id into ads from public.expense_categories where code = 'ads';
  select id into oth from public.expense_categories where code = 'other';
  insert into public.ad_campaigns (name, platform, starts_on) values ('F lanzamiento', 'meta', '2026-12-01') returning id into camp;
  insert into public.expenses (incurred_on, category_id, description, original_amount, campaign_id) values
    ('2026-12-02', ads, 'Meta semana 1', 15, camp), ('2026-12-09', ads, 'Meta semana 2', 12.5, camp);
  assert (select spend_cents from public.v_campaign_spend where campaign_id = camp) = 2750, 'campaña = 27,50';
  begin
    insert into public.expenses (incurred_on, category_id, description, original_amount, campaign_id) values ('2026-12-02', oth, 'x', 1, camp);
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'EXPENSE_CAMPAIGN_NOT_ADS', sqlerrm;
  end;
  raise notice 'OK F3 — gasto de campaña sale de sus gastos registrados (una sola fuente)';
end $$;

-- ---------- F4: ventas, ganancias, recuperación y reserva (sin restar dos veces la inversión) ----------
reset role;
do $$
declare o uuid; w uuid;
begin
  insert into public.orders (channel, status, payment_status, subtotal_cents, discount_cents, total_cents, refunded_cents, warranty_reserve_cents, payment_provider)
  values ('in_person', 'delivered', 'partially_refunded', 10000, 1000, 9000, 1000, 400, 'manual') returning id into o;
  insert into public.order_items (order_id, product_name, sku, quantity, unit_price_cents, discount_cents, line_total_cents)
  values (o, 'Pulsera F', 'F1', 2, 5000, 1000, 9000) returning id into w;
  insert into public.order_item_costs (order_item_id, unit_cost_cents) values (w, 1500);
  insert into public.payments (order_id, provider, amount_cents, fee_cents, status) values (o, 'manual', 9000, 300, 'paid');
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
do $$
declare b jsonb := current_setting('t.before')::jsonb; o jsonb := public.admin_finance_overview(); w uuid;
  d_exp bigint;
begin
  d_exp := (o->>'expenses_cents')::bigint - (b->>'expenses_cents')::bigint;          -- 20,00 + 27,50
  assert d_exp = 4750, 'gastos +47,50: ' || d_exp;
  assert (o->>'sales_cents')::bigint - (b->>'sales_cents')::bigint = 8000, 'ventas = 90 − 10 devuelto';
  assert (o->>'gross_cents')::bigint - (b->>'gross_cents')::bigint = 5000, 'bruta = 80 − 30 de costo';
  assert (o->>'net_cents')::bigint - (b->>'net_cents')::bigint = 5000 - 300 - 4750, 'neta = bruta − comisión − gastos';
  -- recuperado NO resta el costo de las joyas (ya está en la inversión)
  assert (o->>'recovered_cents')::bigint - (b->>'recovered_cents')::bigint = 8000 - 300 - 4750, 'recuperado';
  assert (o->>'reserve_cents')::bigint - (b->>'reserve_cents')::bigint = 400, 'reservado 4,00';
  select id into w from public.expense_categories where code = 'warranty';
  insert into public.expenses (incurred_on, category_id, description, original_amount) values ('2026-12-12', w, 'Reemplazo cierre', 1.5);
  o := public.admin_finance_overview();
  assert (o->>'reserve_used_cents')::bigint - (b->>'reserve_used_cents')::bigint = 150, 'usado 1,50';
  assert (o->>'reserve_available_cents')::bigint - (b->>'reserve_available_cents')::bigint = 250, 'disponible 2,50';
  raise notice 'OK F4 — ventas, bruta, neta, recuperado y reserva de garantías calculados sin doble conteo';
end $$;

-- ---------- F5: el personal no ve gastos ni el resumen ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', true);
do $$
begin
  assert (select count(*) from public.expenses) = 0, 'staff no ve gastos';
  begin
    perform public.admin_finance_overview();
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'FORBIDDEN', sqlerrm;
  end;
  raise notice 'OK F5 — gastos y resumen financiero solo para administración';
end $$;
rollback;
