-- =============================================================================
-- MAXLO v1.0 · Entrega A — Cobro en la web (Stripe Checkout)
-- Reutiliza: checkouts, reserve_stock, release_reservations, consume_stock_for_order, orders,
-- order_items, order_item_costs, payments, discounts, discount_redemptions, stripe_events.
-- Reglas:
--   * Los precios, descuentos y envíos los calcula la BASE, nunca el navegador.
--   * El pedido se crea SOLO cuando Stripe confirma el pago (webhook con firma verificada).
--   * Cada evento de Stripe se procesa una sola vez; crear el pedido es idempotente por sesión.
--   * Impuestos: los calcula Stripe Tax si la dueña lo activa; se registra lo que Stripe cobró.
--   * Todas estas funciones son SOLO del servidor (service_role).
-- =============================================================================

-- 1. Validación y cálculo de un descuento sobre unas líneas --------------------------------------
-- p_lines: [{variant_id, product_id, quantity, unit_price_cents}]
-- Devuelve {discount_id, code, type, amount_cents, free_shipping, eligible:[variant_id…]} o lanza error.
create or replace function public._discount_quote(p_code text, p_lines jsonb, p_email text, p_subtotal integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d public.discounts; v_eligible jsonb; v_base integer; v_amount integer := 0; v_used integer;
begin
  select * into d from public.discounts where lower(code::text) = lower(trim(p_code));
  if not found or not d.is_active
     or (d.starts_at is not null and d.starts_at > now())
     or (d.ends_at is not null and d.ends_at <= now()) then
    raise exception 'DISCOUNT_INVALID' using errcode = 'P0001';
  end if;
  if d.usage_limit is not null and d.times_used >= d.usage_limit then
    raise exception 'DISCOUNT_EXHAUSTED' using errcode = 'P0001';
  end if;
  if d.min_subtotal_cents is not null and p_subtotal < d.min_subtotal_cents then
    raise exception 'DISCOUNT_MIN_SUBTOTAL' using errcode = 'P0001', detail = d.min_subtotal_cents::text;
  end if;
  if (d.first_order_only or d.usage_limit_per_customer is not null) then
    if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'DISCOUNT_NEEDS_EMAIL' using errcode = 'P0001';
    end if;
    if d.first_order_only and exists (select 1 from public.orders o
         where o.email = p_email::extensions.citext and o.payment_status in ('paid', 'partially_refunded', 'refunded')) then
      raise exception 'DISCOUNT_FIRST_ORDER' using errcode = 'P0001';
    end if;
    if d.usage_limit_per_customer is not null then
      select count(*) into v_used from public.discount_redemptions r where r.discount_id = d.id and r.email = p_email::extensions.citext;
      if v_used >= d.usage_limit_per_customer then raise exception 'DISCOUNT_EXHAUSTED' using errcode = 'P0001'; end if;
    end if;
  end if;

  select coalesce(jsonb_agg(l ->> 'variant_id'), '[]'::jsonb), coalesce(sum((l ->> 'quantity')::integer * (l ->> 'unit_price_cents')::integer), 0)
    into v_eligible, v_base
    from jsonb_array_elements(p_lines) l
   where d.scope = 'all'
      or (d.scope = 'products' and exists (select 1 from public.discount_products x
            where x.discount_id = d.id and x.product_id = (l ->> 'product_id')::uuid))
      or (d.scope = 'categories' and exists (select 1 from public.discount_categories x
            join public.products p on p.id = (l ->> 'product_id')::uuid
            where x.discount_id = d.id and (x.category_id = p.primary_category_id or exists (
              select 1 from public.product_categories pc where pc.product_id = p.id and pc.category_id = x.category_id))));
  if d.type <> 'free_shipping' and v_base = 0 then
    raise exception 'DISCOUNT_NOT_APPLICABLE' using errcode = 'P0001';
  end if;
  if d.type = 'percentage' then v_amount := round(v_base * d.percent_off / 100);
  elsif d.type = 'fixed_amount' then v_amount := least(d.amount_off_cents, v_base);
  end if;
  return jsonb_build_object('discount_id', d.id, 'code', d.code::text, 'type', d.type, 'amount_cents', v_amount,
                            'free_shipping', d.type = 'free_shipping', 'eligible', v_eligible);
end $$;

-- 2. Abrir un cobro: valida piezas, calcula, reserva el stock ----------------------------------
-- p = {items:[{variant_id, quantity}], discount_code?, email?, locale?, ip_hash?, cart_id?, preview?}
create or replace function public.checkout_start(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_lines jsonb; v_subtotal integer; v_disc jsonb; v_disc_cents integer := 0; v_free boolean := false;
  v_minutes integer; v_expires timestamptz; v_id uuid; v_ship jsonb; v_email text; v_n integer;
  v_locale public.locale_code := case when p ->> 'locale' = 'en' then 'en' else 'es' end;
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

  insert into public.checkouts (email, locale, items, subtotal_cents, discount_id, discount_cents, expires_at, client_ip_hash)
  values (v_email, v_locale,
          jsonb_build_object('lines', v_lines, 'shipping', v_ship, 'discount', v_disc,
                             'cart_id', nullif(p ->> 'cart_id', ''), 'preview', coalesce((p ->> 'preview')::boolean, false)),
          v_subtotal, (v_disc ->> 'discount_id')::uuid, v_disc_cents, v_expires, left(p ->> 'ip_hash', 128))
  returning id into v_id;

  perform public.reserve_stock(v_id, v_lines, v_expires);   -- todo o nada; si falla, se deshace todo

  return jsonb_build_object('checkout_id', v_id, 'expires_at', v_expires, 'lines', v_lines,
    'subtotal_cents', v_subtotal, 'discount_cents', v_disc_cents, 'discount_code', v_disc ->> 'code',
    'free_shipping', v_free, 'shipping', v_ship, 'email', v_email);
end $$;

-- 3. Unir el cobro con la sesión de Stripe / cancelarlo -------------------------------------------
create or replace function public.checkout_attach_session(p_checkout uuid, p_session text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.checkouts set stripe_session_id = p_session, updated_at = now() where id = p_checkout and status = 'open';
  if not found then raise exception 'CHECKOUT_NOT_OPEN' using errcode = 'P0001'; end if;
end $$;

-- Cierra un cobro sin pago (sesión vencida, pago fallido, la clienta volvió atrás) y libera el stock.
create or replace function public.checkout_abandon(p_checkout uuid, p_status public.checkout_status default 'expired')
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('expired', 'failed') then raise exception 'INVALID_STATUS'; end if;
  perform 1 from public.checkouts where id = p_checkout and status = 'open' for update;
  if not found then return false; end if;           -- ya pagado o ya cerrado: no se toca
  perform public.release_reservations(p_checkout, 'released');
  update public.checkouts set status = p_status, updated_at = now() where id = p_checkout;
  return true;
end $$;

create or replace function public.checkout_by_session(p_session text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.checkouts where stripe_session_id = p_session;
$$;

-- 4. Idempotencia de webhooks -------------------------------------------------------------------
-- true = hay que procesarlo; false = ya se procesó (Stripe reintenta a veces el mismo evento).
create or replace function public.stripe_event_claim(p_id text, p_type text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  insert into public.stripe_events (id, type) values (p_id, p_type)
  on conflict (id) do nothing;
  select status into v_status from public.stripe_events where id = p_id for update;
  return v_status in ('received', 'failed');
end $$;

create or replace function public.stripe_event_done(p_id text, p_status text, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.stripe_events set status = p_status, error = left(p_error, 500),
         processed_at = case when p_status in ('processed', 'ignored') then now() else processed_at end
   where id = p_id;
$$;

-- 5. Pago confirmado → pedido -------------------------------------------------------------------
-- p = {session_id, payment_intent, email, name, phone, shipping_address, amount_total, amount_tax,
--      amount_shipping, shipping_method_id, method_label, fee_cents}
create or replace function public.checkout_complete(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.checkouts; v_order uuid; v_number bigint; v_customer uuid; v_email text; v_ship integer; v_tax integer;
  v_total integer; v_attention text; v_ship_name text; v_stock text; v_pct numeric; l jsonb; v_item uuid;
  v_disc jsonb; v_elig_total integer; v_left integer; v_line_disc integer; v_i integer := 0; v_n integer;
  v_line_total integer; v_policy uuid; v_months integer; v_cost record; v_payment uuid; v_paid_at timestamptz := now();
begin
  select id, order_number into v_order, v_number from public.orders where stripe_checkout_session_id = p ->> 'session_id';
  if found then return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'created', false); end if;

  select * into c from public.checkouts where stripe_session_id = p ->> 'session_id' for update;
  if not found then raise exception 'CHECKOUT_NOT_FOUND' using errcode = 'P0001'; end if;

  v_email := nullif(lower(trim(p ->> 'email')), '');
  v_ship := greatest(coalesce((p ->> 'amount_shipping')::integer, 0), 0);
  v_tax := greatest(coalesce((p ->> 'amount_tax')::integer, 0), 0);
  v_total := c.subtotal_cents - c.discount_cents + v_ship + v_tax;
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
    shipping_address, locale, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents,
    discount_id, discount_code, shipping_method_id, shipping_method_name, payment_provider, payment_method_label,
    stripe_checkout_session_id, stripe_payment_intent_id, checkout_id, needs_attention, attention_reason, paid_at)
  values ('web', 'paid', 'paid', v_customer, v_email, nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'name'), ''),
    p -> 'shipping_address', c.locale, c.subtotal_cents, c.discount_cents, v_ship, v_tax, v_total,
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

-- 6. Página de "gracias": datos mínimos y públicos de un pedido recién pagado --------------------
create or replace function public.checkout_receipt(p_session text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when o.id is null then jsonb_build_object('status', c.status)
         else jsonb_build_object('status', 'paid', 'order_number', o.order_number, 'total_cents', o.total_cents,
                'email', regexp_replace(o.email::text, '^(.).*(@.*)$', '\1•••\2')) end
    from public.checkouts c left join public.orders o on o.id = c.order_id
   where c.stripe_session_id = p_session;
$$;

-- 7. La tienda puede habilitar el pago cuando el sistema verificó Stripe -------------------------
create or replace function public.system_set_payments_ready(p_ready boolean)
returns void language sql security definer set search_path = '' as $$
  update public.business_settings set payments_ready = p_ready, updated_at = now() where id = 1;
$$;

-- Sesión de Stripe de un cobro todavía abierto (para cerrarla cuando la clienta vuelve atrás).
create or replace function public.checkout_session_of(p_checkout uuid)
returns text language sql stable security definer set search_path = '' as $$
  select stripe_session_id from public.checkouts where id = p_checkout and status = 'open';
$$;

create or replace function public.system_tax_mode()
returns text language sql stable security definer set search_path = '' as $$
  select tax_mode from public.business_settings where id = 1;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.system_tax_mode()', 'public.checkout_session_of(uuid)',
    'public._discount_quote(text, jsonb, text, integer)', 'public.checkout_start(jsonb)',
    'public.checkout_attach_session(uuid, text)', 'public.checkout_abandon(uuid, public.checkout_status)',
    'public.checkout_by_session(text)', 'public.stripe_event_claim(text, text)',
    'public.stripe_event_done(text, text, text)', 'public.checkout_complete(jsonb)',
    'public.checkout_receipt(text)', 'public.system_set_payments_ready(boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
