-- =============================================================================
-- Materiales con existencias, rendimiento y consumo.
--  · Cada material tiene categoría (empaques y presentación / materia prima de pulseras / herramientas),
--    unidad de compra (rollo, hoja, unidad…) y unidad de uso (cm, tarjeta…). El rendimiento
--    (cuántas unidades de uso salen de una de compra) puede quedar PENDIENTE: mientras tanto no hay
--    costo por unidad de uso y no se puede consumir (nunca se inventa).
--  · El costo vigente del material (material_costs.unit_cost_usd) es POR UNIDAD DE COMPRA.
--    Costo por unidad de uso = costo por unidad de compra ÷ rendimiento.
--  · Las herramientas no entran en recetas ni consumos: se registran aparte.
--  · Existencias por movimientos (solo se agregan, nunca se editan): compra, consumo, fabricación,
--    preparación de pedidos y ajustes.
--  · Compras: impuestos y descuentos como cargos; al confirmar, el total de cada renglón se reparte
--    en proporción a su valor y se redondea a centavos con el método del resto mayor, así la suma de
--    los renglones coincide EXACTO con el total pagado.
-- =============================================================================

-- 1. Materiales -----------------------------------------------------------------
alter table public.materials drop constraint if exists materials_unit_check;
alter table public.materials
  add constraint materials_unit_check check (unit in ('unidad', 'par', 'cm', 'm', 'g', 'tarjeta', 'sticker', 'etiqueta', 'hoja')),
  add column category text not null default 'bracelet_raw' check (category in ('packaging', 'bracelet_raw', 'tools')),
  -- si no se indica, se compra en la misma unidad en que se usa (rinde 1)
  add column purchase_unit text check (purchase_unit in ('unidad', 'par', 'rollo', 'hoja', 'paquete', 'caja', 'cm', 'm', 'g')),
  -- unidades de uso que salen de UNA unidad de compra; NULL = pendiente
  add column yield_per_unit numeric(12,3) check (yield_per_unit is null or yield_per_unit > 0),
  -- herramientas: usos estimados de vida útil (para repartir su costo más adelante); NULL = sin definir
  add column useful_life_uses integer check (useful_life_uses is null or useful_life_uses between 1 and 1000000);

-- Lo que ya existía se compra y se usa en la misma unidad: rinde 1.
update public.materials set purchase_unit = unit, yield_per_unit = 1;
alter table public.materials alter column purchase_unit set not null;

-- Si se compra y se usa en la misma unidad (ej.: caja → caja), rinde 1 por definición.
create or replace function public.materials_default_yield()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.purchase_unit is null then new.purchase_unit := new.unit; end if;
  if new.yield_per_unit is null and new.purchase_unit = new.unit then new.yield_per_unit := 1; end if;
  return new;
end $$;
create trigger materials_default_yield before insert or update of unit, purchase_unit, yield_per_unit on public.materials
  for each row execute function public.materials_default_yield();

-- Costo vigente por unidad de compra y por unidad de uso (NULL si falta el rendimiento o el costo).
create or replace view public.v_material_costs with (security_invoker = true) as
select m.id material_id, m.name, m.category, m.unit, m.purchase_unit, m.yield_per_unit, m.useful_life_uses,
       c.unit_cost_usd purchase_unit_cost_usd,
       case when m.yield_per_unit is null or c.unit_cost_usd is null then null
            else round(c.unit_cost_usd / m.yield_per_unit, 6) end usage_unit_cost_usd
  from public.materials m
  left join public.material_costs c on c.material_id = m.id and c.is_current;

-- 2. Movimientos de materiales -----------------------------------------------------
create table public.material_movements (
  id               bigint generated always as identity primary key,
  material_id      uuid not null references public.materials (id) on delete restrict,
  kind             text not null check (kind in ('purchase', 'consumption', 'fabrication', 'order_prep', 'adjustment', 'initial_count')),
  quantity         numeric(14,4) not null check (quantity <> 0),        -- en unidades de COMPRA (+ entra, − sale)
  usage_quantity   numeric(14,4),                                       -- en unidades de USO, si aplica
  unit_cost_usd    numeric(14,6),                                       -- costo por unidad de compra al momento
  cost_usd         numeric(14,6),                                       -- costo del movimiento (positivo)
  purchase_line_id uuid references public.purchase_lines (id) on delete restrict,
  variant_id       uuid references public.product_variants (id) on delete restrict,
  packaging_type_id uuid references public.packaging_types (id) on delete set null,
  reason           text check (reason is null or length(reason) <= 300),
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  check (kind not in ('adjustment', 'consumption') or (reason is not null and length(trim(reason)) >= 3))
);
create index material_movements_material on public.material_movements (material_id, created_at desc);
create index material_movements_line on public.material_movements (purchase_line_id) where purchase_line_id is not null;
create index material_movements_variant on public.material_movements (variant_id) where variant_id is not null;
create index material_movements_ptype on public.material_movements (packaging_type_id) where packaging_type_id is not null;

create or replace function public.material_movements_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'MOVEMENT_IMMUTABLE' using errcode = '42501';
end $$;
create trigger material_movements_immutable before update or delete on public.material_movements
  for each row execute function public.material_movements_immutable();

create or replace view public.v_material_stock with (security_invoker = true) as
select m.id material_id, coalesce(sum(mm.quantity), 0) on_hand,
       case when m.yield_per_unit is null then null else round(coalesce(sum(mm.quantity), 0) * m.yield_per_unit, 3) end on_hand_usage
  from public.materials m
  left join public.material_movements mm on mm.material_id = m.id
 group by m.id, m.yield_per_unit;

-- 3. Empaques ligados a un material ---------------------------------------------------
alter table public.packaging_items add column material_id uuid references public.materials (id) on delete set null;
create index packaging_items_material on public.packaging_items (material_id) where material_id is not null;

-- Costo efectivo de cada insumo de empaque: el del material (por unidad de uso) o el escrito a mano.
create or replace view public.v_packaging_item_costs with (security_invoker = true) as
select i.id item_id, i.material_id,
       case when i.material_id is not null then vc.usage_unit_cost_usd else i.unit_cost_usd end unit_cost_usd,
       case when i.material_id is not null then (case when vc.usage_unit_cost_usd is null then 'material_pending' else 'material' end)
            when i.unit_cost_usd is null then 'pending' else 'manual' end source
  from public.packaging_items i
  left join public.v_material_costs vc on vc.material_id = i.material_id;

-- 4. Compras: impuestos y descuentos -----------------------------------------------------
alter table public.purchase_charges drop constraint if exists purchase_charges_kind_check;
alter table public.purchase_charges add constraint purchase_charges_kind_check
  check (kind in ('shipping', 'transfer_fee', 'customs', 'packaging', 'tax', 'discount', 'other'));
alter table public.purchase_lines add column line_total_usd numeric(14,2);

create or replace view public.v_purchase_totals with (security_invoker = true) as
select p.id purchase_id, p.reference, p.kind, p.status, p.currency, p.fx_cop_per_usd, p.invoice_total,
       coalesce(l.lines, 0) lines_amount,
       coalesce(c.charges_cop, 0) charges_cop, coalesce(c.charges_usd, 0) charges_usd,
       coalesce(a.adj_cop, 0) adjustments_cop, coalesce(a.adj_usd, 0) adjustments_usd,
       round(coalesce(l.lines, 0) * (case when p.currency = 'COP' then 1 else 0 end) + coalesce(a.adj_cop, 0) + coalesce(c.charges_cop, 0), 2) total_cop,
       case when p.currency = 'COP' and p.fx_cop_per_usd is null then null else round(
         (case when p.currency = 'COP' then coalesce(l.lines, 0) / p.fx_cop_per_usd else coalesce(l.lines, 0) end)
         + (case when p.fx_cop_per_usd is null then 0 else (coalesce(a.adj_cop, 0) + coalesce(c.charges_cop, 0)) / p.fx_cop_per_usd end)
         + coalesce(a.adj_usd, 0) + coalesce(c.charges_usd, 0), 6) end total_usd
  from public.purchases p
  left join (select purchase_id, sum(quantity * unit_amount) lines from public.purchase_lines group by 1) l on l.purchase_id = p.id
  left join (select purchase_id,
                    sum(case when kind = 'discount' then -amount else amount end) filter (where currency = 'COP') charges_cop,
                    sum(case when kind = 'discount' then -amount else amount end) filter (where currency = 'USD') charges_usd
               from public.purchase_charges group by 1) c on c.purchase_id = p.id
  left join (select purchase_id, sum(amount) filter (where currency = 'COP') adj_cop, sum(amount) filter (where currency = 'USD') adj_usd
               from public.purchase_adjustments group by 1) a on a.purchase_id = p.id;
revoke all on public.v_purchase_totals from anon;

-- Confirmar: reparto proporcional (o por unidades) de cargos − descuentos, redondeado a centavos
-- con resto mayor para que la suma de los renglones sea exactamente el total pagado.
create or replace function public.admin_confirm_purchase(p_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v public.purchases;
  v_fx numeric; v_lines_usd numeric; v_units numeric; v_charges_usd numeric; n integer := 0; r record;
  v_target_cents bigint; v_floor_sum bigint := 0; v_left bigint; v_cents bigint; v_unit numeric; v_alloc numeric;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v from public.purchases where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v.status = 'confirmed' then raise exception 'PURCHASE_CONFIRMED'; end if;
  if not exists (select 1 from public.purchase_lines where purchase_id = p_id) then raise exception 'PURCHASE_EMPTY'; end if;
  if (v.currency = 'COP' or exists (select 1 from public.purchase_charges where purchase_id = p_id and currency = 'COP'))
     and v.fx_cop_per_usd is null then
    raise exception 'FX_REQUIRED';
  end if;
  v_fx := v.fx_cop_per_usd;

  select coalesce(sum(quantity * unit_amount / (case when v.currency = 'COP' then v_fx else 1 end)), 0), coalesce(sum(quantity), 0)
    into v_lines_usd, v_units from public.purchase_lines where purchase_id = p_id;
  select coalesce(sum((case when kind = 'discount' then -amount else amount end) / (case when currency = 'COP' then v_fx else 1 end)), 0)
    into v_charges_usd from public.purchase_charges where purchase_id = p_id;
  if v.allocation_method = 'value' and v_lines_usd = 0 and v_charges_usd <> 0 then raise exception 'ALLOCATION_ZERO_VALUE'; end if;
  if v_lines_usd + v_charges_usd < 0 then raise exception 'PURCHASE_NEGATIVE'; end if;
  v_target_cents := round((v_lines_usd + v_charges_usd) * 100);

  -- Total exacto de cada renglón (sin redondear) y su piso en centavos.
  if to_regclass('pg_temp._alloc') is null then
    create temporary table _alloc (line_id uuid primary key, pos integer, exact numeric, floor_c bigint, frac numeric) on commit drop;
  end if;
  truncate _alloc;
  insert into _alloc
  select l.id, l.position, x.exact, floor(x.exact * 100)::bigint, x.exact * 100 - floor(x.exact * 100)
    from public.purchase_lines l
    cross join lateral (select l.quantity * l.unit_amount / (case when v.currency = 'COP' then v_fx else 1 end)
                               + case when v_charges_usd = 0 then 0
                                      when v.allocation_method = 'units' then v_charges_usd * l.quantity / v_units
                                      else v_charges_usd * (l.quantity * l.unit_amount / (case when v.currency = 'COP' then v_fx else 1 end)) / v_lines_usd end exact) x
   where l.purchase_id = p_id;
  select coalesce(sum(floor_c), 0) into v_floor_sum from _alloc;
  v_left := v_target_cents - v_floor_sum;  -- centavos que faltan repartir (0 ≤ v_left < n.º de renglones)

  for r in select a.*, l.kind, l.variant_id, l.material_id, l.quantity, l.unit_amount,
                  row_number() over (order by a.frac desc, a.pos, a.line_id) rk
             from _alloc a join public.purchase_lines l on l.id = a.line_id
            order by a.pos, a.line_id
  loop
    v_cents := r.floor_c + case when r.rk <= v_left then 1 else 0 end;
    v_unit := v_cents / 100.0 / r.quantity;
    v_alloc := v_cents / 100.0 - r.quantity * r.unit_amount / (case when v.currency = 'COP' then v_fx else 1 end);
    update public.purchase_lines set line_total_usd = v_cents / 100.0, allocated_usd = round(v_alloc, 6), unit_cost_usd = round(v_unit, 6)
     where id = r.line_id;
    if r.kind = 'product' then
      insert into public.variant_costs (variant_id, supplier_id, original_currency, original_amount, fx_cop_per_usd,
                                        intl_shipping_cents, is_current, notes, created_by, source, purchase_line_id, breakdown)
      values (r.variant_id, v.supplier_id, v.currency, r.unit_amount, case when v.currency = 'COP' then v_fx end,
              round(v_alloc / r.quantity * 100)::integer, true,
              format('Compra %s del %s', v.reference, to_char(v.purchased_at, 'DD-MM-YYYY')), (select auth.uid()), 'purchase', r.line_id,
              jsonb_build_object('purchase_id', p_id, 'reference', v.reference, 'fx', v_fx, 'allocation', v.allocation_method,
                                 'line_total_usd', v_cents / 100.0, 'allocated_usd', round(v_alloc, 6), 'quantity', r.quantity));
    else
      insert into public.material_costs (material_id, purchase_line_id, unit_cost_usd, source, notes, created_by)
      values (r.material_id, r.line_id, round(v_unit, 6), 'purchase', format('Compra %s', v.reference), (select auth.uid()));
      insert into public.material_movements (material_id, kind, quantity, unit_cost_usd, cost_usd, purchase_line_id, reason, created_by)
      values (r.material_id, 'purchase', r.quantity, round(v_unit, 6), v_cents / 100.0, r.line_id, format('Compra %s', v.reference), (select auth.uid()));
    end if;
    n := n + 1;
  end loop;

  update public.purchases set status = 'confirmed', confirmed_at = now(), confirmed_by = (select auth.uid()) where id = p_id;
  return n;
end $$;

-- 5. Consumo ----------------------------------------------------------------------------
-- Descuenta p_usage unidades de USO de un material. Devuelve el costo del consumo (USD).
create or replace function public._consume_material(p_material uuid, p_usage numeric, p_kind text, p_reason text,
                                                    p_variant uuid default null, p_ptype uuid default null)
returns numeric language plpgsql security definer set search_path = '' as $$
declare m public.materials; v_cost numeric; v_stock numeric; v_qty numeric;
begin
  select * into m from public.materials where id = p_material for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if m.category = 'tools' then raise exception 'MATERIAL_IS_TOOL: %', m.name using errcode = 'P0001'; end if;
  if m.yield_per_unit is null then raise exception 'MATERIAL_YIELD_PENDING: %', m.name using errcode = 'P0001'; end if;
  select unit_cost_usd into v_cost from public.material_costs where material_id = p_material and is_current;
  if v_cost is null then raise exception 'MATERIAL_WITHOUT_COST: %', m.name using errcode = 'P0001'; end if;
  v_qty := p_usage / m.yield_per_unit;
  select coalesce(sum(quantity), 0) into v_stock from public.material_movements where material_id = p_material;
  if v_stock - v_qty < -0.00005 then raise exception 'MATERIAL_SHORT: %', m.name using errcode = 'P0001'; end if;
  insert into public.material_movements (material_id, kind, quantity, usage_quantity, unit_cost_usd, cost_usd, variant_id, packaging_type_id, reason, created_by)
  values (p_material, p_kind, -round(v_qty, 4), p_usage, v_cost, round(v_qty * v_cost, 6), p_variant, p_ptype, p_reason, (select auth.uid()));
  return round(v_qty * v_cost, 6);
end $$;

create or replace function public.admin_consume_material(p_material uuid, p_usage numeric, p_reason text)
returns numeric language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_usage is null or p_usage <= 0 or p_usage > 1000000 then raise exception 'INVALID_QUANTITY'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'REASON_REQUIRED'; end if;
  return public._consume_material(p_material, p_usage, 'consumption', trim(p_reason));
end $$;

-- Ajuste de existencias (conteo físico, pérdida…), en unidades de COMPRA.
create or replace function public.admin_adjust_material_stock(p_material uuid, p_delta numeric, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_stock numeric;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 100000 then raise exception 'INVALID_QUANTITY'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'REASON_REQUIRED'; end if;
  perform 1 from public.materials where id = p_material for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select coalesce(sum(quantity), 0) into v_stock from public.material_movements where material_id = p_material;
  if v_stock + p_delta < 0 then raise exception 'MATERIAL_SHORT' using errcode = 'P0001'; end if;
  insert into public.material_movements (material_id, kind, quantity, reason, created_by)
  values (p_material, 'adjustment', p_delta, trim(p_reason), (select auth.uid()));
end $$;

-- Fabricar p_qty piezas con su receta: descuenta materiales y suma la pieza al inventario.
create or replace function public.admin_fabricate(p_variant uuid, p_qty integer)
returns numeric language plpgsql security definer set search_path = '' as $$
declare r record; v_total numeric := 0; v_after integer; v_sku text; v_cost_id uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 500 then raise exception 'INVALID_QUANTITY'; end if;
  select sku into v_sku from public.product_variants where id = p_variant;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not exists (select 1 from public.recipe_items where variant_id = p_variant) then raise exception 'RECIPE_EMPTY'; end if;
  for r in select material_id, quantity from public.recipe_items where variant_id = p_variant order by material_id loop
    v_total := v_total + public._consume_material(r.material_id, r.quantity * p_qty, 'fabrication', format('Fabricación de %s × %s', p_qty, v_sku), p_variant);
  end loop;
  select id into v_cost_id from public.variant_costs where variant_id = p_variant and is_current;
  insert into public.inventory_levels (variant_id, on_hand) values (p_variant, 0) on conflict (variant_id) do nothing;
  update public.inventory_levels set on_hand = on_hand + p_qty, updated_at = now() where variant_id = p_variant returning on_hand into v_after;
  insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, reason, variant_cost_id, created_by)
  values (p_variant, 'restock', p_qty, v_after, format('Fabricadas %s (materiales US$%s)', p_qty, to_char(round(v_total, 2), 'FM999990.00')), v_cost_id, (select auth.uid()));
  return round(v_total, 6);
end $$;

-- Preparar p_qty pedidos con un tipo de empaque: descuenta los insumos ligados a un material.
create or replace function public.admin_prepare_orders(p_type uuid, p_qty integer, p_reason text default null)
returns numeric language plpgsql security definer set search_path = '' as $$
declare r record; v_total numeric := 0; v_name text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 500 then raise exception 'INVALID_QUANTITY'; end if;
  select name into v_name from public.packaging_types where id = p_type;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not exists (select 1 from public.packaging_type_items t join public.packaging_items i on i.id = t.item_id
                  where t.packaging_type_id = p_type and i.material_id is not null) then
    raise exception 'PACKAGING_NO_MATERIALS' using errcode = 'P0001';
  end if;
  for r in select i.material_id, t.quantity from public.packaging_type_items t join public.packaging_items i on i.id = t.item_id
            where t.packaging_type_id = p_type and i.material_id is not null order by i.material_id loop
    v_total := v_total + public._consume_material(r.material_id, r.quantity * p_qty, 'order_prep',
                 coalesce(nullif(trim(p_reason), ''), format('%s pedido(s) con %s', p_qty, v_name)), null, p_type);
  end loop;
  return round(v_total, 6);
end $$;

-- 6. Recetas: costo por unidad de USO; sin herramientas ni rendimientos pendientes ----------------
create or replace function public.admin_save_recipe(p_variant uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rate integer; v_mat numeric := 0; v_waste numeric; v_labor numeric; v_total numeric; v_item jsonb; v_missing text;
  v_minutes numeric := coalesce((p ->> 'labor_minutes')::numeric, 0);
  v_wpct numeric := coalesce((p ->> 'waste_pct')::numeric, 0);
  v_adj integer := coalesce((p ->> 'adjustment_cents')::integer, 0);
  v_items jsonb := '[]'::jsonb; v_id uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not exists (select 1 from public.product_variants where id = p_variant) then raise exception 'NOT_FOUND'; end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) = 0 then raise exception 'RECIPE_EMPTY'; end if;

  insert into public.fabrication_recipes (variant_id, labor_minutes, labor_rate_cents_per_hour, waste_pct, adjustment_cents, adjustment_note, updated_by, updated_at)
  values (p_variant, v_minutes, nullif(p ->> 'labor_rate_cents_per_hour', '')::integer, v_wpct, v_adj, nullif(trim(p ->> 'adjustment_note'), ''), (select auth.uid()), now())
  on conflict (variant_id) do update set labor_minutes = excluded.labor_minutes, labor_rate_cents_per_hour = excluded.labor_rate_cents_per_hour,
    waste_pct = excluded.waste_pct, adjustment_cents = excluded.adjustment_cents, adjustment_note = excluded.adjustment_note,
    updated_by = excluded.updated_by, updated_at = now();
  delete from public.recipe_items where variant_id = p_variant;
  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    insert into public.recipe_items (variant_id, material_id, quantity)
    values (p_variant, (v_item ->> 'material_id')::uuid, (v_item ->> 'quantity')::numeric);
  end loop;

  select string_agg(m.name, ', ') into v_missing
    from public.recipe_items i join public.materials m on m.id = i.material_id
   where i.variant_id = p_variant and m.category = 'tools';
  if v_missing is not null then raise exception 'MATERIAL_IS_TOOL: %', v_missing; end if;
  select string_agg(m.name, ', ') into v_missing
    from public.recipe_items i join public.materials m on m.id = i.material_id
   where i.variant_id = p_variant and m.yield_per_unit is null;
  if v_missing is not null then raise exception 'MATERIAL_YIELD_PENDING: %', v_missing; end if;
  select string_agg(m.name, ', ') into v_missing
    from public.recipe_items i join public.materials m on m.id = i.material_id
    left join public.material_costs c on c.material_id = i.material_id and c.is_current
   where i.variant_id = p_variant and c.id is null;
  if v_missing is not null then raise exception 'MATERIAL_WITHOUT_COST: %', v_missing; end if;

  select coalesce(sum(i.quantity * c.unit_cost_usd / m.yield_per_unit), 0),
         coalesce(jsonb_agg(jsonb_build_object('material', m.name, 'unit', m.unit, 'quantity', i.quantity,
                                               'unit_cost_usd', round(c.unit_cost_usd / m.yield_per_unit, 6), 'yield', m.yield_per_unit,
                                               'material_cost_id', c.id) order by m.name), '[]'::jsonb)
    into v_mat, v_items
    from public.recipe_items i join public.materials m on m.id = i.material_id
    join public.material_costs c on c.material_id = i.material_id and c.is_current
   where i.variant_id = p_variant;

  v_rate := coalesce(nullif(p ->> 'labor_rate_cents_per_hour', '')::integer, (select labor_rate_cents_per_hour from public.business_settings where id = 1));
  if v_minutes > 0 and v_rate is null then raise exception 'LABOR_RATE_MISSING'; end if;
  v_waste := v_mat * v_wpct / 100;
  v_labor := v_minutes / 60 * coalesce(v_rate, 0) / 100;
  v_total := greatest(v_mat + v_waste + v_labor + v_adj / 100.0, 0);

  insert into public.variant_costs (variant_id, original_currency, original_amount, is_current, notes, created_by, source, breakdown)
  values (p_variant, 'USD', round(v_total, 2), true, 'Costo de fabricación (receta)', (select auth.uid()), 'fabrication',
          jsonb_build_object('materials', v_items, 'materials_usd', round(v_mat, 4), 'waste_pct', v_wpct, 'waste_usd', round(v_waste, 4),
                             'labor_minutes', v_minutes, 'labor_rate_cents_per_hour', v_rate, 'labor_usd', round(v_labor, 4),
                             'adjustment_cents', v_adj, 'adjustment_note', nullif(trim(p ->> 'adjustment_note'), '')))
  returning id into v_id;
  return jsonb_build_object('cost_id', v_id, 'total_usd', round(v_total, 2));
end $$;

-- 7. Seguridad -----------------------------------------------------------------------------
alter table public.material_movements enable row level security;
create policy "admin read material_movements" on public.material_movements for select to authenticated using ((select public.is_admin()));
revoke all on public.material_movements from anon, authenticated;
grant select on public.material_movements to authenticated;
create trigger material_movements_audit after insert on public.material_movements for each row execute function public.audit_row();
revoke all on public.v_material_costs, public.v_material_stock, public.v_packaging_item_costs from anon;

do $$
declare f text;
begin
  foreach f in array array['admin_confirm_purchase(uuid)', 'admin_consume_material(uuid, numeric, text)',
                           'admin_adjust_material_stock(uuid, numeric, text)', 'admin_fabricate(uuid, integer)',
                           'admin_prepare_orders(uuid, integer, text)', 'admin_save_recipe(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  revoke all on function public._consume_material(uuid, numeric, text, text, uuid, uuid) from public, anon, authenticated;
  revoke all on function public.material_movements_immutable() from public, anon, authenticated;
  revoke all on function public.materials_default_yield() from public, anon, authenticated;
end $$;

-- 8. Existencias iniciales de lo ya comprado a D'Lujo (materiales activos, compras confirmadas) --------
insert into public.material_movements (material_id, kind, quantity, unit_cost_usd, cost_usd, purchase_line_id, reason)
select l.material_id, 'purchase', l.quantity, l.unit_cost_usd, round(l.quantity * l.unit_cost_usd, 6), l.id, format('Compra %s', p.reference)
  from public.purchase_lines l
  join public.purchases p on p.id = l.purchase_id and p.status = 'confirmed'
  join public.materials m on m.id = l.material_id and m.is_active
 where l.kind = 'material' and l.unit_cost_usd is not null
   and not exists (select 1 from public.material_movements x where x.purchase_line_id = l.id);
