-- ============================================================================
-- F2.6 · Compra real D'Lujo, conjuntos por componentes, empaques, publicidad y ganancia por pieza.
--  * SKU = referencia original del proveedor (6401, 6403-7358…). Es única POR PROVEEDOR; además cada
--    variante tiene un código interno único (P00001…) que nunca choca con otro proveedor.
--  * Conjuntos de 2 o 3 piezas: kit_components guarda qué piezas lo forman. Armar un conjunto descuenta
--    cada componente del inventario y su costo pasa completo al conjunto (sin duplicar costo ni stock).
--  * Ajustes de compra: devolución, diferencia del cambio, material no utilizado y redondeo de factura.
--    No se reparten entre las piezas; sirven para que la inversión total cuadre peso a peso.
--  * Empaques: insumos con costo (pendiente = NULL, nunca 0) y tipos de empaque asignables por producto.
--  * Publicidad: % general SIN definir (NULL) + registro del gasto real por campaña.
--  * Reserva de garantía (5 %) y descuento de lanzamiento máximo (10 %), configurables.
--  * Precio propuesto por variante: borrador, no se cobra ni se publica.
-- ============================================================================

-- 1. Identificadores -----------------------------------------------------------
alter table public.product_variants
  add column supplier_id uuid references public.suppliers (id) on delete restrict,
  add column internal_code text,
  add column proposed_price_cents public.cents,
  add column proposed_price_note text check (proposed_price_note is null or length(proposed_price_note) <= 200);

create sequence public.variant_internal_code_seq;
create or replace function public.variant_internal_code()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.internal_code is null then
    new.internal_code := 'P' || lpad(nextval('public.variant_internal_code_seq')::text, 5, '0');
  end if;
  return new;
end $$;
create trigger product_variants_internal_code before insert on public.product_variants
  for each row execute function public.variant_internal_code();
update public.product_variants set internal_code = 'P' || lpad(nextval('public.variant_internal_code_seq')::text, 5, '0')
 where internal_code is null;
alter table public.product_variants
  alter column internal_code set not null,
  add constraint product_variants_internal_code_key unique (internal_code),
  add constraint product_variants_internal_code_format check (internal_code ~ '^P[0-9]{5,}$');

-- El código interno no se cambia nunca.
create or replace function public.variant_internal_code_frozen()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.internal_code is distinct from old.internal_code then
    raise exception 'INTERNAL_CODE_FROZEN' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger product_variants_internal_code_frozen before update of internal_code on public.product_variants
  for each row execute function public.variant_internal_code_frozen();

-- SKU único por proveedor (dos proveedores pueden usar la misma referencia).
alter table public.product_variants drop constraint if exists product_variants_sku_key;
create unique index product_variants_supplier_sku
  on public.product_variants (coalesce(supplier_id, '00000000-0000-0000-0000-000000000000'::uuid), sku);
create index product_variants_sku on public.product_variants (sku);

-- 2. Conjuntos por componentes -------------------------------------------------
create table public.kit_components (
  kit_variant_id       uuid not null references public.product_variants (id) on delete cascade,
  component_variant_id uuid not null references public.product_variants (id) on delete restrict,
  quantity             integer not null default 1 check (quantity between 1 and 20),
  position             smallint not null default 0,
  primary key (kit_variant_id, component_variant_id),
  check (kit_variant_id <> component_variant_id)
);
create index kit_components_component on public.kit_components (component_variant_id);

-- Un componente no puede ser a su vez un conjunto (evita ciclos y doble conteo).
create or replace function public.kit_components_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.kit_components where kit_variant_id = new.component_variant_id) then
    raise exception 'KIT_NESTED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.kit_components where component_variant_id = new.kit_variant_id) then
    raise exception 'KIT_NESTED' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger kit_components_guard before insert or update on public.kit_components
  for each row execute function public.kit_components_guard();

alter type public.inventory_movement_type add value if not exists 'kit_assembly';

alter table public.variant_costs drop constraint if exists variant_costs_source_check;
alter table public.variant_costs add constraint variant_costs_source_check
  check (source in ('manual', 'legacy', 'purchase', 'fabrication', 'adjustment', 'assembly'));

-- Arma p_qty conjuntos: descuenta cada componente y suma al conjunto. El costo del conjunto es la suma
-- del costo vigente de sus componentes (se guarda en el historial con el desglose).
create or replace function public.admin_assemble_kit(p_kit uuid, p_qty integer default 1)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  r record; v_cost_id uuid; v_sku text; v_total numeric := 0; v_cop numeric := 0; v_parts jsonb := '[]'::jsonb;
  v_after integer; v_missing text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 50 then raise exception 'INVALID_QUANTITY'; end if;
  select sku into v_sku from public.product_variants where id = p_kit;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not exists (select 1 from public.kit_components where kit_variant_id = p_kit) then raise exception 'KIT_EMPTY'; end if;

  for r in
    select k.component_variant_id id, k.quantity, v.sku, l.on_hand, l.reserved,
           c.id cost_id, c.total_unit_cost_cents, c.product_cost_usd_cents, c.original_currency, c.original_amount
      from public.kit_components k
      join public.product_variants v on v.id = k.component_variant_id
      join public.inventory_levels l on l.variant_id = k.component_variant_id
      left join public.variant_costs c on c.variant_id = k.component_variant_id and c.is_current
     where k.kit_variant_id = p_kit order by k.position
     for update of l
  loop
    if r.on_hand - r.reserved < r.quantity * p_qty then
      raise exception 'KIT_COMPONENT_SHORT: %', r.sku using errcode = 'P0001';
    end if;
    if r.total_unit_cost_cents is null then v_missing := coalesce(v_missing || ', ', '') || r.sku; end if;
    v_total := v_total + coalesce(r.total_unit_cost_cents, 0) * r.quantity;
    if r.original_currency = 'COP' then v_cop := v_cop + r.original_amount * r.quantity; end if;
    v_parts := v_parts || jsonb_build_object('variant_id', r.id, 'sku', r.sku, 'quantity', r.quantity,
                 'unit_cost_cents', r.total_unit_cost_cents, 'variant_cost_id', r.cost_id);
    update public.inventory_levels set on_hand = on_hand - r.quantity * p_qty, updated_at = now()
     where variant_id = r.id returning on_hand into v_after;
    insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, reason, variant_cost_id, created_by)
    values (r.id, 'kit_assembly', -(r.quantity * p_qty), v_after, format('Usado en el conjunto %s', v_sku), r.cost_id, (select auth.uid()));
  end loop;
  if v_missing is not null then raise exception 'KIT_COMPONENT_NO_COST: %', v_missing using errcode = 'P0001'; end if;

  insert into public.variant_costs (variant_id, original_currency, original_amount, is_current, notes, created_by, source, breakdown)
  values (p_kit, 'USD', round(v_total / 100.0, 2), true, 'Suma del costo de sus piezas', (select auth.uid()), 'assembly',
          jsonb_build_object('components', v_parts, 'cop_total', v_cop))
  returning id into v_cost_id;

  update public.inventory_levels set on_hand = on_hand + p_qty, updated_at = now() where variant_id = p_kit returning on_hand into v_after;
  insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, reason, variant_cost_id, created_by)
  values (p_kit, 'kit_assembly', p_qty, v_after, 'Conjunto armado con sus piezas', v_cost_id, (select auth.uid()));
  return v_cost_id;
end $$;

-- Desarma p_qty conjuntos sin vender: las piezas vuelven a estar disponibles por separado.
create or replace function public.admin_disassemble_kit(p_kit uuid, p_qty integer default 1)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_after integer; v_sku text; v_av integer;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 50 then raise exception 'INVALID_QUANTITY'; end if;
  select v.sku, l.on_hand - l.reserved into v_sku, v_av
    from public.product_variants v join public.inventory_levels l on l.variant_id = v.id where v.id = p_kit for update of l;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_av < p_qty then raise exception 'KIT_NOT_AVAILABLE' using errcode = 'P0001'; end if;
  update public.inventory_levels set on_hand = on_hand - p_qty, updated_at = now() where variant_id = p_kit returning on_hand into v_after;
  insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, reason, created_by)
  values (p_kit, 'kit_assembly', -p_qty, v_after, 'Conjunto desarmado', (select auth.uid()));
  for r in select component_variant_id id, quantity from public.kit_components where kit_variant_id = p_kit loop
    update public.inventory_levels set on_hand = on_hand + r.quantity * p_qty, updated_at = now() where variant_id = r.id returning on_hand into v_after;
    insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, reason, created_by)
    values (r.id, 'kit_assembly', r.quantity * p_qty, v_after, format('Vuelve del conjunto %s', v_sku), (select auth.uid()));
  end loop;
end $$;

-- 3. Compras: tipo de orden y ajustes ------------------------------------------
alter table public.purchases
  add column kind text not null default 'purchase' check (kind in ('purchase', 'exchange')),
  add column related_purchase_id uuid references public.purchases (id) on delete restrict,
  add column invoice_total numeric(14,2) check (invoice_total is null or invoice_total >= 0),
  add constraint purchases_exchange_related check (kind = 'purchase' or related_purchase_id is not null);

-- Unidad con más decimales: así una línea de 3 unidades por 119.999,99 COP suma exacto.
alter table public.purchase_lines alter column unit_amount type numeric(18,6);

create table public.purchase_adjustments (
  id          uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  kind        text not null check (kind in ('return', 'exchange_difference', 'unused_material', 'rounding', 'other')),
  description text not null check (length(trim(description)) between 3 and 300),
  currency    char(3) not null check (currency in ('COP', 'USD')),
  amount      numeric(14,2) not null check (amount <> 0),   -- con signo: devolución en negativo
  material_id uuid references public.materials (id) on delete restrict,
  variant_id  uuid references public.product_variants (id) on delete restrict,
  quantity    numeric(12,3) check (quantity is null or quantity > 0),
  created_at  timestamptz not null default now()
);
create index purchase_adjustments_purchase on public.purchase_adjustments (purchase_id);
create trigger purchase_adjustments_lock before insert or update or delete on public.purchase_adjustments
  for each row execute function public.purchase_children_lock();

-- Lo invertido en cada compra (líneas + gastos + ajustes), en COP y USD a su tasa.
create or replace view public.v_purchase_totals with (security_invoker = true) as
select p.id purchase_id, p.reference, p.kind, p.status, p.currency, p.fx_cop_per_usd, p.invoice_total,
       coalesce(l.lines, 0) lines_amount,
       coalesce(c.charges_cop, 0) charges_cop, coalesce(c.charges_usd, 0) charges_usd,
       coalesce(a.adj_cop, 0) adjustments_cop, coalesce(a.adj_usd, 0) adjustments_usd,
       round(coalesce(l.lines, 0) + coalesce(a.adj_cop, 0) + coalesce(c.charges_cop, 0), 2) total_cop,
       case when p.fx_cop_per_usd is null then null else round(
         (case when p.currency = 'COP' then coalesce(l.lines, 0) / p.fx_cop_per_usd else coalesce(l.lines, 0) end)
         + (coalesce(a.adj_cop, 0) + coalesce(c.charges_cop, 0)) / p.fx_cop_per_usd
         + coalesce(a.adj_usd, 0) + coalesce(c.charges_usd, 0), 6) end total_usd
  from public.purchases p
  left join (select purchase_id, sum(quantity * unit_amount) lines from public.purchase_lines group by 1) l on l.purchase_id = p.id
  left join (select purchase_id, sum(amount) filter (where currency = 'COP') charges_cop, sum(amount) filter (where currency = 'USD') charges_usd
               from public.purchase_charges group by 1) c on c.purchase_id = p.id
  left join (select purchase_id, sum(amount) filter (where currency = 'COP') adj_cop, sum(amount) filter (where currency = 'USD') adj_usd
               from public.purchase_adjustments group by 1) a on a.purchase_id = p.id;

-- 4. Empaques ------------------------------------------------------------------
create table public.packaging_items (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('box', 'bag', 'warranty_card', 'thank_you_card', 'sticker', 'shipping', 'other')),
  name          text not null check (length(trim(name)) between 2 and 120),
  unit_cost_usd numeric(12,4) check (unit_cost_usd is null or unit_cost_usd between 0 and 1000), -- NULL = costo pendiente
  notes         text check (notes is null or length(notes) <= 300),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index packaging_items_name on public.packaging_items (lower(name));

create table public.packaging_types (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 2 and 80),
  notes      text check (notes is null or length(notes) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index packaging_types_name on public.packaging_types (lower(name));

create table public.packaging_type_items (
  packaging_type_id uuid not null references public.packaging_types (id) on delete cascade,
  item_id           uuid not null references public.packaging_items (id) on delete restrict,
  quantity          numeric(8,2) not null default 1 check (quantity > 0 and quantity <= 100),
  primary key (packaging_type_id, item_id)
);
create index packaging_type_items_item on public.packaging_type_items (item_id);

alter table public.products add column packaging_type_id uuid references public.packaging_types (id) on delete set null;
create index products_packaging_type on public.products (packaging_type_id) where packaging_type_id is not null;

-- Los insumos que la dueña costeará después (costo pendiente, no 0).
insert into public.packaging_items (kind, name) values
  ('box', 'Caja de joyería'), ('bag', 'Bolsa'), ('warranty_card', 'Certificado de garantía'),
  ('thank_you_card', 'Tarjeta de agradecimiento'), ('sticker', 'Sticker'), ('shipping', 'Material de envío'),
  ('other', 'Otros accesorios');

-- 5. Publicidad, reserva de garantía y descuento de lanzamiento -----------------
alter table public.business_settings
  add column ads_pct numeric(5,2) check (ads_pct is null or ads_pct between 0 and 60),       -- NULL = sin definir
  add column warranty_reserve_pct numeric(5,2) default 5 check (warranty_reserve_pct is null or warranty_reserve_pct between 0 and 30),
  add column launch_discount_max_pct numeric(5,2) default 10 check (launch_discount_max_pct is null or launch_discount_max_pct between 0 and 60);
update public.business_settings set warranty_reserve_pct = 5, launch_discount_max_pct = 10 where id = 1;

create table public.ad_campaigns (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 120),
  platform    text not null check (platform in ('meta', 'google', 'tiktok', 'pinterest', 'influencer', 'other')),
  starts_on   date not null,
  ends_on     date,
  spend_usd   numeric(12,2) not null default 0 check (spend_usd >= 0 and spend_usd <= 1000000),
  notes       text check (notes is null or length(notes) <= 500),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index ad_campaigns_starts on public.ad_campaigns (starts_on desc);

-- 6. Seguridad, auditoría y fechas ----------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['kit_components', 'purchase_adjustments', 'packaging_items', 'packaging_types',
                           'packaging_type_items', 'ad_campaigns'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy "admin all %1$s" on public.%1$I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
  end loop;
  foreach t in array array['packaging_items', 'packaging_types', 'ad_campaigns'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated', t);
  end loop;
end $$;
revoke all on public.v_purchase_totals from anon;

-- Los datos privados de la variante (proveedor, precio propuesto) no salen en la tienda: las columnas
-- nuevas no se agregan a ninguna vista ni RPC pública.

revoke all on function public.admin_assemble_kit(uuid, integer) from public, anon;
revoke all on function public.admin_disassemble_kit(uuid, integer) from public, anon;
grant execute on function public.admin_assemble_kit(uuid, integer) to authenticated, service_role;
grant execute on function public.admin_disassemble_kit(uuid, integer) to authenticated, service_role;
revoke all on function public.variant_internal_code() from public, anon, authenticated;
revoke all on function public.variant_internal_code_frozen() from public, anon, authenticated;
revoke all on function public.kit_components_guard() from public, anon, authenticated;
