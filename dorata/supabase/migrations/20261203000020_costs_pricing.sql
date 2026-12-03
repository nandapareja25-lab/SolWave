-- ============================================================================
-- Fase 2 · Costos, precios y rentabilidad.
--  * Compras (facturas del proveedor) con la tasa REAL de cada compra y reparto de los gastos de traerla
--    (envío, comisión de transferencia, aduana…) entre las piezas. Al confirmarla queda CONGELADA.
--  * Materiales e insumos (balines, neopreno, herrajes) con historial de costo.
--  * Recetas de fabricación de pulseras: materiales + tiempo de trabajo + desperdicio + ajustes.
--  * Historial de costos INMUTABLE: nunca se edita ni se borra; un costo nuevo reemplaza al vigente.
--  * Márgenes: mínimo ≤ competitivo ≤ recomendado ≤ premium. Precio mínimo = el más bajo sin perder.
--  * Referencias de mercado de EE. UU. con enlace, fecha y CLASE DE MATERIAL. El oro sólido, el chapado y
--    el vermeil nunca cuentan como comparables del oro laminado (lo impide la base).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Parámetros
-- ---------------------------------------------------------------------------
alter table public.business_settings
  add column competitive_margin_pct numeric(5,2) check (competitive_margin_pct is null or competitive_margin_pct between 0 and 95),
  add column labor_rate_cents_per_hour integer check (labor_rate_cents_per_hour is null or labor_rate_cents_per_hour between 0 and 100000),
  add column market_freshness_days integer not null default 180 check (market_freshness_days between 7 and 730),
  add column market_min_refs integer not null default 3 check (market_min_refs between 1 and 20);

alter table public.business_settings drop constraint if exists margins_ordered;
alter table public.business_settings add constraint margins_ordered check (
  (minimum_margin_pct is null or competitive_margin_pct is null or minimum_margin_pct <= competitive_margin_pct)
  and (competitive_margin_pct is null or target_margin_pct is null or competitive_margin_pct <= target_margin_pct)
  and (minimum_margin_pct is null or target_margin_pct is null or minimum_margin_pct <= target_margin_pct)
  and (target_margin_pct is null or premium_margin_pct is null or target_margin_pct <= premium_margin_pct)
);

-- ---------------------------------------------------------------------------
-- 2. Compras
-- ---------------------------------------------------------------------------
create table public.purchases (
  id                uuid primary key default gen_random_uuid(),
  supplier_id       uuid references public.suppliers (id) on delete restrict,
  reference         text not null check (length(trim(reference)) between 1 and 60),  -- n.º de factura
  purchased_at      date not null,
  currency          char(3) not null default 'COP' check (currency in ('COP', 'USD')),
  fx_cop_per_usd    numeric(12,4) check (fx_cop_per_usd is null or fx_cop_per_usd > 0), -- tasa REAL de esta compra
  fx_note           text check (fx_note is null or length(fx_note) <= 200),             -- cómo se obtuvo la tasa
  allocation_method text not null default 'value' check (allocation_method in ('value', 'units')),
  status            text not null default 'draft' check (status in ('draft', 'confirmed')),
  notes             text check (notes is null or length(notes) <= 1000),
  confirmed_at      timestamptz,
  confirmed_by      uuid references auth.users (id),
  created_by        uuid references auth.users (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (status = 'draft' or (confirmed_at is not null and (currency = 'USD' or fx_cop_per_usd is not null)))
);
create unique index purchases_supplier_reference on public.purchases (coalesce(supplier_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(reference));

create table public.materials (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 2 and 120),
  unit       text not null default 'unidad' check (unit in ('unidad', 'par', 'cm', 'm', 'g')),
  reference  text check (reference is null or length(reference) <= 60),       -- ref. del proveedor
  supplier_id uuid references public.suppliers (id) on delete set null,
  notes      text check (notes is null or length(notes) <= 500),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index materials_name on public.materials (lower(name));

create table public.purchase_lines (
  id            uuid primary key default gen_random_uuid(),
  purchase_id   uuid not null references public.purchases (id) on delete cascade,
  kind          text not null check (kind in ('product', 'material')),
  variant_id    uuid references public.product_variants (id) on delete restrict,
  material_id   uuid references public.materials (id) on delete restrict,
  description   text not null check (length(trim(description)) between 1 and 200),
  quantity      numeric(12,3) not null check (quantity > 0),
  unit_amount   numeric(14,2) not null check (unit_amount >= 0),             -- en la moneda de la compra
  position      integer not null default 0,
  -- se llenan al confirmar (dólares, con decimales para no perder centavos en insumos baratos)
  allocated_usd numeric(14,6),
  unit_cost_usd numeric(14,6),
  check ((kind = 'product' and variant_id is not null and material_id is null)
      or (kind = 'material' and material_id is not null and variant_id is null))
);
create index purchase_lines_purchase on public.purchase_lines (purchase_id, position);
create index purchase_lines_variant on public.purchase_lines (variant_id) where variant_id is not null;
create index purchase_lines_material on public.purchase_lines (material_id) where material_id is not null;

create table public.purchase_charges (
  id          uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  kind        text not null check (kind in ('shipping', 'transfer_fee', 'customs', 'packaging', 'other')),
  description text check (description is null or length(description) <= 200),
  currency    char(3) not null check (currency in ('COP', 'USD')),
  amount      numeric(14,2) not null check (amount > 0)
);
create index purchase_charges_purchase on public.purchase_charges (purchase_id);

-- Historial de costo de materiales (por unidad de medida, en dólares).
create table public.material_costs (
  id               uuid primary key default gen_random_uuid(),
  material_id      uuid not null references public.materials (id) on delete restrict,
  purchase_line_id uuid references public.purchase_lines (id) on delete restrict,
  unit_cost_usd    numeric(14,6) not null check (unit_cost_usd >= 0),
  source           text not null check (source in ('purchase', 'adjustment')),
  notes            text check (notes is null or length(notes) <= 300),
  is_current       boolean not null default true,
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now()
);
create unique index material_costs_one_current on public.material_costs (material_id) where is_current;

create or replace function public.material_costs_rotate_current()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_current then
    update public.material_costs set is_current = false
     where material_id = new.material_id and is_current and id <> new.id;
  end if;
  return new;
end $$;
-- Corre con permisos propios: la API no puede editar costos, pero sí cerrar el vigente al agregar uno nuevo.
alter function public.variant_costs_rotate_current() security definer;
create trigger material_costs_rotate before insert on public.material_costs
  for each row when (new.is_current) execute function public.material_costs_rotate_current();

-- Costos de piezas: de dónde salió cada costo y su desglose.
alter table public.variant_costs
  add column source text not null default 'manual' check (source in ('manual', 'legacy', 'purchase', 'fabrication', 'adjustment')),
  add column purchase_line_id uuid references public.purchase_lines (id) on delete restrict,
  add column breakdown jsonb;
update public.variant_costs set source = 'legacy' where notes like 'Factura DLJ-1202%';

-- ---------------------------------------------------------------------------
-- 3. Historial inmutable
-- ---------------------------------------------------------------------------
-- Costos: solo se permite que un costo vigente deje de serlo. Se borra únicamente si la pieza ya no existe.
create or replace function public.costs_immutable()
returns trigger language plpgsql set search_path = '' as $$
declare v_parent_gone boolean;
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'variant_costs' then
      v_parent_gone := not exists (select 1 from public.product_variants where id = old.variant_id);
    else
      v_parent_gone := not exists (select 1 from public.materials where id = old.material_id);
    end if;
    if v_parent_gone then return old; end if;
    raise exception 'COST_HISTORY_IMMUTABLE' using errcode = '42501';
  end if;
  if old.is_current and not new.is_current
     -- (las columnas calculadas aún no tienen valor en NEW dentro de un disparador BEFORE)
     and (to_jsonb(new) - array['is_current', 'product_cost_usd_cents', 'total_unit_cost_cents'])
       = (to_jsonb(old) - array['is_current', 'product_cost_usd_cents', 'total_unit_cost_cents']) then
    return new;
  end if;
  raise exception 'COST_HISTORY_IMMUTABLE' using errcode = '42501';
end $$;
create trigger variant_costs_immutable before update or delete on public.variant_costs
  for each row execute function public.costs_immutable();
create trigger material_costs_immutable before update or delete on public.material_costs
  for each row execute function public.costs_immutable();

-- Compras confirmadas: congeladas (cabecera, líneas y gastos).
create or replace function public.purchases_lock()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'confirmed' then raise exception 'PURCHASE_CONFIRMED' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
create trigger purchases_lock before update or delete on public.purchases
  for each row execute function public.purchases_lock();

create or replace function public.purchase_children_lock()
returns trigger language plpgsql set search_path = '' as $$
declare v_status text;
begin
  select status into v_status from public.purchases where id = coalesce(new.purchase_id, old.purchase_id);
  -- al confirmar, la función de confirmación escribe el reparto ANTES de cambiar el estado
  if v_status = 'confirmed' then raise exception 'PURCHASE_CONFIRMED' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
create trigger purchase_lines_lock before insert or update or delete on public.purchase_lines
  for each row execute function public.purchase_children_lock();
create trigger purchase_charges_lock before insert or update or delete on public.purchase_charges
  for each row execute function public.purchase_children_lock();

-- La tasa ya no se aplica "a todo lo pendiente": cada compra lleva la suya.
drop function if exists public.admin_apply_fx_to_pending(numeric);

-- ---------------------------------------------------------------------------
-- 4. Recetas de fabricación (pulseras)
-- ---------------------------------------------------------------------------
create table public.fabrication_recipes (
  variant_id        uuid primary key references public.product_variants (id) on delete cascade,
  labor_minutes     numeric(8,2) not null default 0 check (labor_minutes between 0 and 6000),
  labor_rate_cents_per_hour integer check (labor_rate_cents_per_hour is null or labor_rate_cents_per_hour between 0 and 100000),
  waste_pct         numeric(5,2) not null default 0 check (waste_pct between 0 and 100),
  adjustment_cents  integer not null default 0 check (adjustment_cents between -100000 and 100000),
  adjustment_note   text check (adjustment_note is null or length(adjustment_note) <= 200),
  updated_by        uuid references auth.users (id),
  updated_at        timestamptz not null default now(),
  check (adjustment_cents = 0 or (adjustment_note is not null and length(trim(adjustment_note)) >= 3))
);
create table public.recipe_items (
  variant_id  uuid not null references public.fabrication_recipes (variant_id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete restrict,
  quantity    numeric(10,3) not null check (quantity > 0),
  primary key (variant_id, material_id)
);
create index recipe_items_material on public.recipe_items (material_id);

-- ---------------------------------------------------------------------------
-- 5. Mercado y recomendaciones
-- ---------------------------------------------------------------------------
alter table public.market_references
  add column category_id uuid references public.categories (id) on delete set null,
  add column material_class text not null default 'other'
    check (material_class in ('oro_laminado', 'gold_filled', 'gold_plated', 'vermeil', 'solid_gold', 'other')),
  add column is_comparable boolean not null default false,
  add column source_note text check (source_note is null or length(source_note) <= 300);
alter table public.market_references drop constraint if exists market_references_check;
alter table public.market_references
  add constraint market_references_target check (pricing_segment_id is not null or product_id is not null or category_id is not null),
  add constraint market_references_url check (url is not null and url ~ '^https?://[^ ]+$' and length(url) <= 600),
  add constraint market_references_competitor check (length(trim(competitor_name)) between 2 and 120),
  -- Nunca igualar el oro laminado con oro sólido, chapado o vermeil.
  add constraint market_references_comparable check (not is_comparable or material_class in ('oro_laminado', 'gold_filled'));
create index market_references_category on public.market_references (category_id, observed_at desc);
create index market_references_product on public.market_references (product_id, observed_at desc) where product_id is not null;

alter table public.price_recommendations
  add column variant_cost_id uuid references public.variant_costs (id) on delete set null,
  add column competitive_price_cents public.cents,
  add column market_backed boolean not null default false,
  add column market_refs integer not null default 0;
create index price_recommendations_variant on public.price_recommendations (variant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. Seguridad: RLS (solo administración) y auditoría
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['purchases', 'purchase_lines', 'purchase_charges', 'materials', 'material_costs',
                           'fabrication_recipes', 'recipe_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy "admin all %1$s" on public.%1$I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
  foreach t in array array['purchases', 'materials', 'material_costs', 'fabrication_recipes', 'market_references', 'price_recommendations'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
  end loop;
  foreach t in array array['purchases', 'materials'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated', t);
  end loop;
end $$;
-- Historial: nadie (ni la API) borra ni edita costos directamente; solo funciones de abajo.
revoke update, delete on public.variant_costs, public.material_costs from authenticated;

-- ---------------------------------------------------------------------------
-- 7. Funciones del panel
-- ---------------------------------------------------------------------------
-- Guarda una compra en borrador (cabecera + líneas + gastos, reemplazando las anteriores).
create or replace function public.admin_save_purchase(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_line jsonb; v_ch jsonb; v_pos integer := 0;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_id is null then
    insert into public.purchases (supplier_id, reference, purchased_at, currency, fx_cop_per_usd, fx_note, allocation_method, notes, created_by)
    values (nullif(p ->> 'supplier_id', '')::uuid, trim(p ->> 'reference'), (p ->> 'purchased_at')::date,
            coalesce(p ->> 'currency', 'COP'), nullif(p ->> 'fx_cop_per_usd', '')::numeric, nullif(trim(p ->> 'fx_note'), ''),
            coalesce(p ->> 'allocation_method', 'value'), nullif(trim(p ->> 'notes'), ''), (select auth.uid()))
    returning id into v_id;
  else
    update public.purchases set supplier_id = nullif(p ->> 'supplier_id', '')::uuid, reference = trim(p ->> 'reference'),
      purchased_at = (p ->> 'purchased_at')::date, currency = coalesce(p ->> 'currency', 'COP'),
      fx_cop_per_usd = nullif(p ->> 'fx_cop_per_usd', '')::numeric, fx_note = nullif(trim(p ->> 'fx_note'), ''),
      allocation_method = coalesce(p ->> 'allocation_method', 'value'), notes = nullif(trim(p ->> 'notes'), '')
    where id = v_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
  if p ? 'lines' then
    delete from public.purchase_lines where purchase_id = v_id;
    for v_line in select * from jsonb_array_elements(p -> 'lines') loop
      insert into public.purchase_lines (purchase_id, kind, variant_id, material_id, description, quantity, unit_amount, position)
      values (v_id, v_line ->> 'kind', nullif(v_line ->> 'variant_id', '')::uuid, nullif(v_line ->> 'material_id', '')::uuid,
              trim(v_line ->> 'description'), (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_amount')::numeric, v_pos);
      v_pos := v_pos + 1;
    end loop;
  end if;
  if p ? 'charges' then
    delete from public.purchase_charges where purchase_id = v_id;
    for v_ch in select * from jsonb_array_elements(p -> 'charges') loop
      insert into public.purchase_charges (purchase_id, kind, description, currency, amount)
      values (v_id, v_ch ->> 'kind', nullif(trim(v_ch ->> 'description'), ''), v_ch ->> 'currency', (v_ch ->> 'amount')::numeric);
    end loop;
  end if;
  return v_id;
end $$;

-- Confirma la compra: reparte los gastos, calcula el costo por unidad en dólares y registra los costos vigentes.
-- Desde aquí la compra queda congelada.
create or replace function public.admin_confirm_purchase(p_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v public.purchases;
  v_fx numeric; v_lines_usd numeric; v_units numeric; v_charges_usd numeric; n integer := 0; r record;
  v_line_usd numeric; v_alloc numeric; v_unit numeric;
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
  select coalesce(sum(amount / (case when currency = 'COP' then v_fx else 1 end)), 0)
    into v_charges_usd from public.purchase_charges where purchase_id = p_id;
  if v.allocation_method = 'value' and v_lines_usd = 0 and v_charges_usd > 0 then raise exception 'ALLOCATION_ZERO_VALUE'; end if;

  for r in select * from public.purchase_lines where purchase_id = p_id order by position loop
    v_line_usd := r.quantity * r.unit_amount / (case when v.currency = 'COP' then v_fx else 1 end);
    v_alloc := case when v_charges_usd = 0 then 0
                    when v.allocation_method = 'units' then v_charges_usd * r.quantity / v_units
                    else v_charges_usd * v_line_usd / v_lines_usd end;
    v_unit := (v_line_usd + v_alloc) / r.quantity;
    update public.purchase_lines set allocated_usd = round(v_alloc, 6), unit_cost_usd = round(v_unit, 6) where id = r.id;
    if r.kind = 'product' then
      insert into public.variant_costs (variant_id, supplier_id, original_currency, original_amount, fx_cop_per_usd,
                                        intl_shipping_cents, is_current, notes, created_by, source, purchase_line_id, breakdown)
      values (r.variant_id, v.supplier_id, v.currency, r.unit_amount, case when v.currency = 'COP' then v_fx end,
              round(v_alloc / r.quantity * 100)::integer, true,
              format('Compra %s del %s', v.reference, to_char(v.purchased_at, 'DD-MM-YYYY')), (select auth.uid()), 'purchase', r.id,
              jsonb_build_object('purchase_id', p_id, 'reference', v.reference, 'fx', v_fx, 'allocation', v.allocation_method,
                                 'line_usd', round(v_line_usd, 6), 'allocated_usd', round(v_alloc, 6), 'quantity', r.quantity));
    else
      insert into public.material_costs (material_id, purchase_line_id, unit_cost_usd, source, notes, created_by)
      values (r.material_id, r.id, round(v_unit, 6), 'purchase', format('Compra %s', v.reference), (select auth.uid()));
    end if;
    n := n + 1;
  end loop;

  update public.purchases set status = 'confirmed', confirmed_at = now(), confirmed_by = (select auth.uid()) where id = p_id;
  return n;
end $$;

create or replace function public.admin_delete_purchase(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  delete from public.purchases where id = p_id; -- el bloqueo impide borrar una compra confirmada
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

-- Corrección de un costo (pieza o material) sin tocar el historial: agrega un costo nuevo con su motivo.
create or replace function public.admin_adjust_cost(p_kind text, p_id uuid, p_amount_usd numeric, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_new uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_amount_usd is null or p_amount_usd < 0 or p_amount_usd > 100000 then raise exception 'INVALID_AMOUNT'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'REASON_REQUIRED'; end if;
  if p_kind = 'variant' then
    insert into public.variant_costs (variant_id, original_currency, original_amount, is_current, notes, created_by, source)
    values (p_id, 'USD', round(p_amount_usd, 2), true, 'Corrección: ' || trim(p_reason), (select auth.uid()), 'adjustment')
    returning id into v_new;
  elsif p_kind = 'material' then
    insert into public.material_costs (material_id, unit_cost_usd, source, notes, created_by)
    values (p_id, round(p_amount_usd, 6), 'adjustment', 'Corrección: ' || trim(p_reason), (select auth.uid()))
    returning id into v_new;
  else
    raise exception 'INVALID_KIND';
  end if;
  return v_new;
end $$;

-- Guarda la receta de una pulsera y registra su costo de fabricación como costo vigente.
create or replace function public.admin_save_recipe(p_variant uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rate integer; v_mat numeric := 0; v_waste numeric; v_labor numeric; v_total numeric; v_item jsonb; v_missing text;
  v_minutes numeric := coalesce((p ->> 'labor_minutes')::numeric, 0);
  v_wpct numeric := coalesce((p ->> 'waste_pct')::numeric, 0);
  v_adj integer := coalesce((p ->> 'adjustment_cents')::integer, 0);
  v_items jsonb := '[]'::jsonb;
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
    left join public.material_costs c on c.material_id = i.material_id and c.is_current
   where i.variant_id = p_variant and c.id is null;
  if v_missing is not null then raise exception 'MATERIAL_WITHOUT_COST: %', v_missing; end if;

  select coalesce(sum(i.quantity * c.unit_cost_usd), 0),
         coalesce(jsonb_agg(jsonb_build_object('material', m.name, 'unit', m.unit, 'quantity', i.quantity, 'unit_cost_usd', c.unit_cost_usd,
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
          jsonb_build_object('items', v_items, 'materials_usd', round(v_mat, 6), 'waste_pct', v_wpct, 'waste_usd', round(v_waste, 6),
                             'labor_minutes', v_minutes, 'labor_rate_cents_per_hour', v_rate, 'labor_usd', round(v_labor, 6),
                             'adjustment_cents', v_adj, 'adjustment_note', nullif(trim(p ->> 'adjustment_note'), '')));
  return jsonb_build_object('materials_usd', round(v_mat, 4), 'waste_usd', round(v_waste, 4), 'labor_usd', round(v_labor, 4),
                            'adjustment_usd', v_adj / 100.0, 'total_usd', round(v_total, 2));
end $$;

-- Registra una recomendación de precio (snapshot) y, si la dueña lo pide, aplica el precio a la pieza.
-- Nunca cambia un precio sin p_apply_cents explícito.
create or replace function public.admin_record_price(p_variant uuid, p jsonb, p_apply_cents integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_cost uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select id into v_cost from public.variant_costs where variant_id = p_variant and is_current;
  if v_cost is null then raise exception 'COST_REQUIRED'; end if;
  if p_apply_cents is not null and (p_apply_cents < 100 or p_apply_cents > 10000000) then raise exception 'INVALID_PRICE'; end if;
  insert into public.price_recommendations (variant_id, variant_cost_id, inputs, total_cost_cents, minimum_price_cents,
      competitive_price_cents, recommended_price_cents, premium_price_cents, market_backed, market_refs,
      applied_price_cents, applied_at, created_by)
  values (p_variant, v_cost, coalesce(p -> 'inputs', '{}'::jsonb), (p ->> 'total_cost_cents')::integer, (p ->> 'minimum_price_cents')::integer,
      nullif(p ->> 'competitive_price_cents', '')::integer, (p ->> 'recommended_price_cents')::integer, (p ->> 'premium_price_cents')::integer,
      coalesce((p ->> 'market_backed')::boolean, false), coalesce((p ->> 'market_refs')::integer, 0),
      p_apply_cents, case when p_apply_cents is not null then now() end, (select auth.uid()))
  returning id into v_id;
  if p_apply_cents is not null then
    update public.product_variants set price_cents = p_apply_cents,
      compare_at_cents = case when compare_at_cents is not null and compare_at_cents <= p_apply_cents then null else compare_at_cents end
     where id = p_variant;
  end if;
  return v_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array['admin_save_purchase(jsonb)', 'admin_confirm_purchase(uuid)', 'admin_delete_purchase(uuid)',
                           'admin_adjust_cost(text, uuid, numeric, text)', 'admin_save_recipe(uuid, jsonb)',
                           'admin_record_price(uuid, jsonb, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['costs_immutable()', 'purchases_lock()', 'purchase_children_lock()', 'material_costs_rotate_current()', 'variant_costs_rotate_current()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 8. La factura DLJ-1202 ya cargada pasa a ser la primera compra (en borrador: falta la tasa real).
-- ---------------------------------------------------------------------------
do $$
declare v_sup uuid; v_pid uuid;
begin
  select id into v_sup from public.suppliers where name = 'DLUJO Joyería S.A.S.';
  if v_sup is null or not exists (select 1 from public.variant_costs where source = 'legacy') then return; end if;
  insert into public.purchases (supplier_id, reference, purchased_at, currency, notes)
  values (v_sup, 'DLJ-1202', date '2026-11-25', 'COP',
          'Piezas terminadas de la factura (con IVA 19% y 50% de descuento). Los insumos (balines, neoprenos, herrajes) se agregan como materiales.')
  returning id into v_pid;
  insert into public.purchase_lines (purchase_id, kind, variant_id, description, quantity, unit_amount, position)
  select v_pid, 'product', c.variant_id, coalesce(t.name, pv.sku),
         coalesce((select sum(m.quantity_delta) from public.inventory_movements m where m.variant_id = c.variant_id and m.type = 'initial_count'), 1),
         c.original_amount, row_number() over (order by pv.sku)
    from public.variant_costs c
    join public.product_variants pv on pv.id = c.variant_id
    left join public.product_translations t on t.product_id = pv.product_id and t.locale = 'es'
   where c.source = 'legacy' and c.is_current;
end $$;
