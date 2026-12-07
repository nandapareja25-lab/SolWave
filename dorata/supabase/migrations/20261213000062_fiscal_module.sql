-- 62 · Módulo fiscal y correcciones contables
-- · Fecha de cobro del impuesto a la clienta = fecha de registro en Stripe (NJ 29-dic-2026). Antes de esa fecha
--   MAXLO asume el impuesto y lo acumula igual: una venta previa NO se trata como exenta.
-- · Ventas manuales: modo de entrega + impuesto calculado en el servidor (quién lo paga) + códigos de descuento.
-- · Reembolsos: separan el impuesto cobrado (2100) del ingreso devuelto (4095); el asumido se revierte por la parte real.
-- · Rentabilidad: el impuesto asumido cuenta como gasto; las comisiones reales de Stripe Tax se importan sin duplicar.
-- · Declaraciones (ST-50) e historial de pagos; reserva para impuestos sobre ingresos SIN porcentaje por defecto.
-- Nada se borra: las tablas solo ganan columnas.

-- ---------- 1. Fecha de cobro por jurisdicción ----------
alter table public.tax_jurisdictions add column if not exists collect_from date;
update public.tax_jurisdictions set collect_from = date '2026-12-29' where state = 'NJ' and collect_from is null;
comment on column public.tax_jurisdictions.collect_from is
  'Desde esta fecha (hora de Nueva York) el impuesto se cobra a la clienta. Debe coincidir con el registro en Stripe Tax. Antes, MAXLO lo asume y lo declara igual.';

-- ---------- 2. Quién pagó el impuesto en cada pedido ----------
alter table public.orders add column if not exists tax_payer text check (tax_payer in ('customer', 'maxlo'));

-- ---------- 3. Ajustes fiscales del negocio (vacíos hasta que la dueña los apruebe) ----------
alter table public.business_settings
  add column if not exists income_tax_reserve_pct numeric(5,2) check (income_tax_reserve_pct is null or income_tax_reserve_pct between 0 and 60),
  add column if not exists federal_income_tax_pct numeric(5,2) check (federal_income_tax_pct is null or federal_income_tax_pct between 0 and 40),
  add column if not exists state_income_tax_pct numeric(5,2) check (state_income_tax_pct is null or state_income_tax_pct between 0 and 15);

-- ---------- 4. Cotización de impuesto (una sola regla para la tienda, las ventas manuales y los reportes) ----------
create or replace function public._tax_quote(p_mode text, p_state text, p_base bigint, p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare j public.tax_jurisdictions; v_state text;
begin
  v_state := case when coalesce(p_mode, 'ship') in ('pickup', 'local') then 'NJ' else upper(nullif(trim(coalesce(p_state, '')), '')) end;
  select * into j from public.tax_jurisdictions where state = v_state and is_active;
  if not found then
    return jsonb_build_object('state', v_state, 'taxable', false, 'rate', 0, 'due_cents', 0, 'collectible', false, 'collect_from', null);
  end if;
  return jsonb_build_object('state', j.state, 'name', j.name, 'taxable', true, 'rate', j.rate,
    'due_cents', round(greatest(p_base, 0) * j.rate)::bigint,
    'collectible', j.collect_from is not null and p_date >= j.collect_from,
    'collect_from', j.collect_from);
end $$;
revoke all on function public._tax_quote(text, text, bigint, date) from public, anon, authenticated;

-- ---------- 5. Venta manual completa ----------
-- Calcula lo mismo que se va a guardar: sirve para la vista previa del formulario.
create or replace function public._manual_order_quote(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_sub integer; v_disc integer; v_ship integer; v_mode text; v_q jsonb; v_payer text; v_tax integer; v_due integer;
  v_lines jsonb; v_code jsonb; v_date date := (now() at time zone 'America/New_York')::date;
begin
  v_mode := coalesce(nullif(p ->> 'delivery_mode', ''), 'pickup');
  if v_mode not in ('ship', 'pickup', 'local') then raise exception 'INVALID_DELIVERY' using errcode = 'P0001'; end if;
  select coalesce(sum((x ->> 'quantity')::integer * (x ->> 'unit_price_cents')::integer), 0),
         coalesce(jsonb_agg(jsonb_build_object('variant_id', x ->> 'variant_id', 'product_id', v.product_id,
           'quantity', (x ->> 'quantity')::integer, 'unit_price_cents', (x ->> 'unit_price_cents')::integer)), '[]'::jsonb)
    into v_sub, v_lines
    from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) x
    left join public.product_variants v on v.id = (x ->> 'variant_id')::uuid;
  v_ship := case when v_mode = 'pickup' then 0 else greatest(coalesce((p ->> 'shipping_cents')::integer, 0), 0) end;
  if nullif(trim(p ->> 'discount_code'), '') is not null then
    v_code := public._discount_quote(p ->> 'discount_code', v_lines, nullif(lower(trim(p ->> 'email')), ''), v_sub);
    v_disc := (v_code ->> 'amount_cents')::integer;
    if (v_code ->> 'free_shipping')::boolean then v_ship := 0; end if;
  else
    v_disc := greatest(coalesce((p ->> 'discount_cents')::integer, 0), 0);
  end if;
  if v_disc > v_sub then raise exception 'DISCOUNT_TOO_HIGH' using errcode = 'P0001'; end if;
  if v_mode = 'ship' and nullif(trim(p -> 'address' ->> 'state'), '') is null then raise exception 'ADDRESS_REQUIRED' using errcode = 'P0001'; end if;

  v_q := public._tax_quote(v_mode, p -> 'address' ->> 'state', (v_sub - v_disc + v_ship)::bigint, v_date);
  v_due := (v_q ->> 'due_cents')::integer;
  -- Antes de la fecha de cobro la clienta no puede pagar el impuesto: lo asume MAXLO.
  v_payer := case when not (v_q ->> 'taxable')::boolean then null
                  when (v_q ->> 'collectible')::boolean and coalesce(p ->> 'tax_payer', 'customer') = 'customer' then 'customer'
                  else 'maxlo' end;
  v_tax := case when v_payer = 'customer' then v_due else 0 end;
  return jsonb_build_object('subtotal_cents', v_sub, 'discount_cents', v_disc, 'shipping_cents', v_ship, 'delivery_mode', v_mode,
    'discount', v_code, 'tax', v_q, 'tax_payer', v_payer, 'tax_cents', v_tax, 'tax_absorbed_cents', v_due - v_tax,
    'total_cents', v_sub - v_disc + v_ship + v_tax, 'sale_date', v_date);
end $$;
revoke all on function public._manual_order_quote(jsonb) from public, anon, authenticated;

create or replace function public.admin_manual_order_quote(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return public._manual_order_quote(p);
end $$;
revoke all on function public.admin_manual_order_quote(jsonb) from public, anon;
grant execute on function public.admin_manual_order_quote(jsonb) to authenticated;

create or replace function public.admin_create_manual_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_channel public.sales_channel; v_paid boolean := coalesce((p ->> 'paid')::boolean, true);
  v_order uuid; v_number bigint; v_customer uuid; v_email text; v_pct numeric; v_at timestamptz := now(); l jsonb;
  v_n integer; v_i integer := 0; v_left integer; v_line integer; v_ld integer; v_stock text; q jsonb;
  v_sub integer; v_disc integer; v_ship integer; v_tax integer; v_total integer; v_mode text; v_addr jsonb;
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
  if nullif(trim(p ->> 'customer_name'), '') is null then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;
  v_email := nullif(lower(trim(p ->> 'email')), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL' using errcode = 'P0001'; end if;

  q := public._manual_order_quote(p);
  v_sub := (q ->> 'subtotal_cents')::integer; v_disc := (q ->> 'discount_cents')::integer; v_ship := (q ->> 'shipping_cents')::integer;
  v_tax := (q ->> 'tax_cents')::integer; v_total := (q ->> 'total_cents')::integer; v_mode := q ->> 'delivery_mode';
  -- Recogida: no se guarda la dirección de la clienta (no hace falta); entrega local o envío: sí.
  v_addr := case when v_mode = 'pickup' then null else nullif(p -> 'address', '{}'::jsonb) end;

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
    customer_note, created_by, delivery_mode, tax_payer, discount_id, discount_code)
  values (v_channel, 'pending', 'unpaid', v_customer, v_email, nullif(trim(p ->> 'phone'), ''), trim(p ->> 'customer_name'), v_addr,
    v_sub, v_disc, v_ship, v_tax, v_total, 'manual', nullif(trim(p ->> 'method_label'), ''),
    nullif(trim(p ->> 'note'), ''), (select auth.uid()), v_mode, q ->> 'tax_payer',
    (q -> 'discount' ->> 'discount_id')::uuid, q -> 'discount' ->> 'code')
  returning id, order_number into v_order, v_number;

  v_left := v_disc;
  for l in select x from jsonb_array_elements(p -> 'items') x loop
    v_i := v_i + 1;
    v_line := (l ->> 'quantity')::integer * (l ->> 'unit_price_cents')::integer;
    v_ld := case when v_i = v_n then v_left else least(v_left, round(v_disc::numeric * v_line / v_sub)::integer) end;
    v_left := v_left - v_ld;
    perform public._order_add_line(v_order, (l ->> 'variant_id')::uuid, (l ->> 'quantity')::integer,
                                   (l ->> 'unit_price_cents')::integer, v_ld, v_at);
  end loop;

  -- El inventario se descuenta una sola vez, aquí (también si se aparta sin pagar).
  v_stock := public.consume_stock_for_order(v_order, null);
  if v_stock <> 'ok' then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;

  if q -> 'discount' is not null and q -> 'discount' <> 'null'::jsonb then
    insert into public.discount_redemptions (discount_id, order_id, customer_id, email, amount_cents)
    values ((q -> 'discount' ->> 'discount_id')::uuid, v_order, v_customer, v_email, v_disc);
    update public.discounts set times_used = times_used + 1, updated_at = now() where id = (q -> 'discount' ->> 'discount_id')::uuid;
  end if;

  insert into public.order_events (order_id, type, to_status, message, actor_id)
  values (v_order, 'created', 'pending', format('Venta manual por %s', v_channel), (select auth.uid()));

  -- El pago se registra con la misma función que usa el pedido (un solo camino: pago, reserva de garantía, impuesto).
  if v_paid then
    perform public.admin_order_mark_paid(v_order, p ->> 'method_label', nullif(p ->> 'fee_cents', '')::integer);
  end if;
  return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'quote', q);
end $$;

-- ---------- 6. Reembolsos: separar el impuesto ----------
alter table public.refunds
  add column if not exists tax_cents integer check (tax_cents is null or tax_cents >= 0),
  add column if not exists absorbed_tax_cents integer check (absorbed_tax_cents is null or absorbed_tax_cents >= 0);
alter table public.sales_tax_accruals add column if not exists refunded_collected_cents bigint not null default 0;
comment on column public.refunds.tax_cents is 'Parte del reembolso que es impuesto cobrado a la clienta (baja el pasivo 2100, no el ingreso).';
comment on column public.refunds.absorbed_tax_cents is 'Impuesto asumido por MAXLO que deja de deberse por este reembolso.';

create or replace function public.refunds_tax_split_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.orders; a public.sales_tax_accruals; v_prev_amt bigint; v_prev_tax bigint; v_full boolean;
begin
  select * into o from public.orders where id = new.order_id;
  if not found or coalesce(o.total_cents, 0) <= 0 then new.tax_cents := coalesce(new.tax_cents, 0); new.absorbed_tax_cents := 0; return new; end if;
  select coalesce(sum(amount_cents), 0), coalesce(sum(tax_cents), 0) into v_prev_amt, v_prev_tax from public.refunds where order_id = new.order_id;
  v_full := v_prev_amt + new.amount_cents >= o.total_cents;
  if new.tax_cents is null then
    new.tax_cents := case when v_full then o.tax_cents - v_prev_tax
                          else least(round(o.tax_cents * new.amount_cents::numeric / o.total_cents), o.tax_cents - v_prev_tax) end;
  end if;
  new.tax_cents := greatest(least(new.tax_cents, new.amount_cents, o.tax_cents - v_prev_tax), 0);
  select * into a from public.sales_tax_accruals where order_id = new.order_id;
  if found and a.absorbed_cents - a.reversed_cents > 0 then
    new.absorbed_tax_cents := case when v_full then a.absorbed_cents - a.reversed_cents
      else least(round(a.absorbed_cents * new.amount_cents::numeric / o.total_cents), a.absorbed_cents - a.reversed_cents) end;
  else
    new.absorbed_tax_cents := 0;
  end if;
  return new;
end $$;
revoke all on function public.refunds_tax_split_trg() from public, anon, authenticated;
drop trigger if exists refunds_tax_split on public.refunds;
create trigger refunds_tax_split before insert on public.refunds for each row execute function public.refunds_tax_split_trg();

create or replace function public.refunds_reverse_tax_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a public.sales_tax_accruals; o public.orders; v_entry uuid;
begin
  select * into a from public.sales_tax_accruals where order_id = new.order_id for update;
  if not found then return new; end if;
  -- Impuesto cobrado devuelto: el asiento lo genera la contabilidad derivada (reembolso → 2100); aquí solo el saldo.
  if coalesce(new.tax_cents, 0) > 0 then
    update public.sales_tax_accruals set refunded_collected_cents = refunded_collected_cents + new.tax_cents where id = a.id;
  end if;
  if coalesce(new.absorbed_tax_cents, 0) > 0 then
    select * into o from public.orders where id = new.order_id;
    insert into public.journal_entries (entry_date, kind, description, reference)
    values ((now() at time zone 'America/New_York')::date, 'adjustment',
            format('Reversión de impuesto %s asumido por reembolso, pedido #%s', a.state, o.order_number), '#' || o.order_number)
    returning id into v_entry;
    insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo) values
      (v_entry, '2100', new.absorbed_tax_cents, 0, 'Reembolso'), (v_entry, '6800', 0, new.absorbed_tax_cents, 'Reembolso');
    update public.sales_tax_accruals set reversed_cents = reversed_cents + new.absorbed_tax_cents where id = a.id;
  end if;
  return new;
end $$;

-- ---------- 7. Comisiones reales de Stripe Tax (se importan una sola vez por transacción) ----------
create table if not exists public.stripe_fee_imports (
  txn_id text primary key check (txn_id ~ '^txn_'),
  kind text not null default 'tax_fee',
  amount_cents integer not null check (amount_cents <> 0),
  occurred_on date not null,
  description text,
  journal_entry_id uuid references public.journal_entries (id) on delete restrict,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
alter table public.stripe_fee_imports enable row level security;
drop policy if exists "admin read stripe_fee_imports" on public.stripe_fee_imports;
create policy "admin read stripe_fee_imports" on public.stripe_fee_imports for select to authenticated using ((select public.is_admin()));
revoke all on public.stripe_fee_imports from anon;

-- amount > 0 = cargo de Stripe; < 0 = devolución de comisión. Devuelve false si ya estaba importada.
create or replace function public.admin_import_stripe_fee(p_txn text, p_amount integer, p_date date, p_description text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_entry uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if exists (select 1 from public.stripe_fee_imports where txn_id = p_txn) then return false; end if;
  if p_amount is null or p_amount = 0 or p_txn !~ '^txn_' then raise exception 'INVALID_AMOUNT' using errcode = 'P0001'; end if;
  insert into public.journal_entries (entry_date, kind, description, reference, created_by)
  values (p_date, 'adjustment', coalesce(nullif(trim(p_description), ''), 'Comisión de Stripe Tax'), p_txn, (select auth.uid()))
  returning id into v_entry;
  insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo) values
    (v_entry, '6000', greatest(p_amount, 0), greatest(-p_amount, 0), 'Stripe Tax'),
    (v_entry, '1010', greatest(-p_amount, 0), greatest(p_amount, 0), 'Descontado del saldo de Stripe');
  insert into public.stripe_fee_imports (txn_id, amount_cents, occurred_on, description, journal_entry_id, created_by)
  values (p_txn, p_amount, p_date, p_description, v_entry, (select auth.uid()));
  return true;
end $$;
revoke all on function public.admin_import_stripe_fee(text, integer, date, text) from public, anon;
grant execute on function public.admin_import_stripe_fee(text, integer, date, text) to authenticated;

-- ---------- 8. Contabilidad derivada: el reembolso separa impuesto (2100) e ingreso devuelto (4095) ----------
do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public._journal(date, date)'::regprocedure);
  v_def := replace(v_def,
    $o$lateral (values ('4095', r.amount_cents::bigint), (case when o.payment_provider = 'stripe' then '1010' else '1000' end, -r.amount_cents::bigint)) v(a, amt)$o$,
    $n$lateral (values ('4095', (r.amount_cents - coalesce(r.tax_cents, 0))::bigint), ('2100', coalesce(r.tax_cents, 0)::bigint),
                         (case when o.payment_provider = 'stripe' then '1010' else '1000' end, -r.amount_cents::bigint)) v(a, amt)$n$);
  if position('coalesce(r.tax_cents, 0)' in v_def) = 0 then raise exception '_journal: no se encontró el bloque de reembolsos'; end if;
  execute v_def;
end $$;

-- ---------- 9. Resumen financiero corregido ----------
create or replace function public.admin_finance_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_initial bigint; v_additional bigint; v_sales bigint; v_cogs bigint; v_fees bigint; v_ship bigint;
  v_expenses bigint; v_pack bigint; v_addon_cogs bigint; v_reserved bigint; v_used bigint; v_orders integer; v_mat bigint; v_tools bigint;
  v_tax_abs bigint; v_tax_pending bigint; v_tax_paid bigint; v_stripe_extra bigint; v_net bigint; v_avail bigint; s public.business_settings;
  v_income_reserve bigint;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into s from public.business_settings where id = 1;
  select coalesce(round(sum(t.total_usd) filter (where p.investment_phase = 'initial') * 100), 0),
         coalesce(round(sum(t.total_usd) filter (where p.investment_phase = 'additional') * 100), 0)
    into v_initial, v_additional
    from public.purchases p join public.v_purchase_totals t on t.purchase_id = p.id where p.status = 'confirmed';

  -- Ventas netas: sin impuesto cobrado y sin la parte de ingreso devuelta (el impuesto devuelto no se resta dos veces).
  select count(*), coalesce(sum(o.total_cents - o.tax_cents - (o.refunded_cents - coalesce(r.tax, 0))), 0), coalesce(sum(o.warranty_reserve_cents), 0)
    into v_orders, v_sales, v_reserved
    from public.orders o
    left join lateral (select sum(coalesce(x.tax_cents, 0)) tax from public.refunds x where x.order_id = o.id) r on true
   where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(c.unit_cost_cents * i.quantity), 0) into v_cogs
    from public.order_items i join public.order_item_costs c on c.order_item_id = i.id
    join public.orders o on o.id = i.order_id
   where o.payment_status in ('paid', 'partially_refunded', 'refunded') and o.restocked_at is null;
  select coalesce(round(sum(a.cost_usd) * 100), 0) into v_addon_cogs
    from public.order_addons a join public.orders o on o.id = a.order_id
   where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  v_cogs := v_cogs + v_addon_cogs;
  select coalesce(sum(pay.fee_cents), 0) into v_fees
    from public.payments pay join public.orders o on o.id = pay.order_id where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(amount_cents), 0) into v_stripe_extra from public.stripe_fee_imports;
  v_fees := v_fees + v_stripe_extra;
  select coalesce(sum(s2.label_cost_cents - coalesce(s2.label_refund_cents, 0)), 0) into v_ship from public.shipments s2;
  select coalesce(sum(e.amount_usd_cents), 0), coalesce(sum(e.amount_usd_cents) filter (where c.uses_warranty_reserve), 0)
    into v_expenses, v_used
    from public.expenses e left join public.expense_categories c on c.id = e.category_id where e.voided_at is null;
  select coalesce(round(sum(cost_usd) * 100), 0) into v_pack from public.material_movements where kind = 'order_prep';
  select coalesce(round(sum(st.on_hand * c.purchase_unit_cost_usd) filter (where m.category <> 'tools') * 100), 0),
         coalesce(round(sum(st.on_hand * c.purchase_unit_cost_usd) filter (where m.category = 'tools') * 100), 0)
    into v_mat, v_tools
    from public.materials m join public.v_material_stock st on st.material_id = m.id
    join public.v_material_costs c on c.material_id = m.id where m.is_active and st.on_hand > 0;
  -- Impuesto asumido por MAXLO = gasto real (6800), neto de reembolsos.
  select coalesce(sum(absorbed_cents - reversed_cents), 0) into v_tax_abs from public.sales_tax_accruals;
  select coalesce(sum(collected_cents - refunded_collected_cents + absorbed_cents - reversed_cents) filter (where status <> 'paid'), 0),
         coalesce(sum(collected_cents - refunded_collected_cents + absorbed_cents - reversed_cents) filter (where status = 'paid'), 0)
    into v_tax_pending, v_tax_paid from public.sales_tax_accruals;

  v_net := v_sales - v_cogs - v_fees - v_ship - v_pack - v_expenses - v_tax_abs;
  v_avail := (v_sales - v_fees - v_ship - v_expenses - v_tax_abs) - v_additional - (v_reserved - v_used);
  v_income_reserve := case when s.income_tax_reserve_pct is null then null else round(greatest(v_net, 0) * s.income_tax_reserve_pct / 100) end;

  return jsonb_build_object(
    'initial_cents', v_initial, 'additional_cents', v_additional, 'accumulated_cents', v_initial + v_additional,
    'initial_closed_at', s.initial_investment_closed_at,
    'materials_stock_cents', v_mat, 'tools_cents', v_tools,
    'paid_orders', v_orders, 'sales_cents', v_sales, 'cogs_cents', v_cogs,
    'gross_cents', v_sales - v_cogs,
    'fees_cents', v_fees, 'stripe_tax_fees_cents', v_stripe_extra, 'shipping_cents', v_ship, 'packaging_used_cents', v_pack,
    'expenses_cents', v_expenses, 'sales_tax_absorbed_cents', v_tax_abs,
    'net_cents', v_net,
    'recovered_cents', v_sales - v_fees - v_ship - v_expenses - v_tax_abs,
    'pending_recovery_cents', greatest(v_initial - (v_sales - v_fees - v_ship - v_expenses - v_tax_abs), 0),
    'reserve_cents', v_reserved, 'reserve_used_cents', v_used, 'reserve_available_cents', v_reserved - v_used,
    'available_cents', v_avail,
    'sales_tax_pending_cents', v_tax_pending, 'sales_tax_paid_cents', v_tax_paid,
    'income_tax_reserve_pct', s.income_tax_reserve_pct, 'income_tax_reserve_cents', v_income_reserve,
    'available_after_reserves_cents', v_avail - coalesce(v_income_reserve, 0)
  );
end $$;

-- ---------- 10. Desglose financiero de cada venta ----------
create or replace function public._order_financials(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; a public.sales_tax_accruals; v_ref_tax bigint; v_cogs bigint; v_addon bigint; v_pack bigint; v_label bigint;
  v_fee bigint; v_net_rev bigint; v_abs bigint; v_profit bigint;
begin
  select * into o from public.orders where id = p_order;
  if not found then return null; end if;
  select * into a from public.sales_tax_accruals where order_id = p_order;
  select coalesce(sum(tax_cents), 0) into v_ref_tax from public.refunds where order_id = p_order;
  select coalesce(sum(c.unit_cost_cents * i.quantity), 0) into v_cogs
    from public.order_items i join public.order_item_costs c on c.order_item_id = i.id where i.order_id = p_order and o.restocked_at is null;
  select coalesce(round(sum(cost_usd) * 100), 0) into v_addon from public.order_addons where order_id = p_order;
  select coalesce(round(sum(cost_usd) * 100), 0) into v_pack from public.material_movements where kind = 'order_prep' and reason = 'Pedido #' || o.order_number;
  select coalesce(sum(label_cost_cents - coalesce(label_refund_cents, 0)), 0) into v_label from public.shipments where order_id = p_order;
  select coalesce(sum(fee_cents), 0) into v_fee from public.payments where order_id = p_order;
  v_net_rev := o.total_cents - o.tax_cents - (o.refunded_cents - v_ref_tax);
  v_abs := coalesce(a.absorbed_cents - a.reversed_cents, 0);
  v_profit := v_net_rev - v_cogs - v_addon - v_pack - v_label - v_fee - v_abs;
  return jsonb_build_object(
    'order_id', o.id, 'order_number', o.order_number, 'paid_at', o.paid_at, 'channel', o.channel, 'delivery_mode', o.delivery_mode,
    'payment_provider', o.payment_provider, 'payment_method', o.payment_method_label, 'tax_payer', o.tax_payer,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'addons_cents', o.addons_cents, 'shipping_cents', o.shipping_cents,
    'tax_collected_cents', o.tax_cents, 'total_cents', o.total_cents,
    'refunded_cents', o.refunded_cents, 'refunded_tax_cents', v_ref_tax,
    'net_revenue_cents', v_net_rev,
    'tax_state', a.state, 'taxable_cents', a.taxable_cents, 'tax_due_cents', a.tax_due_cents,
    'tax_absorbed_cents', v_abs, 'tax_status', a.status,
    'cogs_cents', v_cogs + v_addon, 'packaging_cents', v_pack, 'label_cents', v_label, 'payment_fee_cents', v_fee,
    'profit_cents', v_profit,
    'warranty_reserve_cents', coalesce(o.warranty_reserve_cents, 0),
    'profit_after_reserve_cents', v_profit - coalesce(o.warranty_reserve_cents, 0),
    'margin_pct', case when v_net_rev > 0 then round(v_profit * 100.0 / v_net_rev, 1) end);
end $$;
revoke all on function public._order_financials(uuid) from public, anon, authenticated;

create or replace function public.admin_order_financials(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return public._order_financials(p_order);
end $$;
revoke all on function public.admin_order_financials(uuid) from public, anon;
grant execute on function public.admin_order_financials(uuid) to authenticated;

create or replace function public.admin_sales_breakdown(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public._order_financials(o.id) order by o.paid_at)
    from public.orders o
   where o.paid_at is not null and o.payment_status in ('paid', 'partially_refunded', 'refunded')
     and (o.paid_at at time zone 'America/New_York')::date >= p_from and (o.paid_at at time zone 'America/New_York')::date < p_to), '[]'::jsonb);
end $$;
revoke all on function public.admin_sales_breakdown(date, date) from public, anon;
grant execute on function public.admin_sales_breakdown(date, date) to authenticated;

-- ---------- 11. Datos para la declaración trimestral ST-50 ----------
create or replace function public._st50_data(p_state text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_gross bigint; v_taxable bigint; v_due bigint; v_col bigint; v_abs bigint; v_ref_col bigint; v_ref_abs bigint; v_months jsonb;
begin
  -- Ingresos brutos: todas las ventas cobradas del periodo (sin impuesto), de cualquier estado.
  select coalesce(sum(greatest(o.subtotal_cents - o.discount_cents + o.addons_cents + o.shipping_cents, 0)), 0) into v_gross
    from public.orders o
   where o.paid_at is not null and o.payment_status in ('paid', 'partially_refunded', 'refunded')
     and (o.paid_at at time zone 'America/New_York')::date >= p_from and (o.paid_at at time zone 'America/New_York')::date < p_to;
  select coalesce(sum(taxable_cents), 0), coalesce(sum(tax_due_cents), 0), coalesce(sum(collected_cents), 0), coalesce(sum(absorbed_cents), 0)
    into v_taxable, v_due, v_col, v_abs
    from public.sales_tax_accruals where state = p_state and sale_date >= p_from and sale_date < p_to;
  -- Crédito por reembolsos hechos dentro del periodo (de ventas de este u otro periodo).
  select coalesce(sum(r.tax_cents), 0), coalesce(sum(r.absorbed_tax_cents), 0) into v_ref_col, v_ref_abs
    from public.refunds r join public.sales_tax_accruals a on a.order_id = r.order_id
   where a.state = p_state and (r.created_at at time zone 'America/New_York')::date >= p_from and (r.created_at at time zone 'America/New_York')::date < p_to;
  select coalesce(jsonb_agg(jsonb_build_object('month', m, 'taxable_cents', t, 'tax_due_cents', d) order by m), '[]'::jsonb) into v_months
    from (select to_char(sale_date, 'YYYY-MM') m, sum(taxable_cents) t, sum(tax_due_cents) d
            from public.sales_tax_accruals where state = p_state and sale_date >= p_from and sale_date < p_to group by 1) x;
  return jsonb_build_object('state', p_state, 'period_start', p_from, 'period_end', p_to - 1,
    'gross_receipts_cents', v_gross, 'taxable_receipts_cents', v_taxable, 'deductions_cents', greatest(v_gross - v_taxable, 0),
    'tax_due_cents', v_due, 'collected_cents', v_col, 'absorbed_cents', v_abs,
    'refund_credit_cents', v_ref_col + v_ref_abs,
    'net_tax_cents', v_due - v_ref_col - v_ref_abs, 'use_tax_cents', 0, 'months', v_months);
end $$;
revoke all on function public._st50_data(text, date, date) from public, anon, authenticated;

create or replace function public.admin_st50_report(p_year integer, p_quarter integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from date; v_due date;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_quarter not between 1 and 4 or p_year not between 2026 and 2100 then raise exception 'INVALID_PERIOD' using errcode = 'P0001'; end if;
  v_from := make_date(p_year, (p_quarter - 1) * 3 + 1, 1);
  v_due := (v_from + interval '3 months')::date + 19; -- NJ: día 20 del mes siguiente al trimestre
  return public._st50_data('NJ', v_from, (v_from + interval '3 months')::date)
    || jsonb_build_object('form', 'ST-50', 'year', p_year, 'quarter', p_quarter, 'due_on', v_due,
         'filing', (select to_jsonb(f) from public.sales_tax_filings f where f.state = 'NJ' and f.form = 'ST-50' and f.period_start = v_from));
end $$;

-- ---------- 12. Historial de declaraciones y pagos ----------
create table if not exists public.sales_tax_filings (
  id uuid primary key default gen_random_uuid(),
  state text not null references public.tax_jurisdictions (state),
  form text not null default 'ST-50',
  period_start date not null,
  period_end date not null,
  gross_receipts_cents bigint not null default 0,
  taxable_receipts_cents bigint not null default 0,
  tax_due_cents bigint not null default 0,
  filed_on date,
  confirmation text check (confirmation is null or length(confirmation) <= 80),
  paid_on date,
  paid_cents bigint check (paid_cents is null or paid_cents >= 0),
  paid_from text check (paid_from in ('bank', 'owner', 'card')),
  journal_entry_id uuid references public.journal_entries (id) on delete restrict,
  notes text check (notes is null or length(notes) <= 500),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (state, form, period_start),
  check (period_end > period_start)
);
alter table public.sales_tax_filings enable row level security;
drop policy if exists "admin read sales_tax_filings" on public.sales_tax_filings;
create policy "admin read sales_tax_filings" on public.sales_tax_filings for select to authenticated using ((select public.is_admin()));
revoke all on public.sales_tax_filings from anon;

-- La dueña presenta la declaración ella misma en el portal de NJ; aquí solo se anota (nunca se presenta sola).
create or replace function public.admin_sales_tax_record_filing(p_year integer, p_quarter integer, p_filed_on date, p_confirmation text, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date; d jsonb; v_id uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_quarter not between 1 and 4 or p_year not between 2026 and 2100 then raise exception 'INVALID_PERIOD' using errcode = 'P0001'; end if;
  if p_filed_on is null or p_filed_on > (now() at time zone 'America/New_York')::date then raise exception 'INVALID_DATE' using errcode = 'P0001'; end if;
  v_from := make_date(p_year, (p_quarter - 1) * 3 + 1, 1); v_to := (v_from + interval '3 months')::date;
  if exists (select 1 from public.sales_tax_filings where state = 'NJ' and form = 'ST-50' and period_start = v_from) then
    raise exception 'ALREADY_FILED' using errcode = 'P0001';
  end if;
  d := public._st50_data('NJ', v_from, v_to);
  insert into public.sales_tax_filings (state, form, period_start, period_end, gross_receipts_cents, taxable_receipts_cents, tax_due_cents,
                                        filed_on, confirmation, notes, created_by)
  values ('NJ', 'ST-50', v_from, v_to - 1, (d ->> 'gross_receipts_cents')::bigint, (d ->> 'taxable_receipts_cents')::bigint,
          (d ->> 'net_tax_cents')::bigint, p_filed_on, nullif(trim(p_confirmation), ''), nullif(trim(p_notes), ''), (select auth.uid()))
  returning id into v_id;
  update public.sales_tax_accruals set status = 'filed', filed_period = format('%s-Q%s', p_year, p_quarter)
   where state = 'NJ' and sale_date >= v_from and sale_date < v_to and status = 'pending';
  return v_id;
end $$;
revoke all on function public.admin_sales_tax_record_filing(integer, integer, date, text, text) from public, anon;
grant execute on function public.admin_sales_tax_record_filing(integer, integer, date, text, text) to authenticated;

-- Pago al estado: baja el pasivo 2100 por lo declarado; una diferencia (multa, interés, redondeo) va a 6800.
create or replace function public.admin_sales_tax_record_payment(p_filing uuid, p_amount_cents bigint, p_paid_on date, p_paid_from text)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.sales_tax_filings; v_entry uuid; v_fund text; v_diff bigint;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into f from public.sales_tax_filings where id = p_filing for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if f.paid_on is not null then raise exception 'ALREADY_PAID' using errcode = 'P0001'; end if;
  if p_amount_cents is null or p_amount_cents < 0 then raise exception 'INVALID_AMOUNT' using errcode = 'P0001'; end if;
  if p_paid_on is null or p_paid_on > (now() at time zone 'America/New_York')::date then raise exception 'INVALID_DATE' using errcode = 'P0001'; end if;
  v_fund := case p_paid_from when 'bank' then '1000' when 'owner' then '3000' when 'card' then '2200' end;
  if v_fund is null then raise exception 'INVALID_SOURCE' using errcode = 'P0001'; end if;
  v_diff := p_amount_cents - f.tax_due_cents;
  if p_amount_cents > 0 then
    insert into public.journal_entries (entry_date, kind, description, reference, created_by)
    values (p_paid_on, 'adjustment', format('Pago de sales tax %s %s (%s a %s)', f.state, f.form, f.period_start, f.period_end),
            coalesce(f.confirmation, f.form), (select auth.uid()))
    returning id into v_entry;
    insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo)
    select v_entry, x.a, x.dr, x.cr, x.m from (values
      ('2100', f.tax_due_cents, 0::bigint, 'Impuesto declarado'),
      ('6800', greatest(v_diff, 0), greatest(-v_diff, 0), 'Diferencia entre lo declarado y lo pagado'),
      (v_fund, 0::bigint, p_amount_cents, 'Pago al estado')) x(a, dr, cr, m)
     where x.dr <> 0 or x.cr <> 0;
  end if;
  update public.sales_tax_filings set paid_on = p_paid_on, paid_cents = p_amount_cents, paid_from = p_paid_from, journal_entry_id = v_entry where id = f.id;
  update public.sales_tax_accruals set status = 'paid'
   where state = f.state and sale_date >= f.period_start and sale_date <= f.period_end and status in ('pending', 'filed');
end $$;
revoke all on function public.admin_sales_tax_record_payment(uuid, bigint, date, text) from public, anon;
grant execute on function public.admin_sales_tax_record_payment(uuid, bigint, date, text) to authenticated;

revoke all on function public.admin_st50_report(integer, integer) from public, anon;
grant execute on function public.admin_st50_report(integer, integer) to authenticated;

-- El reporte existente también descuenta el impuesto cobrado que se devolvió.
create or replace function public.admin_sales_tax_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'order_number', o.order_number, 'sale_date', a.sale_date, 'state', a.state, 'delivery_mode', o.delivery_mode,
        'taxable_cents', a.taxable_cents, 'rate', a.rate, 'due_cents', a.tax_due_cents, 'collected_cents', a.collected_cents,
        'absorbed_cents', a.absorbed_cents, 'reversed_cents', a.reversed_cents, 'refunded_collected_cents', a.refunded_collected_cents,
        'status', a.status, 'filed_period', a.filed_period,
        'refunded', o.payment_status in ('refunded', 'partially_refunded')) order by a.sale_date, o.order_number)
      from public.sales_tax_accruals a join public.orders o on o.id = a.order_id
     where a.sale_date >= p_from and a.sale_date < p_to), '[]'::jsonb),
    'pending_total_cents', (select coalesce(sum(a.collected_cents - a.refunded_collected_cents + a.absorbed_cents - a.reversed_cents), 0)
      from public.sales_tax_accruals a where a.status <> 'paid'),
    'pending_absorbed_cents', (select coalesce(sum(a.absorbed_cents - a.reversed_cents), 0) from public.sales_tax_accruals a where a.status <> 'paid'),
    'pending_collected_cents', (select coalesce(sum(a.collected_cents - a.refunded_collected_cents), 0) from public.sales_tax_accruals a where a.status <> 'paid'),
    'jurisdictions', (select coalesce(jsonb_agg(jsonb_build_object('state', t.state, 'name', t.name, 'rate', t.rate, 'collect_from', t.collect_from)), '[]'::jsonb)
      from public.tax_jurisdictions t where t.is_active));
end $$;

-- ---------- 13. Estimaciones de impuestos sobre ingresos (NO son obligaciones reales) ----------
create or replace function public.admin_income_tax_estimate(p_year integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.business_settings; v_rev bigint; v_exp bigint; v_net bigint; v_se_base bigint; v_se bigint;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_year not between 2026 and 2100 then raise exception 'INVALID_PERIOD' using errcode = 'P0001'; end if;
  select * into s from public.business_settings where id = 1;
  -- Ganancia contable del año según la doble partida (ingresos − costos y gastos).
  select coalesce(sum(j.credit_cents - j.debit_cents) filter (where ac.type = 'revenue'), 0),
         coalesce(sum(j.debit_cents - j.credit_cents) filter (where ac.type = 'expense'), 0)
    into v_rev, v_exp
    from public._journal(make_date(p_year, 1, 1), make_date(p_year + 1, 1, 1)) j join public.accounts ac on ac.code = j.account_code;
  v_net := v_rev - v_exp;
  -- Self-Employment Tax (cifras legales de EE. UU.): 92.35 % de la ganancia neta × 15.3 %, solo si la base llega a US$400.
  v_se_base := round(greatest(v_net, 0) * 0.9235);
  v_se := case when v_se_base >= 40000 then round(v_se_base * 0.153) else 0 end;
  return jsonb_build_object('year', p_year, 'is_estimate', true,
    'revenue_cents', v_rev, 'expenses_cents', v_exp, 'net_profit_cents', v_net,
    'se_tax_base_cents', v_se_base, 'se_tax_cents', v_se,
    'federal_pct', s.federal_income_tax_pct, 'federal_cents', case when s.federal_income_tax_pct is not null then round(greatest(v_net - v_se / 2, 0) * s.federal_income_tax_pct / 100) end,
    'state_pct', s.state_income_tax_pct, 'state_cents', case when s.state_income_tax_pct is not null then round(greatest(v_net, 0) * s.state_income_tax_pct / 100) end,
    'reserve_pct', s.income_tax_reserve_pct, 'reserve_cents', case when s.income_tax_reserve_pct is not null then round(greatest(v_net, 0) * s.income_tax_reserve_pct / 100) end,
    'quarterly_due', jsonb_build_array(make_date(p_year, 4, 15), make_date(p_year, 6, 15), make_date(p_year, 9, 15), make_date(p_year + 1, 1, 15)));
end $$;
revoke all on function public.admin_income_tax_estimate(integer) from public, anon;
grant execute on function public.admin_income_tax_estimate(integer) to authenticated;

-- Guardar los porcentajes SOLO cuando la dueña los escribe (null = sin aprobar).
create or replace function public.admin_set_income_tax_settings(p_reserve numeric, p_federal numeric, p_state numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.business_settings set income_tax_reserve_pct = p_reserve, federal_income_tax_pct = p_federal,
         state_income_tax_pct = p_state, updated_at = now(), updated_by = (select auth.uid()) where id = 1;
end $$;
revoke all on function public.admin_set_income_tax_settings(numeric, numeric, numeric) from public, anon;
grant execute on function public.admin_set_income_tax_settings(numeric, numeric, numeric) to authenticated;
