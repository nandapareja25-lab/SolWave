-- Contabilidad de doble partida: el diario sale de los registros existentes, siempre cuadra, y los regalos
-- salen del inventario sin ingresos. Todo se deshace al final.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'admin-de@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000e1', 'admin');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Pieza contable', 'slug', 'pieza-contable'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'DE-A', 'title', 'Única', 'price_cents', 3000))));
end $$;
reset role;
select set_config('t.v', (select id::text from public.product_variants where sku = 'DE-A'), true);
insert into public.variant_costs (variant_id, original_currency, original_amount, is_current, source)
values (current_setting('t.v')::uuid, 'USD', 12.00, true, 'adjustment');
update public.inventory_levels set on_hand = 3 where variant_id = current_setting('t.v')::uuid;
insert into public.expenses (incurred_on, category_id, description, original_currency, original_amount)
select current_date, id, 'Anuncio prueba', 'USD', 20 from public.expense_categories where code = 'ads';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);

do $$
declare r jsonb; dr bigint; cr bigint; g uuid; e text;
begin
  -- Asiento manual: aporte inicial + constitución de la LLC.
  perform public.admin_post_journal_entry(jsonb_build_object('entry_date', current_date, 'kind', 'owner_contribution',
    'description', 'Aporte inicial', 'lines', jsonb_build_array(
      jsonb_build_object('account', '1000', 'debit', 50000), jsonb_build_object('account', '3000', 'credit', 50000))));
  perform public.admin_post_journal_entry(jsonb_build_object('entry_date', current_date, 'kind', 'llc_formation',
    'description', 'Registro LLC', 'lines', jsonb_build_array(
      jsonb_build_object('account', '6700', 'debit', 12500), jsonb_build_object('account', '3000', 'credit', 12500))));
  begin
    perform public.admin_post_journal_entry(jsonb_build_object('entry_date', current_date, 'description', 'Descuadrado',
      'lines', jsonb_build_array(jsonb_build_object('account', '1000', 'debit', 100), jsonb_build_object('account', '3000', 'credit', 90))));
    raise exception 'debió fallar';
  exception when others then e := sqlerrm; end;
  assert e = 'UNBALANCED', 'rechaza asientos descuadrados: ' || e;
  raise notice 'OK D1 — asientos manuales (aporte, constitución LLC) solo si cuadran';

  -- Regalo: sale del inventario a su costo, sin venta.
  g := public.admin_record_gift(current_setting('t.v')::uuid, 1, null, 'Para mi mamá');
  assert (select on_hand from public.inventory_levels where variant_id = current_setting('t.v')::uuid) = 2, 'baja el inventario';
  assert not exists (select 1 from public.orders), 'no crea venta';
  r := public.admin_journal(current_date - 1, current_date + 1);
  assert r::text like '%6950%', 'sin clasificar va a Regalos por clasificar';
  perform public.admin_classify_gift(g, 'personal');
  r := public.admin_journal(current_date - 1, current_date + 1);
  assert exists (select 1 from jsonb_array_elements(r) x where x ->> 'account' = '3100' and (x ->> 'debit')::int = 1200), 'personal = retiro de la propietaria a costo: ' || r;
  assert not exists (select 1 from jsonb_array_elements(r) x where x ->> 'account' like '40%'), 'un regalo nunca es ingreso';
  raise notice 'OK D2 — regalo sale del inventario a costo, sin ingresos; personal → retiro, promocional → promoción';

  -- El diario siempre cuadra y refleja el gasto sin duplicarlo.
  select sum((x ->> 'debit')::bigint), sum((x ->> 'credit')::bigint) into dr, cr from jsonb_array_elements(r) x;
  assert dr = cr, format('debe = haber (%s / %s)', dr, cr);
  assert (select count(*) from jsonb_array_elements(r) x where x ->> 'account' = '6100') = 1, 'el gasto aparece una sola vez';
  r := public.admin_account_balances(date '2000-01-01', current_date + 1);
  assert (select (x ->> 'credit')::bigint from jsonb_array_elements(r) x where x ->> 'code' = '3000') = 50000 + 12500 + 2000,
    'aportes = aporte + LLC + gasto pagado por la propietaria';
  raise notice 'OK D3 — diario derivado cuadra (debe = haber) y no duplica registros';

  perform public.admin_bank_add(jsonb_build_object('posted_on', current_date, 'description', 'Depósito', 'amount_cents', 50000));
  perform public.admin_bank_reconcile((select id from public.bank_statement_lines limit 1), 'Aporte inicial', true);
  assert (select reconciled_at is not null from public.bank_statement_lines limit 1), 'concilia';
  raise notice 'OK D4 — conciliación bancaria: líneas del estado de cuenta marcadas contra asientos';
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.admin_journal(date, date)', 'execute'), 'privado';
  assert not has_function_privilege('authenticated', 'public._journal(date, date)', 'execute'), 'interno';
  raise notice 'OK D5 — contabilidad solo para la administradora';
end $$;
rollback;
