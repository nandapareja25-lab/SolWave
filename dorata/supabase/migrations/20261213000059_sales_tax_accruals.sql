-- Impuesto sobre ventas de New Jersey desde la primera venta (decisión de la dueña, 6-dic):
-- Stripe Tax solo empieza a cobrar el impuesto de NJ en la fecha de registro que tiene configurada. Las ventas
-- anteriores no lo cobran a la clienta, pero la dueña asume y paga ese impuesto.
--  • Cada pedido pagado con destino New Jersey (envío a NJ, recogida o entrega local en Dover) queda registrado con su
--    base gravable, el impuesto que corresponde (6,625 %), lo que cobró Stripe y lo que asume MAXLO.
--  • Lo asumido se registra en contabilidad: gasto 6800 «Impuestos y licencias» contra 2100 «Impuesto sobre ventas por
--    pagar». Lo cobrado por Stripe ya entra en 2100 con la venta, así que 2100 refleja el total por pagar a NJ.
--  • Los reembolsos revierten la parte proporcional del impuesto asumido.
-- No usa ni cambia ninguna fecha de registro fiscal: aplica a todo pedido de NJ, cobre o no Stripe el impuesto.
-- Base gravable (criterio conservador): joyas − descuento + bolsas de regalo + envío (en NJ el envío de un bien gravado
-- también es gravado). Confirmar con el contador al declarar.

create table if not exists public.tax_jurisdictions (
  state      text primary key check (state ~ '^[A-Z]{2}$'),
  name       text not null,
  rate       numeric(6,5) not null check (rate >= 0 and rate < 0.2),
  is_active  boolean not null default true,
  notes      text,
  updated_at timestamptz not null default now()
);
alter table public.tax_jurisdictions enable row level security;
drop policy if exists "admin read tax_jurisdictions" on public.tax_jurisdictions;
create policy "admin read tax_jurisdictions" on public.tax_jurisdictions for select to authenticated using ((select public.is_admin()));
insert into public.tax_jurisdictions (state, name, rate, notes)
values ('NJ', 'New Jersey', 0.06625, 'Tasa estatal de sales tax. Se declara en el portal de NJ (ST-50/ST-51).')
on conflict (state) do nothing;

create table if not exists public.sales_tax_accruals (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null unique references public.orders (id) on delete cascade,
  state              text not null references public.tax_jurisdictions (state),
  sale_date          date not null,
  taxable_cents      bigint not null check (taxable_cents >= 0),
  rate               numeric(6,5) not null,
  tax_due_cents      bigint not null check (tax_due_cents >= 0),
  collected_cents    bigint not null default 0 check (collected_cents >= 0),
  absorbed_cents     bigint not null default 0 check (absorbed_cents >= 0),
  reversed_cents     bigint not null default 0 check (reversed_cents >= 0),
  journal_entry_id   uuid references public.journal_entries (id),
  status             text not null default 'pending' check (status in ('pending', 'filed', 'paid')),
  filed_period       text,
  created_at         timestamptz not null default now()
);
create index if not exists sales_tax_accruals_date on public.sales_tax_accruals (sale_date);
alter table public.sales_tax_accruals enable row level security;
drop policy if exists "admin read sales_tax_accruals" on public.sales_tax_accruals;
create policy "admin read sales_tax_accruals" on public.sales_tax_accruals for select to authenticated using ((select public.is_admin()));
revoke all on public.sales_tax_accruals from anon;
revoke all on public.tax_jurisdictions from anon;

-- Registra (una sola vez) el impuesto de un pedido pagado.
create or replace function public.accrue_sales_tax(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.orders; j public.tax_jurisdictions; v_state text; v_base bigint; v_due bigint; v_abs bigint; v_entry uuid; v_date date;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.paid_at is null then return; end if;
  if exists (select 1 from public.sales_tax_accruals where order_id = p_order) then return; end if;
  v_state := case when coalesce(o.delivery_mode, 'ship') in ('pickup', 'local') then 'NJ'
                  else upper(nullif(trim(coalesce(o.shipping_address ->> 'state', '')), '')) end;
  select * into j from public.tax_jurisdictions where state = v_state and is_active;
  if not found then return; end if;

  v_date := (o.paid_at at time zone 'America/New_York')::date;
  v_base := greatest(coalesce(o.subtotal_cents, 0) - coalesce(o.discount_cents, 0) + coalesce(o.addons_cents, 0) + coalesce(o.shipping_cents, 0), 0);
  v_due := round(v_base * j.rate);
  v_abs := greatest(v_due - coalesce(o.tax_cents, 0), 0);

  if v_abs > 0 then
    insert into public.journal_entries (entry_date, kind, description, reference)
    values (v_date, 'adjustment', format('Impuesto %s asumido por MAXLO, pedido #%s', j.state, o.order_number), '#' || o.order_number)
    returning id into v_entry;
    insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo) values
      (v_entry, '6800', v_abs, 0, format('Sales tax %s %s%% sobre US$%s', j.state, to_char(j.rate * 100, 'FM90.000'), to_char(v_base / 100.0, 'FM999990.00'))),
      (v_entry, '2100', 0, v_abs, 'Por pagar a ' || j.name);
  end if;

  insert into public.sales_tax_accruals (order_id, state, sale_date, taxable_cents, rate, tax_due_cents, collected_cents, absorbed_cents, journal_entry_id)
  values (p_order, j.state, v_date, v_base, j.rate, v_due, coalesce(o.tax_cents, 0), v_abs, v_entry);
end $$;
revoke all on function public.accrue_sales_tax(uuid) from public, anon, authenticated;

create or replace function public.orders_accrue_tax_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.paid_at is not null and (tg_op = 'INSERT' or old.paid_at is null) then
    perform public.accrue_sales_tax(new.id);
  end if;
  return new;
end $$;
drop trigger if exists orders_accrue_tax on public.orders;
create trigger orders_accrue_tax after insert or update of paid_at on public.orders
  for each row execute function public.orders_accrue_tax_trg();

-- Reembolso: revierte la parte proporcional del impuesto asumido.
create or replace function public.refunds_reverse_tax_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a public.sales_tax_accruals; o public.orders; v_rev bigint; v_entry uuid;
begin
  select * into a from public.sales_tax_accruals where order_id = new.order_id for update;
  if not found or a.absorbed_cents - a.reversed_cents <= 0 then return new; end if;
  select * into o from public.orders where id = new.order_id;
  if coalesce(o.total_cents, 0) <= 0 then return new; end if;
  v_rev := least(round(a.absorbed_cents * new.amount_cents::numeric / o.total_cents), a.absorbed_cents - a.reversed_cents);
  if v_rev <= 0 then return new; end if;
  insert into public.journal_entries (entry_date, kind, description, reference)
  values ((now() at time zone 'America/New_York')::date, 'adjustment',
          format('Reversión de impuesto %s asumido por reembolso, pedido #%s', a.state, o.order_number), '#' || o.order_number)
  returning id into v_entry;
  insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo) values
    (v_entry, '2100', v_rev, 0, 'Reembolso'), (v_entry, '6800', 0, v_rev, 'Reembolso');
  update public.sales_tax_accruals set reversed_cents = reversed_cents + v_rev where id = a.id;
  return new;
end $$;
drop trigger if exists refunds_reverse_tax on public.refunds;
create trigger refunds_reverse_tax after insert on public.refunds
  for each row execute function public.refunds_reverse_tax_trg();

-- Informe para el panel: pedidos del período con su impuesto.
create or replace function public.admin_sales_tax_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'order_number', o.order_number, 'sale_date', a.sale_date, 'state', a.state, 'delivery_mode', o.delivery_mode,
        'taxable_cents', a.taxable_cents, 'rate', a.rate, 'due_cents', a.tax_due_cents, 'collected_cents', a.collected_cents,
        'absorbed_cents', a.absorbed_cents, 'reversed_cents', a.reversed_cents, 'status', a.status,
        'refunded', o.payment_status in ('refunded', 'partially_refunded')) order by a.sale_date, o.order_number)
      from public.sales_tax_accruals a join public.orders o on o.id = a.order_id
     where a.sale_date >= p_from and a.sale_date < p_to), '[]'::jsonb),
    'pending_total_cents', (select coalesce(sum(a.collected_cents + a.absorbed_cents - a.reversed_cents), 0)
      from public.sales_tax_accruals a where a.status <> 'paid'),
    'pending_absorbed_cents', (select coalesce(sum(a.absorbed_cents - a.reversed_cents), 0) from public.sales_tax_accruals a where a.status <> 'paid'),
    'pending_collected_cents', (select coalesce(sum(a.collected_cents), 0) from public.sales_tax_accruals a where a.status <> 'paid'),
    'jurisdictions', (select coalesce(jsonb_agg(jsonb_build_object('state', t.state, 'name', t.name, 'rate', t.rate)), '[]'::jsonb)
      from public.tax_jurisdictions t where t.is_active));
end $$;
revoke all on function public.admin_sales_tax_report(date, date) from public, anon;
grant execute on function public.admin_sales_tax_report(date, date) to authenticated;
