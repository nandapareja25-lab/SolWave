-- ============================================================================
-- F2.8 (entrega 1): control financiero — inversión inicial vs adicional, gastos operativos,
-- reserva de garantías y recuperación de la inversión.
--  * Cada compra confirmada queda marcada como inversión INICIAL o ADICIONAL al confirmarse (congelado):
--    la inversión inicial es un dato histórico que no cambia con compras posteriores.
--  * Gastos operativos (tabla `expenses`, ya existente) con categoría, proveedor, n.º de factura,
--    moneda + tasa propia (el valor en dólares se congela al guardar), método de pago y comprobante.
--    Nunca se borran: se anulan (y la anulación se puede deshacer). Historial en auditoría.
--  * Publicidad: el gasto de una campaña ES la suma de sus gastos registrados (sin doble conteo).
--  * Reserva de garantías: lo reservado se toma de cada venta (snapshot en el pedido); lo usado
--    son los gastos de la categoría "Garantías atendidas". Reservar NO es un gasto.
-- ============================================================================

-- 1. Inversión inicial vs adicional -------------------------------------------
alter table public.business_settings add column initial_investment_closed_at timestamptz;
alter table public.purchases add column investment_phase text not null default 'initial'
  check (investment_phase in ('initial', 'additional'));
alter table public.suppliers add column display_name text check (display_name is null or length(trim(display_name)) between 1 and 60);

-- La fase se decide al CONFIRMAR y no vuelve a cambiar (la compra confirmada queda bloqueada).
create or replace function public.purchases_investment_phase()
returns trigger language plpgsql set search_path = '' as $$
declare v_closed timestamptz;
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    select initial_investment_closed_at into v_closed from public.business_settings where id = 1;
    new.investment_phase := case when v_closed is null or coalesce(new.confirmed_at, now()) < v_closed then 'initial' else 'additional' end;
  end if;
  return new;
end $$;
revoke all on function public.purchases_investment_phase() from public, anon, authenticated;
create trigger purchases_investment_phase before insert or update on public.purchases
  for each row execute function public.purchases_investment_phase();

-- La dueña confirmó su inversión inicial (US$886,36 = 4 compras del 28-nov al 4-dic): se cierra ahora.
-- Desde aquí, cada compra nueva que se confirme cuenta como inversión adicional.
update public.business_settings set initial_investment_closed_at = now() where id = 1;
update public.suppliers set display_name = 'D''Lujo' where name ilike 'DLUJO%' and display_name is null;

-- Desglose: las facturas con joyas cuentan completas como "Compra <proveedor>";
-- las de solo materiales se reparten por categoría de material con el total exacto de cada renglón.
create or replace view public.v_investment_breakdown with (security_invoker = true) as
with p as (
  select p.id, p.investment_phase phase, p.supplier_id, coalesce(s.display_name, s.name) supplier_name, t.total_usd,
         exists (select 1 from public.purchase_lines l where l.purchase_id = p.id and l.kind = 'product') has_merch,
         (select coalesce(sum(l.line_total_usd), 0) from public.purchase_lines l where l.purchase_id = p.id and l.kind = 'material') mat_lines
    from public.purchases p
    join public.v_purchase_totals t on t.purchase_id = p.id
    left join public.suppliers s on s.id = p.supplier_id
   where p.status = 'confirmed'
)
select phase, 'merchandise'::text grp, supplier_id, supplier_name, round(sum(total_usd), 2) amount_usd
  from p where has_merch group by phase, supplier_id, supplier_name
union all
select p.phase, m.category, null, null, round(sum(l.line_total_usd), 2)
  from p join public.purchase_lines l on l.purchase_id = p.id and l.kind = 'material'
  join public.materials m on m.id = l.material_id
 where not p.has_merch group by p.phase, m.category
union all
select phase, 'other', null, null, round(sum(total_usd - mat_lines), 2)
  from p where not has_merch group by phase having abs(sum(total_usd - mat_lines)) >= 0.005;
revoke all on public.v_investment_breakdown from anon;

-- 2. Gastos operativos ---------------------------------------------------------
alter table public.expense_categories
  add column code text,
  add column help text check (help is null or length(help) <= 200),
  add column uses_warranty_reserve boolean not null default false;
create unique index expense_categories_code on public.expense_categories (code) where code is not null;
insert into public.expense_categories (code, name, sort_order, help, uses_warranty_reserve) values
  ('ads', 'Publicidad', 10, 'Lo que pagas en anuncios. Asócialo a una campaña.', false),
  ('subscriptions', 'Suscripciones y aplicaciones', 20, 'Apps y servicios mensuales.', false),
  ('domain_hosting', 'Dominio y hosting', 30, 'Dominio, alojamiento de la página, correo.', false),
  ('tools', 'Herramientas', 40, 'Solo las que NO registraste en Compras.', false),
  ('transport', 'Transporte', 50, 'Taxis, buses o domicilios para comprar o entregar.', false),
  ('shipping', 'Envíos', 60, 'Guías y fletes que no estén dentro de un pedido registrado.', false),
  ('fees', 'Comisiones', 70, 'Comisiones de plataformas que no estén dentro de un pedido registrado.', false),
  ('warranty', 'Garantías atendidas', 80, 'Lo que gastas al atender una garantía. Sale de la reserva.', true),
  ('other', 'Otros gastos', 90, null, false)
on conflict (name) do update set code = excluded.code, sort_order = excluded.sort_order, help = excluded.help,
  uses_warranty_reserve = excluded.uses_warranty_reserve;

alter table public.expenses
  add column supplier       text check (supplier is null or length(trim(supplier)) between 1 and 120),
  add column reference      text check (reference is null or length(trim(reference)) between 1 and 60),
  add column payment_method text check (payment_method is null or payment_method in
                              ('cash', 'transfer', 'debit_card', 'credit_card', 'wallet', 'paypal', 'other')),
  add column notes          text check (notes is null or length(notes) <= 500),
  add column campaign_id    uuid references public.ad_campaigns (id) on delete restrict,
  add column voided_at      timestamptz,
  add column voided_by      uuid references auth.users (id),
  add column void_reason    text check (void_reason is null or length(void_reason) <= 300),
  add column updated_at     timestamptz not null default now(),
  add constraint expenses_amount_positive check (original_amount > 0),
  add constraint expenses_description_len check (length(trim(description)) between 2 and 200);
create index expenses_category on public.expenses (category_id);
create index expenses_campaign on public.expenses (campaign_id) where campaign_id is not null;

-- Historial: un gasto no se borra; se anula (y se puede deshacer). Un gasto anulado no se edita.
create or replace function public.expenses_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'EXPENSE_NO_DELETE' using errcode = '42501'; end if;
  if old.voided_at is not null and new.voided_at is not null then raise exception 'EXPENSE_VOIDED' using errcode = '42501'; end if;
  if new.campaign_id is not null and not exists (
       select 1 from public.expense_categories c where c.id = new.category_id and c.code = 'ads') then
    raise exception 'EXPENSE_CAMPAIGN_NOT_ADS';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.expenses_guard() from public, anon, authenticated;
create trigger expenses_guard before update or delete on public.expenses
  for each row execute function public.expenses_guard();
create or replace function public.expenses_campaign_check()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.campaign_id is not null and not exists (
       select 1 from public.expense_categories c where c.id = new.category_id and c.code = 'ads') then
    raise exception 'EXPENSE_CAMPAIGN_NOT_ADS';
  end if;
  return new;
end $$;
revoke all on function public.expenses_campaign_check() from public, anon, authenticated;
create trigger expenses_campaign_check before insert on public.expenses
  for each row execute function public.expenses_campaign_check();

-- Anti doble conteo: ¿este gasto ya está en Compras (o ya se registró como gasto)?
-- Misma referencia de factura = bloqueo. Mismo monto (±1 centavo) en ±7 días = aviso.
create or replace function public.admin_expense_duplicates(p_date date, p_amount_usd numeric, p_reference text, p_exclude uuid default null)
returns table (source text, id uuid, label text, on_date date, amount_usd numeric, same_reference boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
    select 'purchase'::text, p.id, p.reference, p.purchased_at, round(t.total_usd, 2),
           (p_reference is not null and lower(trim(p.reference)) = lower(trim(p_reference)))
      from public.purchases p join public.v_purchase_totals t on t.purchase_id = p.id
     where (p_reference is not null and lower(trim(p.reference)) = lower(trim(p_reference)))
        or (p_amount_usd is not null and t.total_usd is not null and abs(t.total_usd - p_amount_usd) <= 0.01
            and p.purchased_at between p_date - 7 and p_date + 7)
    union all
    select 'expense', e.id, e.description, e.incurred_on, e.amount_usd_cents / 100.0,
           (p_reference is not null and e.reference is not null and lower(trim(e.reference)) = lower(trim(p_reference)))
      from public.expenses e
     where e.voided_at is null and (p_exclude is null or e.id <> p_exclude)
       and ((p_reference is not null and e.reference is not null and lower(trim(e.reference)) = lower(trim(p_reference)))
         or (p_amount_usd is not null and abs(e.amount_usd_cents / 100.0 - p_amount_usd) <= 0.01
             and e.incurred_on between p_date - 7 and p_date + 7));
end $$;
revoke all on function public.admin_expense_duplicates(date, numeric, text, uuid) from public, anon;
grant execute on function public.admin_expense_duplicates(date, numeric, text, uuid) to authenticated;

-- 3. Publicidad: el gasto de cada campaña sale de sus gastos (una sola fuente) --
alter table public.ad_campaigns drop column spend_usd;   -- 0 campañas al migrar: nada que trasladar
create or replace view public.v_campaign_spend with (security_invoker = true) as
select c.id campaign_id, coalesce(sum(e.amount_usd_cents) filter (where e.voided_at is null), 0)::bigint spend_cents,
       count(e.id) filter (where e.voided_at is null) entries
  from public.ad_campaigns c left join public.expenses e on e.campaign_id = c.id
 group by c.id;
revoke all on public.v_campaign_spend from anon;

-- 4. Reserva de garantías: se congela en cada pedido al cobrarse (fase de ventas) -
alter table public.orders add column warranty_reserve_cents integer check (warranty_reserve_cents is null or warranty_reserve_cents >= 0);

-- 5. Resumen financiero (todo en centavos de dólar) ---------------------------
-- Definiciones (acordadas con la dueña):
--  ventas        = cobrado en pedidos pagados − impuestos − devoluciones
--  ganancia bruta = ventas − costo de lo vendido
--  ganancia neta  = bruta − comisiones − envíos − empaque usado − gastos operativos
--  recuperado     = ventas − comisiones − envíos − gastos operativos
--                   (el costo de las joyas y del empaque NO se resta otra vez: ya está en la inversión)
--  disponible     = recuperado − inversiones adicionales − reserva de garantías disponible
create or replace function public.admin_finance_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_initial bigint; v_additional bigint; v_sales bigint; v_cogs bigint; v_fees bigint; v_ship bigint;
  v_expenses bigint; v_pack bigint; v_reserved bigint; v_used bigint; v_orders integer; v_mat bigint; v_tools bigint;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(round(sum(t.total_usd) filter (where p.investment_phase = 'initial') * 100), 0),
         coalesce(round(sum(t.total_usd) filter (where p.investment_phase = 'additional') * 100), 0)
    into v_initial, v_additional
    from public.purchases p join public.v_purchase_totals t on t.purchase_id = p.id where p.status = 'confirmed';

  select count(*), coalesce(sum(o.total_cents - o.tax_cents - o.refunded_cents), 0), coalesce(sum(o.warranty_reserve_cents), 0)
    into v_orders, v_sales, v_reserved
    from public.orders o where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(c.unit_cost_cents * i.quantity), 0) into v_cogs
    from public.order_items i join public.order_item_costs c on c.order_item_id = i.id
    join public.orders o on o.id = i.order_id where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(pay.fee_cents), 0) into v_fees
    from public.payments pay join public.orders o on o.id = pay.order_id where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  select coalesce(sum(s.label_cost_cents), 0) into v_ship from public.shipments s;
  select coalesce(sum(e.amount_usd_cents), 0), coalesce(sum(e.amount_usd_cents) filter (where c.uses_warranty_reserve), 0)
    into v_expenses, v_used
    from public.expenses e left join public.expense_categories c on c.id = e.category_id where e.voided_at is null;
  select coalesce(round(sum(cost_usd) * 100), 0) into v_pack from public.material_movements where kind = 'order_prep';
  select coalesce(round(sum(s.on_hand * c.purchase_unit_cost_usd) filter (where m.category <> 'tools') * 100), 0),
         coalesce(round(sum(s.on_hand * c.purchase_unit_cost_usd) filter (where m.category = 'tools') * 100), 0)
    into v_mat, v_tools
    from public.materials m join public.v_material_stock s on s.material_id = m.id
    join public.v_material_costs c on c.material_id = m.id where m.is_active and s.on_hand > 0;

  return jsonb_build_object(
    'initial_cents', v_initial, 'additional_cents', v_additional, 'accumulated_cents', v_initial + v_additional,
    'initial_closed_at', (select initial_investment_closed_at from public.business_settings where id = 1),
    'materials_stock_cents', v_mat, 'tools_cents', v_tools,
    'paid_orders', v_orders, 'sales_cents', v_sales, 'cogs_cents', v_cogs,
    'gross_cents', v_sales - v_cogs,
    'fees_cents', v_fees, 'shipping_cents', v_ship, 'packaging_used_cents', v_pack, 'expenses_cents', v_expenses,
    'net_cents', v_sales - v_cogs - v_fees - v_ship - v_pack - v_expenses,
    'recovered_cents', v_sales - v_fees - v_ship - v_expenses,
    'pending_recovery_cents', greatest(v_initial - (v_sales - v_fees - v_ship - v_expenses), 0),
    'reserve_cents', v_reserved, 'reserve_used_cents', v_used, 'reserve_available_cents', v_reserved - v_used,
    'available_cents', (v_sales - v_fees - v_ship - v_expenses) - v_additional - (v_reserved - v_used)
  );
end $$;
revoke all on function public.admin_finance_overview() from public, anon;
grant execute on function public.admin_finance_overview() to authenticated;
