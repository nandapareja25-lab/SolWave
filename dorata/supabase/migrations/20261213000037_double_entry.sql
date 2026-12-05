-- =============================================================================
-- Contabilidad de doble partida (5-dic). El libro diario se DERIVA de los registros que ya existen
-- (compras, gastos, pedidos, pagos, reembolsos, envíos, inventario, materiales, regalos): nada se registra dos veces.
-- Solo lo que no tiene otro lugar va como asiento manual (aportes, retiros, constitución de la LLC, depósitos de Stripe,
-- pago de impuestos, saldos iniciales). El libro de caja mensual sigue como complemento.
-- =============================================================================
create table if not exists public.accounts (
  code        text primary key check (code ~ '^[0-9]{4}$'),
  name        text not null,
  type        text not null check (type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  is_contra   boolean not null default false,       -- descuentos/devoluciones restan ventas
  sort_order  integer not null default 0
);
alter table public.accounts enable row level security;
drop policy if exists "staff read accounts" on public.accounts;
create policy "staff read accounts" on public.accounts for select to authenticated using ((select public.is_staff()));

insert into public.accounts (code, name, type, is_contra, sort_order) values
  ('1000', 'Banco del negocio', 'asset', false, 10),
  ('1010', 'Saldo en Stripe por depositar', 'asset', false, 20),
  ('1200', 'Inventario de joyas', 'asset', false, 30),
  ('1210', 'Inventario de materiales y empaques', 'asset', false, 40),
  ('1500', 'Herramientas y equipo', 'asset', false, 50),
  ('2100', 'Impuesto sobre ventas por pagar', 'liability', false, 60),
  ('2200', 'Tarjeta de crédito y cuentas por pagar', 'liability', false, 70),
  ('3000', 'Aportes de la propietaria', 'equity', false, 80),
  ('3100', 'Retiros de la propietaria', 'equity', true, 90),
  ('4000', 'Ventas de joyas', 'revenue', false, 100),
  ('4010', 'Ventas de bolsas de regalo', 'revenue', false, 110),
  ('4020', 'Envíos cobrados', 'revenue', false, 120),
  ('4090', 'Descuentos sobre ventas', 'revenue', true, 130),
  ('4095', 'Reembolsos a clientas', 'revenue', true, 140),
  ('5000', 'Costo de joyas vendidas', 'expense', false, 150),
  ('5010', 'Costo de empaques y bolsas', 'expense', false, 160),
  ('5020', 'Costo de envíos', 'expense', false, 170),
  ('6000', 'Comisiones de pago', 'expense', false, 180),
  ('6100', 'Publicidad y promoción', 'expense', false, 190),
  ('6200', 'Suscripciones y aplicaciones', 'expense', false, 200),
  ('6300', 'Dominio y hosting', 'expense', false, 210),
  ('6400', 'Herramientas (gasto)', 'expense', false, 220),
  ('6500', 'Transporte', 'expense', false, 230),
  ('6600', 'Garantías atendidas', 'expense', false, 240),
  ('6700', 'Gastos de constitución de la LLC', 'expense', false, 250),
  ('6800', 'Impuestos y licencias del negocio', 'expense', false, 260),
  ('6900', 'Otros gastos y ajustes de inventario', 'expense', false, 270),
  ('6950', 'Regalos por clasificar', 'expense', false, 280)
on conflict (code) do update set name = excluded.name, type = excluded.type, is_contra = excluded.is_contra, sort_order = excluded.sort_order;

-- De dónde salió el dinero de compras y gastos ya registrados (por defecto: lo puso la propietaria = aporte).
alter table public.purchases add column if not exists paid_from text not null default 'owner' check (paid_from in ('owner', 'bank', 'card'));
alter table public.expenses add column if not exists paid_from text not null default 'owner' check (paid_from in ('owner', 'bank', 'card'));

-- Asientos manuales -----------------------------------------------------------------
create table if not exists public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  entry_date  date not null,
  kind        text not null check (kind in ('owner_contribution', 'owner_draw', 'llc_formation', 'stripe_payout', 'tax_payment', 'opening', 'adjustment', 'other')),
  description text not null check (char_length(description) between 3 and 300),
  reference   text check (reference is null or char_length(reference) <= 80),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  voided_at   timestamptz,
  void_reason text
);
create table if not exists public.journal_lines (
  id           uuid primary key default gen_random_uuid(),
  entry_id     uuid not null references public.journal_entries (id) on delete cascade,
  account_code text not null references public.accounts (code),
  debit_cents  bigint not null default 0 check (debit_cents >= 0),
  credit_cents bigint not null default 0 check (credit_cents >= 0),
  memo         text,
  check ((debit_cents = 0) <> (credit_cents = 0))
);
create index if not exists journal_lines_entry on public.journal_lines (entry_id);
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
drop policy if exists "admin read journal_entries" on public.journal_entries;
create policy "admin read journal_entries" on public.journal_entries for select to authenticated using ((select public.is_admin()));
drop policy if exists "admin read journal_lines" on public.journal_lines;
create policy "admin read journal_lines" on public.journal_lines for select to authenticated using ((select public.is_admin()));

-- Conciliación bancaria ---------------------------------------------------------------
create table if not exists public.bank_statement_lines (
  id             uuid primary key default gen_random_uuid(),
  account_code   text not null default '1000' references public.accounts (code) check (account_code in ('1000', '1010', '2200')),
  posted_on      date not null,
  description    text not null check (char_length(description) between 2 and 200),
  amount_cents   bigint not null check (amount_cents <> 0),      -- + entra, − sale (como en el estado de cuenta)
  matched_ref    text check (matched_ref is null or char_length(matched_ref) <= 120),
  reconciled_at  timestamptz,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);
create index if not exists bank_statement_lines_date on public.bank_statement_lines (account_code, posted_on);
alter table public.bank_statement_lines enable row level security;
drop policy if exists "admin read bank_statement_lines" on public.bank_statement_lines;
create policy "admin read bank_statement_lines" on public.bank_statement_lines for select to authenticated using ((select public.is_admin()));
revoke all on public.accounts, public.journal_entries, public.journal_lines, public.bank_statement_lines from anon;

-- Libro diario derivado ----------------------------------------------------------------
create or replace function public._journal(p_from date, p_to date)
returns table (entry_date date, source text, reference text, description text, account_code text, debit_cents bigint, credit_cents bigint)
language sql stable security definer set search_path = '' as $$
with
fund(k, code) as (values ('owner', '3000'), ('bank', '1000'), ('card', '2200')),
ny as (select 'America/New_York'::text tz),
-- Compras confirmadas: joyas, materiales/empaques y herramientas contra quien pagó.
pur as (
  select p.id, p.reference, p.purchased_at d, (select code from fund where k = p.paid_from) fund,
         round(t.total_usd * 100)::bigint tot,
         coalesce((select round(sum(mm.cost_usd) * 100)::bigint from public.material_movements mm
                     join public.purchase_lines pl on pl.id = mm.purchase_line_id join public.materials m on m.id = mm.material_id
                    where pl.purchase_id = p.id and mm.kind = 'purchase' and m.category <> 'tools'), 0) mat,
         coalesce((select round(sum(mm.cost_usd) * 100)::bigint from public.material_movements mm
                     join public.purchase_lines pl on pl.id = mm.purchase_line_id join public.materials m on m.id = mm.material_id
                    where pl.purchase_id = p.id and mm.kind = 'purchase' and m.category = 'tools'), 0) tools
    from public.purchases p join public.v_purchase_totals t on t.purchase_id = p.id
   where p.status = 'confirmed' and p.purchased_at >= p_from and p.purchased_at < p_to),
pur_lines as (
  select d, 'compra'::text src, reference ref, 'Compra ' || reference descr, a, amt from pur,
         lateral (values ('1210', mat), ('1500', tools), ('1200', tot - mat - tools), (fund, -tot)) v(a, amt)),
-- Ventas pagadas.
ord as (
  select (o.paid_at at time zone (select tz from ny))::date d, o.*, case when o.payment_provider = 'stripe' then '1010' else '1000' end cash
    from public.orders o
   where o.paid_at is not null and o.payment_status in ('paid', 'partially_refunded', 'refunded')
     and (o.paid_at at time zone (select tz from ny))::date >= p_from and (o.paid_at at time zone (select tz from ny))::date < p_to),
ord_lines as (
  select d, 'venta'::text, '#' || order_number, 'Venta pedido #' || order_number, a, amt from ord,
         lateral (values (cash, total_cents::bigint), ('4090', discount_cents::bigint), ('4000', -subtotal_cents::bigint),
                         ('4010', -addons_cents::bigint), ('4020', -shipping_cents::bigint), ('2100', -tax_cents::bigint)) v(a, amt)),
cogs as (
  select o.d, 'costo_venta'::text, '#' || o.order_number, 'Costo de joyas vendidas #' || o.order_number, a, amt
    from ord o join public.order_items i on i.order_id = o.id join public.order_item_costs c on c.order_item_id = i.id,
         lateral (values ('5000', (c.unit_cost_cents * i.quantity)::bigint), ('1200', -(c.unit_cost_cents * i.quantity)::bigint)) v(a, amt)),
fees as (
  select (pay.created_at at time zone (select tz from ny))::date, 'comision'::text, '#' || o.order_number, 'Comisión de pago #' || o.order_number, a, amt
    from public.payments pay join public.orders o on o.id = pay.order_id,
         lateral (values ('6000', pay.fee_cents::bigint), (case when pay.provider = 'stripe' then '1010' else '1000' end, -pay.fee_cents::bigint)) v(a, amt)
   where coalesce(pay.fee_cents, 0) > 0
     and (pay.created_at at time zone (select tz from ny))::date >= p_from and (pay.created_at at time zone (select tz from ny))::date < p_to),
refs as (
  select (r.created_at at time zone (select tz from ny))::date, 'reembolso'::text, '#' || o.order_number, 'Reembolso pedido #' || o.order_number, a, amt
    from public.refunds r join public.orders o on o.id = r.order_id,
         lateral (values ('4095', r.amount_cents::bigint), (case when o.payment_provider = 'stripe' then '1010' else '1000' end, -r.amount_cents::bigint)) v(a, amt)
   where (r.created_at at time zone (select tz from ny))::date >= p_from and (r.created_at at time zone (select tz from ny))::date < p_to),
-- Movimientos de joyas que no son compra ni venta (devoluciones, garantías, ajustes); los regalos van aparte.
inv as (
  select (m.created_at at time zone (select tz from ny))::date d, m.type::text t, m.quantity_delta q, m.reason,
         coalesce(vc.total_unit_cost_cents, cur.total_unit_cost_cents, 0)::bigint unit
    from public.inventory_movements m
    left join public.variant_costs vc on vc.id = m.variant_cost_id
    left join public.variant_costs cur on cur.variant_id = m.variant_id and cur.is_current
   where m.type in ('return', 'cancellation', 'warranty_replacement', 'adjustment', 'manual_correction')
     and not exists (select 1 from public.inventory_gifts g where g.movement_id = m.id)
     -- solo piezas con costo de compra o fabricación (las de prueba previas a las compras no entran)
     and exists (select 1 from public.variant_costs b where b.variant_id = m.variant_id and b.source in ('purchase', 'fabrication', 'assembly'))
     and (m.created_at at time zone (select tz from ny))::date >= p_from and (m.created_at at time zone (select tz from ny))::date < p_to),
inv_lines as (
  select d, 'inventario'::text, t, coalesce(reason, 'Movimiento de inventario'), a, amt from inv,
         lateral (values ('1200', q * unit),
                         (case when t in ('return', 'cancellation') then '5000' when t = 'warranty_replacement' then '6600' else '6900' end, -q * unit)) v(a, amt)
   where unit > 0),
gifts as (
  select g.given_on, 'regalo'::text, coalesce(v.internal_code, v.sku), 'Regalo ' || coalesce(case g.classification when 'personal' then 'personal' when 'promotional' then 'promocional' end, 'por clasificar') || coalesce(' · ' || g.note, ''), a, amt
    from public.inventory_gifts g join public.product_variants v on v.id = g.variant_id,
         lateral (values (case g.classification when 'personal' then '3100' when 'promotional' then '6100' else '6950' end, (g.unit_cost_cents * g.quantity)::bigint),
                         ('1200', -(g.unit_cost_cents * g.quantity)::bigint)) x(a, amt)
   where g.given_on >= p_from and g.given_on < p_to),
-- Materiales y empaques usados (empaque de pedidos, bolsas vendidas, fabricación de artesanales, ajustes).
mat as (
  select (mm.created_at at time zone (select tz from ny))::date d, mm.kind, mm.reason,
         round(coalesce(mm.cost_usd * sign(-mm.quantity), -mm.quantity * mc.unit_cost_usd) * 100)::bigint out_cents
    from public.material_movements mm
    left join public.material_costs mc on mc.material_id = mm.material_id and mc.is_current
   where mm.kind in ('order_prep', 'consumption', 'fabrication', 'adjustment')
     and (mm.created_at at time zone (select tz from ny))::date >= p_from and (mm.created_at at time zone (select tz from ny))::date < p_to),
mat_lines as (
  select d, 'material'::text, kind, coalesce(reason, 'Uso de materiales'), a, amt from mat,
         lateral (values (case kind when 'fabrication' then '1200' when 'adjustment' then '6900' else '5010' end, out_cents), ('1210', -out_cents)) v(a, amt)
   where out_cents <> 0),
ship as (
  select (coalesce(s.shipped_at, s.created_at) at time zone (select tz from ny))::date, 'envio'::text, '#' || o.order_number, 'Etiqueta de envío #' || o.order_number, a, amt
    from public.shipments s join public.orders o on o.id = s.order_id,
         lateral (values ('5020', s.label_cost_cents::bigint), ('1000', -s.label_cost_cents::bigint)) v(a, amt)
   where coalesce(s.label_cost_cents, 0) > 0
     and (coalesce(s.shipped_at, s.created_at) at time zone (select tz from ny))::date >= p_from
     and (coalesce(s.shipped_at, s.created_at) at time zone (select tz from ny))::date < p_to),
exp as (
  select e.incurred_on, 'gasto'::text, coalesce(e.reference, ''), concat_ws(' · ', c.name, e.description, e.supplier), a, amt
    from public.expenses e left join public.expense_categories c on c.id = e.category_id,
         lateral (values (case c.code when 'ads' then '6100' when 'subscriptions' then '6200' when 'domain_hosting' then '6300'
                                      when 'tools' then '6400' when 'transport' then '6500' when 'shipping' then '5020'
                                      when 'fees' then '6000' when 'warranty' then '6600' else '6900' end, e.amount_usd_cents::bigint),
                         ((select code from fund where k = e.paid_from), -e.amount_usd_cents::bigint)) v(a, amt)
   where e.voided_at is null and e.incurred_on >= p_from and e.incurred_on < p_to),
man as (
  select je.entry_date, 'manual'::text, coalesce(je.reference, ''), je.description || coalesce(' · ' || jl.memo, ''), jl.account_code,
         (jl.debit_cents - jl.credit_cents)
    from public.journal_entries je join public.journal_lines jl on jl.entry_id = je.id
   where je.voided_at is null and je.entry_date >= p_from and je.entry_date < p_to),
allx(d, src, ref, descr, a, amt) as (
  select * from pur_lines union all select * from ord_lines union all select * from cogs union all select * from fees
  union all select * from refs union all select * from inv_lines union all select * from gifts union all select * from mat_lines
  union all select * from ship union all select * from exp union all select * from man)
select d, src, ref, descr, a, greatest(amt, 0), greatest(-amt, 0) from allx where amt <> 0 and a is not null
 order by d, src, ref, a;
$$;
revoke all on function public._journal(date, date) from public, anon, authenticated;

create or replace function public.admin_journal(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('date', j.entry_date, 'source', j.source, 'ref', j.reference,
           'description', j.description, 'account', j.account_code, 'debit', j.debit_cents, 'credit', j.credit_cents))
           from public._journal(p_from, p_to) j), '[]'::jsonb);
end $$;

-- Saldos por cuenta entre dos fechas (para balance de comprobación, estado de resultados y balance general).
create or replace function public.admin_account_balances(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'type', a.type, 'is_contra', a.is_contra,
           'debit', coalesce(s.dr, 0), 'credit', coalesce(s.cr, 0)) order by a.sort_order)
           from public.accounts a
           left join (select account_code, sum(debit_cents) dr, sum(credit_cents) cr from public._journal(p_from, p_to) group by 1) s
             on s.account_code = a.code), '[]'::jsonb);
end $$;

create or replace function public.admin_post_journal_entry(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_dr bigint := 0; v_cr bigint := 0; l jsonb; v_n integer := 0;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if (p ->> 'entry_date') is null or (p ->> 'entry_date')::date > (now() at time zone 'America/New_York')::date + 1 then raise exception 'INVALID_DATE'; end if;
  if char_length(trim(coalesce(p ->> 'description', ''))) < 3 then raise exception 'DESCRIPTION_REQUIRED'; end if;
  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]'::jsonb)) loop
    if not exists (select 1 from public.accounts where code = l ->> 'account') then raise exception 'INVALID_ACCOUNT'; end if;
    if coalesce((l ->> 'debit')::bigint, 0) < 0 or coalesce((l ->> 'credit')::bigint, 0) < 0 then raise exception 'INVALID_AMOUNT'; end if;
    if (coalesce((l ->> 'debit')::bigint, 0) = 0) = (coalesce((l ->> 'credit')::bigint, 0) = 0) then raise exception 'INVALID_LINE'; end if;
    v_dr := v_dr + coalesce((l ->> 'debit')::bigint, 0); v_cr := v_cr + coalesce((l ->> 'credit')::bigint, 0); v_n := v_n + 1;
  end loop;
  if v_n < 2 then raise exception 'NEEDS_TWO_LINES'; end if;
  if v_dr <> v_cr then raise exception 'UNBALANCED' using errcode = 'P0001'; end if;
  insert into public.journal_entries (entry_date, kind, description, reference, created_by)
  values ((p ->> 'entry_date')::date, coalesce(p ->> 'kind', 'other'), trim(p ->> 'description'), nullif(trim(p ->> 'reference'), ''), (select auth.uid()))
  returning id into v_id;
  insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo)
  select v_id, x ->> 'account', coalesce((x ->> 'debit')::bigint, 0), coalesce((x ->> 'credit')::bigint, 0), nullif(trim(x ->> 'memo'), '')
    from jsonb_array_elements(p -> 'lines') x;
  return v_id;
end $$;

create or replace function public.admin_void_journal_entry(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
  update public.journal_entries set voided_at = now(), void_reason = trim(p_reason) where id = p_id and voided_at is null;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function public.admin_set_paid_from(p_kind text, p_id uuid, p_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_value not in ('owner', 'bank', 'card') then raise exception 'INVALID_VALUE'; end if;
  if p_kind = 'purchase' then update public.purchases set paid_from = p_value where id = p_id;
  elsif p_kind = 'expense' then update public.expenses set paid_from = p_value where id = p_id;
  else raise exception 'INVALID_KIND'; end if;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function public.admin_bank_add(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.bank_statement_lines (account_code, posted_on, description, amount_cents, created_by)
  values (coalesce(nullif(p ->> 'account', ''), '1000'), (p ->> 'posted_on')::date, trim(p ->> 'description'), (p ->> 'amount_cents')::bigint, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_bank_reconcile(p_id uuid, p_ref text, p_reconciled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.bank_statement_lines
     set matched_ref = case when p_reconciled then nullif(trim(p_ref), '') end,
         reconciled_at = case when p_reconciled then now() end
   where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function public.admin_bank_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  delete from public.bank_statement_lines where id = p_id and reconciled_at is null;
  if not found then raise exception 'NOT_FOUND_OR_RECONCILED'; end if;
end $$;

revoke all on function public.admin_journal(date, date), public.admin_account_balances(date, date), public.admin_post_journal_entry(jsonb),
  public.admin_void_journal_entry(uuid, text), public.admin_set_paid_from(text, uuid, text), public.admin_bank_add(jsonb),
  public.admin_bank_reconcile(uuid, text, boolean), public.admin_bank_delete(uuid) from public, anon;
grant execute on function public.admin_journal(date, date), public.admin_account_balances(date, date), public.admin_post_journal_entry(jsonb),
  public.admin_void_journal_entry(uuid, text), public.admin_set_paid_from(text, uuid, text), public.admin_bank_add(jsonb),
  public.admin_bank_reconcile(uuid, text, boolean), public.admin_bank_delete(uuid) to authenticated;

-- Diferencia de costo de las bolsas de regalo confirmada por la dueña ($38 − $25.23 de la factura): se capitaliza
-- en inventario de empaques como aporte de la propietaria (no es otra compra; no toca la inversión registrada).
insert into public.journal_entries (entry_date, kind, description, reference)
select date '2026-11-28', 'owner_contribution', 'Diferencia de costo de 50 bolsas de regalo confirmada por la dueña ($38 vs factura $25.23)', '112-1738553-9525053'
 where exists (select 1 from public.materials where name = 'Bolsa rosada de regalo')
   and not exists (select 1 from public.journal_entries where reference = '112-1738553-9525053' and kind = 'owner_contribution');
insert into public.journal_lines (entry_id, account_code, debit_cents, credit_cents, memo)
select je.id, v.a, v.dr, v.cr, 'Bolsas de regalo MAXLO-GIFT-BAG'
  from public.journal_entries je, (values ('1210', 1277::bigint, 0::bigint), ('3000', 0::bigint, 1277::bigint)) v(a, dr, cr)
 where je.reference = '112-1738553-9525053' and je.kind = 'owner_contribution'
   and not exists (select 1 from public.journal_lines jl where jl.entry_id = je.id);
