-- =============================================================================
-- Bolsa de regalo MAXLO (5-dic): extra opcional del carrito, $2.99 c/u, máx. 1 por joya, nunca preseleccionada.
-- Reutiliza: materiales/inventario de empaques (material «Bolsa rosada de regalo», ya comprado en la factura
-- 112-1738553-9525053 → NO se registra otra compra), corrección de costo (admin_adjust_cost) y ajuste de existencias
-- (admin_adjust_material_stock). La venta entra al pedido como renglón propio (order_addons) y descuenta el material.
-- =============================================================================
create table if not exists public.store_addons (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[a-z_]{3,30}$'),
  sku           text not null unique check (char_length(sku) between 3 and 40),
  name          jsonb not null default '{}'::jsonb,          -- {es, en}
  description   jsonb not null default '{}'::jsonb,          -- {es, en}
  price_cents   integer not null check (price_cents between 0 and 100000),
  image_path    text check (image_path is null or char_length(image_path) <= 300),
  material_id   uuid references public.materials (id) on delete set null,
  max_per_item  integer not null default 1 check (max_per_item between 1 and 5),
  tax_code      text not null default 'txcd_99999999',
  is_active     boolean not null default false,
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.store_addons enable row level security;
drop policy if exists "staff read store_addons" on public.store_addons;
create policy "staff read store_addons" on public.store_addons for select to authenticated using ((select public.is_staff()));
create index if not exists store_addons_material on public.store_addons (material_id) where material_id is not null;

alter table public.checkouts add column if not exists addons_cents integer not null default 0 check (addons_cents >= 0);
alter table public.orders add column if not exists addons_cents integer not null default 0 check (addons_cents >= 0);
do $$
declare c text;
begin
  select conname into c from pg_constraint where conrelid = 'public.orders'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%total_cents%=%subtotal_cents%' and pg_get_constraintdef(oid) not like '%addons_cents%';
  if c is not null then execute format('alter table public.orders drop constraint %I', c); end if;
end $$;
alter table public.orders add constraint orders_total_matches
  check (total_cents = subtotal_cents - discount_cents + addons_cents + shipping_cents + tax_cents);

create table if not exists public.order_addons (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  addon_id         uuid references public.store_addons (id) on delete set null,
  sku              text not null,
  name             text not null,
  quantity         integer not null check (quantity between 1 and 100),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  line_total_cents integer not null check (line_total_cents = unit_price_cents * quantity),
  cost_usd         numeric(14,6),                     -- costo real del material al venderse (null = faltó inventario)
  created_at       timestamptz not null default now()
);
create index if not exists order_addons_order on public.order_addons (order_id);
create index if not exists order_addons_addon on public.order_addons (addon_id);
alter table public.order_addons enable row level security;
drop policy if exists "staff read order_addons" on public.order_addons;
create policy "staff read order_addons" on public.order_addons for select to authenticated using ((select public.is_staff()));

-- Existencias libres: inventario del material menos lo apartado en cobros abiertos.
create or replace function public.addon_free_stock(p_addon uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(mm.quantity) from public.material_movements mm where mm.material_id = a.material_id), 0)
       - coalesce((select sum((e ->> 'quantity')::numeric) from public.checkouts c
                     cross join lateral jsonb_array_elements(coalesce(c.items -> 'addons', '[]'::jsonb)) e
                    where c.status = 'open' and c.expires_at > now() and (e ->> 'addon_id')::uuid = a.id), 0)
    from public.store_addons a where a.id = p_addon;
$$;

-- Lo que la tienda necesita para mostrar la opción (sin costos).
create or replace function public.public_store_addons()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'description', a.description,
           'price_cents', a.price_cents, 'image_path', a.image_path, 'max_per_item', a.max_per_item,
           'available', greatest(floor(case when a.material_id is null then 999 else public.addon_free_stock(a.id) end), 0)) order by a.code), '[]'::jsonb)
    from public.store_addons a where a.is_active;
$$;

-- Panel: precio, foto, descripción y disponibilidad (costo y existencias usan las funciones de siempre).
create or replace function public.admin_update_addon(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if (p ->> 'price_cents')::integer not between 0 and 100000 then raise exception 'INVALID_PRICE'; end if;
  update public.store_addons set
    price_cents = (p ->> 'price_cents')::integer,
    is_active = coalesce((p ->> 'is_active')::boolean, is_active),
    image_path = case when p ? 'image_path' then nullif(p ->> 'image_path', '') else image_path end,
    name = case when p ? 'name' then p -> 'name' else name end,
    description = case when p ? 'description' then p -> 'description' else description end,
    updated_by = (select auth.uid()), updated_at = now()
   where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

-- Datos iniciales: la bolsa real (material ya comprado). Precio $2.99, disponible.
insert into public.store_addons (code, sku, name, description, price_cents, image_path, material_id, is_active)
select 'gift_bag', 'MAXLO-GIFT-BAG',
       jsonb_build_object('es', 'Bolsa de regalo MAXLO', 'en', 'MAXLO gift bag'),
       jsonb_build_object('es', 'Complementa tu joya con nuestra bolsa de regalo, decorada con un delicado lazo de satén rosa.',
                          'en', 'Finish your piece with our gift bag, tied with a delicate pink satin bow.'),
       299, '/brand/gift-bag.webp',
       (select id from public.materials where name = 'Bolsa rosada de regalo' limit 1), true
on conflict (code) do nothing;

-- Cobro web: ahora acepta extras -------------------------------------------------
create or replace function public.checkout_start(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_lines jsonb; v_subtotal integer; v_disc jsonb; v_disc_cents integer := 0; v_free boolean := false;
  v_minutes integer; v_expires timestamptz; v_id uuid; v_ship jsonb; v_email text; v_n integer;
  v_locale public.locale_code := case when p ->> 'locale' = 'en' then 'en' else 'es' end;
  v_addons jsonb := '[]'::jsonb; v_addons_cents integer := 0; v_jewels integer; a record; ad public.store_addons; v_free_stock numeric;
begin
  if (public.effective_store_mode(now()) ->> 'mode') is distinct from 'live' and coalesce((p ->> 'preview')::boolean, false) is not true then
    raise exception 'STORE_NOT_SELLING' using errcode = 'P0001';
  end if;
  select count(*) into v_n from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb));
  if v_n < 1 or v_n > 30 then raise exception 'INVALID_ITEMS' using errcode = 'P0001'; end if;
  v_email := nullif(lower(trim(p ->> 'email')), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;

  -- Precios y nombres desde la base (lo que diga el navegador no cuenta).
  with req as (
    select (e ->> 'variant_id')::uuid variant_id, sum((e ->> 'quantity')::integer)::integer quantity
      from jsonb_array_elements(p -> 'items') e group by 1)
  select jsonb_agg(jsonb_build_object(
           'variant_id', v.id, 'product_id', pr.id, 'quantity', r.quantity, 'unit_price_cents', v.price_cents,
           'sku', v.sku, 'name', coalesce(t.name, tes.name), 'variant_title', nullif(v.title, 'Única'),
           'slug', coalesce(t.slug, tes.slug)) order by coalesce(t.name, tes.name), v.sku),
         sum(r.quantity * v.price_cents)::integer,
         count(*) filter (where r.quantity < 1 or r.quantity > 20 or v.id is null or not v.is_active
                                 or pr.status <> 'active' or v.price_cents <= 0)
    into v_lines, v_subtotal, v_n
    from req r
    left join public.product_variants v on v.id = r.variant_id
    left join public.products pr on pr.id = v.product_id
    left join public.product_translations t on t.product_id = pr.id and t.locale = v_locale
    left join public.product_translations tes on tes.product_id = pr.id and tes.locale = 'es';
  if v_n > 0 or v_lines is null then raise exception 'VARIANT_UNAVAILABLE' using errcode = 'P0001'; end if;

  if nullif(trim(p ->> 'discount_code'), '') is not null then
    v_disc := public._discount_quote(p ->> 'discount_code', v_lines, v_email, v_subtotal);
    v_disc_cents := (v_disc ->> 'amount_cents')::integer;
    v_free := (v_disc ->> 'free_shipping')::boolean;
  end if;

  -- Extras opcionales (bolsa de regalo): precio y existencias desde la base; nunca más bolsas que joyas.
  select sum((x ->> 'quantity')::integer) into v_jewels from jsonb_array_elements(v_lines) x;
  for a in select e ->> 'code' code, sum((e ->> 'quantity')::integer)::integer qty
             from jsonb_array_elements(coalesce(p -> 'addons', '[]'::jsonb)) e group by 1 loop
    continue when a.qty is null or a.qty < 1;
    select * into ad from public.store_addons where code = a.code and is_active;
    if not found then raise exception 'ADDON_UNAVAILABLE' using errcode = 'P0001'; end if;
    if a.qty > v_jewels * ad.max_per_item then raise exception 'ADDON_TOO_MANY' using errcode = 'P0001'; end if;
    if ad.material_id is not null then
      v_free_stock := public.addon_free_stock(ad.id);
      if v_free_stock < a.qty then raise exception 'ADDON_SHORT' using errcode = 'P0001'; end if;
    end if;
    v_addons := v_addons || jsonb_build_array(jsonb_build_object('addon_id', ad.id, 'code', ad.code, 'sku', ad.sku,
      'name', coalesce(ad.name ->> v_locale::text, ad.name ->> 'es'), 'quantity', a.qty, 'unit_price_cents', ad.price_cents));
    v_addons_cents := v_addons_cents + a.qty * ad.price_cents;
  end loop;

  -- Opciones de envío vigentes (el precio final lo decide la base: envío gratis por monto o por código).
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'code', m.code, 'name', coalesce(t.name, tes.name, m.code),
           'price_cents', case when v_free or m.type = 'free'
                                 or (m.free_over_cents is not null and v_subtotal - v_disc_cents >= m.free_over_cents)
                               then 0 else m.price_cents end,
           'eta_min_days', m.eta_min_days, 'eta_max_days', m.eta_max_days) order by m.sort_order, m.price_cents), '[]'::jsonb)
    into v_ship
    from public.shipping_methods m
    left join public.shipping_method_translations t on t.shipping_method_id = m.id and t.locale = v_locale
    left join public.shipping_method_translations tes on tes.shipping_method_id = m.id and tes.locale = 'es'
   where m.is_active and 'US' = any (m.countries)
     and (m.min_subtotal_cents is null or v_subtotal >= m.min_subtotal_cents);
  if jsonb_array_length(v_ship) = 0 then raise exception 'NO_SHIPPING' using errcode = 'P0001'; end if;

  select reservation_minutes into v_minutes from public.business_settings where id = 1;
  v_expires := now() + make_interval(mins => coalesce(v_minutes, 35));

  insert into public.checkouts (email, locale, items, subtotal_cents, discount_id, discount_cents, expires_at, client_ip_hash, addons_cents)
  values (v_email, v_locale,
          jsonb_build_object('lines', v_lines, 'shipping', v_ship, 'discount', v_disc, 'addons', v_addons,
                             'cart_id', nullif(p ->> 'cart_id', ''), 'preview', coalesce((p ->> 'preview')::boolean, false)),
          v_subtotal, (v_disc ->> 'discount_id')::uuid, v_disc_cents, v_expires, left(p ->> 'ip_hash', 128), v_addons_cents)
  returning id into v_id;

  perform public.reserve_stock(v_id, v_lines, v_expires);   -- todo o nada; si falla, se deshace todo

  return jsonb_build_object('checkout_id', v_id, 'expires_at', v_expires, 'lines', v_lines,
    'subtotal_cents', v_subtotal, 'discount_cents', v_disc_cents, 'discount_code', v_disc ->> 'code',
    'free_shipping', v_free, 'shipping', v_ship, 'email', v_email, 'addons', v_addons, 'addons_cents', v_addons_cents);
end $$;

create or replace function public.checkout_complete(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.checkouts; v_order uuid; v_number bigint; v_customer uuid; v_email text; v_ship integer; v_tax integer;
  v_total integer; v_attention text; v_ship_name text; v_stock text; v_pct numeric; l jsonb; v_item uuid;
  v_disc jsonb; v_elig_total integer; v_left integer; v_line_disc integer; v_i integer := 0; v_n integer;
  v_line_total integer; v_policy uuid; v_months integer; v_cost record; v_payment uuid; v_paid_at timestamptz := now(); v_ax jsonb; v_mat uuid; v_addon_cost numeric;
begin
  select id, order_number into v_order, v_number from public.orders where stripe_checkout_session_id = p ->> 'session_id';
  if found then return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'created', false); end if;

  select * into c from public.checkouts where stripe_session_id = p ->> 'session_id' for update;
  if not found then raise exception 'CHECKOUT_NOT_FOUND' using errcode = 'P0001'; end if;

  v_email := nullif(lower(trim(p ->> 'email')), '');
  v_ship := greatest(coalesce((p ->> 'amount_shipping')::integer, 0), 0);
  v_tax := greatest(coalesce((p ->> 'amount_tax')::integer, 0), 0);
  v_total := c.subtotal_cents - c.discount_cents + c.addons_cents + v_ship + v_tax;
  v_disc := c.items -> 'discount';

  select o ->> 'name' into v_ship_name from jsonb_array_elements(c.items -> 'shipping') o
   where o ->> 'id' = p ->> 'shipping_method_id';
  if v_ship_name is null then
    v_attention := 'Método de envío no reconocido';
  elsif v_ship <> (select (o ->> 'price_cents')::integer from jsonb_array_elements(c.items -> 'shipping') o
                    where o ->> 'id' = p ->> 'shipping_method_id') then
    v_attention := 'El envío cobrado no coincide con el calculado';
  end if;
  if (p ->> 'amount_total')::integer is distinct from v_total then
    v_attention := concat_ws(' · ', v_attention, format('Stripe cobró %s y el pedido suma %s', p ->> 'amount_total', v_total));
  end if;
  if c.status <> 'open' then
    v_attention := concat_ws(' · ', v_attention, 'El pago llegó con el cobro ya cerrado (' || c.status || ')');
  end if;

  if v_email is not null then
    insert into public.customers (email, full_name, phone_e164)
    values (v_email, nullif(trim(p ->> 'name'), ''), nullif(trim(p ->> 'phone'), ''))
    on conflict (email) do update set
      full_name = coalesce(public.customers.full_name, excluded.full_name),
      phone_e164 = coalesce(public.customers.phone_e164, excluded.phone_e164), updated_at = now()
    returning id into v_customer;
  end if;

  insert into public.orders (channel, status, payment_status, customer_id, email, phone_e164, customer_name,
    shipping_address, locale, subtotal_cents, discount_cents, addons_cents, shipping_cents, tax_cents, total_cents,
    discount_id, discount_code, shipping_method_id, shipping_method_name, payment_provider, payment_method_label,
    stripe_checkout_session_id, stripe_payment_intent_id, checkout_id, needs_attention, attention_reason, paid_at)
  values ('web', 'paid', 'paid', v_customer, v_email, nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'name'), ''),
    p -> 'shipping_address', c.locale, c.subtotal_cents, c.discount_cents, c.addons_cents, v_ship, v_tax, v_total,
    c.discount_id, v_disc ->> 'code', (p ->> 'shipping_method_id')::uuid, v_ship_name, 'stripe', p ->> 'method_label',
    p ->> 'session_id', nullif(p ->> 'payment_intent', ''), c.id, v_attention is not null, v_attention, v_paid_at)
  returning id, order_number into v_order, v_number;

  -- Líneas: el descuento se reparte entre las piezas elegibles (el último renglón absorbe el redondeo).
  select coalesce(sum((x ->> 'quantity')::integer * (x ->> 'unit_price_cents')::integer), 0), count(*)
    into v_elig_total, v_n
    from jsonb_array_elements(c.items -> 'lines') x
   where c.discount_cents > 0 and coalesce(v_disc -> 'eligible', '[]'::jsonb) ? (x ->> 'variant_id');
  v_left := c.discount_cents;

  for l in select x from jsonb_array_elements(c.items -> 'lines') x loop
    v_line_total := (l ->> 'quantity')::integer * (l ->> 'unit_price_cents')::integer;
    v_line_disc := 0;
    if c.discount_cents > 0 and coalesce(v_disc -> 'eligible', '[]'::jsonb) ? (l ->> 'variant_id') then
      v_i := v_i + 1;
      v_line_disc := case when v_i = v_n then v_left
                          else least(v_left, round(c.discount_cents::numeric * v_line_total / nullif(v_elig_total, 0))::integer) end;
      v_left := v_left - v_line_disc;
    end if;

    select coalesce(pr.warranty_policy_id, cat.default_warranty_policy_id) into v_policy
      from public.products pr join public.categories cat on cat.id = pr.primary_category_id
     where pr.id = (l ->> 'product_id')::uuid;
    select duration_months into v_months from public.warranty_policies where id = v_policy;

    insert into public.order_items (order_id, variant_id, product_id, product_name, variant_title, sku, quantity,
      unit_price_cents, discount_cents, line_total_cents, warranty_policy_id, warranty_months, warranty_starts_on, warranty_ends_on)
    values (v_order, (l ->> 'variant_id')::uuid, (l ->> 'product_id')::uuid, l ->> 'name', l ->> 'variant_title', l ->> 'sku',
      (l ->> 'quantity')::integer, (l ->> 'unit_price_cents')::integer, v_line_disc, v_line_total - v_line_disc,
      v_policy, coalesce(v_months, 0), case when v_months > 0 then v_paid_at::date end,
      case when v_months > 0 then (v_paid_at + make_interval(months => v_months))::date end)
    returning id into v_item;

    select id, total_unit_cost_cents into v_cost from public.variant_costs
     where variant_id = (l ->> 'variant_id')::uuid and is_current;
    if v_cost.total_unit_cost_cents is not null then
      insert into public.order_item_costs (order_item_id, unit_cost_cents, variant_cost_id)
      values (v_item, v_cost.total_unit_cost_cents, v_cost.id);
    end if;
  end loop;

  -- Extras (bolsa de regalo): renglón propio + salida del inventario de empaques a su costo real.
  for v_ax in select e from jsonb_array_elements(coalesce(c.items -> 'addons', '[]'::jsonb)) e loop
    select material_id into v_mat from public.store_addons where id = (v_ax ->> 'addon_id')::uuid;
    v_addon_cost := null;
    if v_mat is not null then
      begin
        v_addon_cost := public._consume_material(v_mat, (v_ax ->> 'quantity')::numeric, 'consumption',
                          format('Bolsa de regalo vendida · pedido #%s', v_number));
      exception when others then
        v_attention := concat_ws(' · ', v_attention, 'Faltan bolsas de regalo en el inventario de empaques');
      end;
    end if;
    insert into public.order_addons (order_id, addon_id, sku, name, quantity, unit_price_cents, line_total_cents, cost_usd)
    values (v_order, (v_ax ->> 'addon_id')::uuid, v_ax ->> 'sku', v_ax ->> 'name', (v_ax ->> 'quantity')::integer,
            (v_ax ->> 'unit_price_cents')::integer, (v_ax ->> 'quantity')::integer * (v_ax ->> 'unit_price_cents')::integer, v_addon_cost);
  end loop;
  if v_attention is not null then
    update public.orders set needs_attention = true, attention_reason = v_attention where id = v_order;
  end if;

  insert into public.payments (order_id, provider, provider_ref, method_label, amount_cents, fee_cents, status)
  values (v_order, 'stripe', nullif(p ->> 'payment_intent', ''), p ->> 'method_label',
          greatest(coalesce((p ->> 'amount_total')::integer, v_total), 0), (p ->> 'fee_cents')::integer, 'paid')
  returning id into v_payment;

  if c.discount_id is not null then
    insert into public.discount_redemptions (discount_id, order_id, customer_id, email, amount_cents)
    values (c.discount_id, v_order, v_customer, v_email, c.discount_cents);
    update public.discounts set times_used = times_used + 1, updated_at = now() where id = c.discount_id;
  end if;

  v_stock := public.consume_stock_for_order(v_order, c.id);

  select warranty_reserve_pct into v_pct from public.business_settings where id = 1;
  update public.orders set warranty_reserve_cents = round((c.subtotal_cents - c.discount_cents) * coalesce(v_pct, 0) / 100)
   where id = v_order;
  update public.business_settings set initial_investment_closed_at = coalesce(initial_investment_closed_at, now()) where id = 1;
  update public.checkouts set status = 'completed', order_id = v_order, email = coalesce(email, v_email), updated_at = now()
   where id = c.id;

  insert into public.order_events (order_id, type, to_status, message, is_internal)
  values (v_order, 'payment_succeeded', 'paid', format('Pago con %s confirmado por Stripe', coalesce(p ->> 'method_label', 'tarjeta')), false);
  if v_stock = 'stock_conflict' or v_attention is not null then
    insert into public.order_events (order_id, type, message)
    values (v_order, 'needs_attention', concat_ws(' · ', v_attention, case when v_stock = 'stock_conflict' then 'Sin stock suficiente para una o más piezas' end));
  end if;

  if (c.items ->> 'cart_id') ~ '^[0-9a-f-]{36}$' then
    perform public.cart_mark_converted((c.items ->> 'cart_id')::uuid, v_order);
  end if;

  return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'created', true, 'stock', v_stock,
                            'needs_attention', v_attention is not null or v_stock = 'stock_conflict');
end $$;

-- Finanzas: el costo de las bolsas vendidas cuenta como costo de lo vendido -------
create or replace function public.admin_finance_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_initial bigint; v_additional bigint; v_sales bigint; v_cogs bigint; v_fees bigint; v_ship bigint;
  v_expenses bigint; v_pack bigint; v_addon_cogs bigint; v_reserved bigint; v_used bigint; v_orders integer; v_mat bigint; v_tools bigint;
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
    join public.orders o on o.id = i.order_id
   where o.payment_status in ('paid', 'partially_refunded', 'refunded') and o.restocked_at is null;
  select coalesce(round(sum(a.cost_usd) * 100), 0) into v_addon_cogs
    from public.order_addons a join public.orders o on o.id = a.order_id
   where o.payment_status in ('paid', 'partially_refunded', 'refunded');
  v_cogs := v_cogs + v_addon_cogs;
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

-- Correos: las bolsas aparecen en el resumen del pedido.
create or replace function public.order_email_data(p_order uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_number', o.order_number, 'email', o.email::text, 'name', o.customer_name, 'status', o.status,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'addons_cents', o.addons_cents, 'shipping_cents', o.shipping_cents,
    'tax_cents', o.tax_cents, 'total_cents', o.total_cents, 'shipping_address', o.shipping_address,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'variant', i.variant_title,
                'quantity', i.quantity, 'total_cents', i.line_total_cents, 'warranty_months', i.warranty_months) order by i.created_at), '[]')
                from public.order_items i where i.order_id = o.id),
    'addons', (select coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'quantity', a.quantity, 'total_cents', a.line_total_cents)), '[]')
                 from public.order_addons a where a.order_id = o.id),
    'shipment', (select jsonb_build_object('carrier', s.carrier, 'tracking_number', s.tracking_number, 'tracking_url', s.tracking_url)
                   from public.shipments s where s.order_id = o.id order by s.created_at desc limit 1),
    'store', (select jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name)
                from public.store_settings s where s.id = 1))
  from public.orders o where o.id = p_order;
$$;

revoke all on public.store_addons, public.order_addons from anon;
revoke all on function public.addon_free_stock(uuid) from public, anon, authenticated;
revoke all on function public.public_store_addons() from public;
grant execute on function public.public_store_addons() to anon, authenticated, service_role;
revoke all on function public.admin_update_addon(uuid, jsonb) from public, anon;
grant execute on function public.admin_update_addon(uuid, jsonb) to authenticated;
