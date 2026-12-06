-- =====================================================================================
-- Envíos automáticos con EasyPost (USPS Ground Advantage) — sin mensualidad.
--  · Ajustes de envío (origen, validez de tarifas, tope mensual de cotizaciones) y cajas configurables.
--  · Caché de cotizaciones por (origen, 3 primeros dígitos del destino, peso, medidas, servicio).
--  · El precio del envío lo calcula SIEMPRE la base con una cotización vigente; el navegador solo da el ZIP.
--  · Recogida local gratis como método propio (code 'pickup').
--  · Etiquetas: borrador (tarifa real) → compra con clic → seguimiento por webhook → correo "va en camino".
--  · Contabilidad: la etiqueta sale del saldo prepagado de EasyPost (1020); los reembolsos la devuelven.
-- =====================================================================================

-- ---------- Ajustes y cajas ----------
create table public.shipping_settings (
  id smallint primary key default 1 check (id = 1),
  origin_name text, origin_company text, origin_street1 text, origin_street2 text,
  origin_city text, origin_state text check (origin_state is null or origin_state ~ '^[A-Z]{2}$'),
  origin_zip text check (origin_zip is null or origin_zip ~ '^\d{5}$'), origin_phone text,
  default_item_weight_oz numeric(6,2) not null default 1 check (default_item_weight_oz > 0 and default_item_weight_oz <= 80),
  quote_ttl_hours integer not null default 72 check (quote_ttl_hours between 1 and 720),
  rates_valid_from timestamptz not null default now(),
  max_quote_calls_month integer not null default 300 check (max_quote_calls_month between 0 and 100000),
  pickup_area text, pickup_note_es text, pickup_note_en text,
  updated_at timestamptz not null default now(), updated_by uuid
);
insert into public.shipping_settings (id) values (1);

create table public.shipping_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  length_in numeric(5,2) not null check (length_in > 0 and length_in <= 30),
  width_in numeric(5,2) not null check (width_in > 0 and width_in <= 30),
  height_in numeric(5,2) not null check (height_in > 0 and height_in <= 30),
  empty_weight_oz numeric(6,2) not null check (empty_weight_oz >= 0 and empty_weight_oz <= 160),
  max_items integer not null default 4 check (max_items between 1 and 100),
  is_active boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
-- Valores de ejemplo, INACTIVOS: la dueña confirma medidas y peso reales desde el panel antes de usarlos.
insert into public.shipping_packages (name, length_in, width_in, height_in, empty_weight_oz, max_items, is_active, sort_order)
values ('Caja pequeña (por confirmar)', 6, 4, 2, 3, 4, false, 1);

-- ---------- Caché de cotizaciones y uso de la API ----------
create table public.shipping_quotes (
  id uuid primary key default gen_random_uuid(),
  carrier text not null default 'USPS', service text not null default 'GroundAdvantage',
  origin_zip text not null, dest_zip3 text not null check (dest_zip3 ~ '^\d{3}$'), sample_zip text not null,
  weight_oz integer not null, length_in numeric(5,2) not null, width_in numeric(5,2) not null, height_in numeric(5,2) not null,
  rate_cents integer not null check (rate_cents > 0), delivery_days integer,
  fetched_at timestamptz not null default now(), expires_at timestamptz not null, hits integer not null default 0
);
create unique index shipping_quotes_key on public.shipping_quotes (service, origin_zip, dest_zip3, weight_oz, length_in, width_in, height_in);

create table public.shipping_api_calls (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('quote', 'label_rates', 'label_buy', 'refund', 'tracker')),
  ok boolean not null, detail text, created_at timestamptz not null default now()
);
create index shipping_api_calls_month on public.shipping_api_calls (created_at, kind);

-- ---------- Métodos: USPS calculado + recogida local ----------
update public.shipping_methods set provider = 'easypost', provider_service_code = 'GroundAdvantage', price_cents = 0
 where code = 'standard';
insert into public.shipping_methods (code, type, price_cents, eta_min_days, eta_max_days, countries, provider, is_active, sort_order)
values ('pickup', 'free', 0, null, null, array['US'], 'pickup', false, 0)
on conflict (code) do nothing;
insert into public.shipping_method_translations (shipping_method_id, locale, name, description)
select id, l.locale, l.name, l.descr from public.shipping_methods m,
  (values ('es'::public.locale_code, 'Recogida local (gratis)', 'Coordinamos por WhatsApp el día y el lugar.'),
          ('en'::public.locale_code, 'Local pickup (free)', 'We’ll arrange the day and place on WhatsApp.')) l(locale, name, descr)
 where m.code = 'pickup'
on conflict do nothing;
insert into public.shipping_method_translations (shipping_method_id, locale, name, description)
select id, 'en', 'USPS Ground Advantage', 'Tracked delivery' from public.shipping_methods where code = 'standard'
on conflict do nothing;
update public.shipping_method_translations t set name = 'USPS Ground Advantage'
  from public.shipping_methods m where m.id = t.shipping_method_id and m.code = 'standard' and t.locale = 'es' and t.name is null;

-- ---------- Checkout y pedido: guardan la cotización usada ----------
alter table public.checkouts
  add column delivery_mode text not null default 'ship' check (delivery_mode in ('ship', 'pickup')),
  add column ship_zip text, add column shipping_quote_id uuid references public.shipping_quotes(id) on delete set null,
  add column parcel jsonb;
alter table public.orders
  add column delivery_mode text not null default 'ship' check (delivery_mode in ('ship', 'pickup')),
  add column quoted_zip text, add column quoted_label_cents integer, add column parcel jsonb,
  add column zip_mismatch boolean not null default false;

-- ---------- Etiquetas ----------
alter table public.shipments
  add column provider text not null default 'manual',
  add column easypost_shipment_id text unique, add column rate_id text, add column label_url text,
  add column tracker_id text, add column tracking_status text, add column tracking_updated_at timestamptz,
  add column refund_status text check (refund_status in ('submitted', 'refunded', 'rejected')),
  add column refund_requested_at timestamptz, add column label_refunded_at timestamptz, add column label_refund_cents integer;
create index shipments_tracker on public.shipments (tracker_id) where tracker_id is not null;
create index shipments_tracking on public.shipments (tracking_number) where tracking_number is not null;

create table public.label_drafts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  easypost_shipment_id text not null, rate_id text not null, rate_cents integer not null check (rate_cents > 0),
  service text not null, to_zip text, parcel jsonb not null, created_at timestamptz not null default now()
);

create table public.easypost_events (
  id text primary key, type text not null, status text not null default 'processing', error text,
  received_at timestamptz not null default now()
);

alter table public.shipping_settings enable row level security;
alter table public.shipping_packages enable row level security;
alter table public.shipping_quotes enable row level security;
alter table public.shipping_api_calls enable row level security;
alter table public.label_drafts enable row level security;
alter table public.easypost_events enable row level security;
create policy "admin all shipping_settings" on public.shipping_settings for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin all shipping_packages" on public.shipping_packages for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "staff read shipping_quotes" on public.shipping_quotes for select to authenticated using ((select public.is_staff()));
create policy "staff read shipping_api_calls" on public.shipping_api_calls for select to authenticated using ((select public.is_staff()));
create policy "staff read label_drafts" on public.label_drafts for select to authenticated using ((select public.is_staff()));
create policy "admin read easypost_events" on public.easypost_events for select to authenticated using ((select public.is_admin()));

insert into public.accounts (code, name, type, is_contra, sort_order)
values ('1020', 'Saldo prepagado de EasyPost', 'asset', false, 25) on conflict (code) do nothing;
alter table public.journal_entries drop constraint if exists journal_entries_kind_check;
alter table public.journal_entries add constraint journal_entries_kind_check check (kind = any (array[
  'owner_contribution', 'owner_draw', 'llc_formation', 'stripe_payout', 'tax_payment', 'opening', 'adjustment', 'other', 'easypost_topup']));

-- ---------- Paquete y cotización (fuente única de verdad) ----------
/** Caja y peso del paquete para unas piezas: la caja activa más pequeña que las admite; peso redondeado hacia arriba en oz. */
create or replace function public._shipping_parcel(p_lines jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_jewels integer; v_items_oz numeric; v_default numeric; b public.shipping_packages;
begin
  select default_item_weight_oz into v_default from public.shipping_settings where id = 1;
  select coalesce(sum((e ->> 'quantity')::integer), 0),
         coalesce(sum((e ->> 'quantity')::integer * coalesce(coalesce(v.weight_grams, pr.weight_grams) / 28.3495, v_default)), 0)
    into v_jewels, v_items_oz
    from jsonb_array_elements(p_lines) e
    left join public.product_variants v on v.id = (e ->> 'variant_id')::uuid
    left join public.products pr on pr.id = v.product_id;
  if v_jewels < 1 then return null; end if;
  select * into b from public.shipping_packages where is_active and max_items >= v_jewels order by max_items, sort_order limit 1;
  if not found then select * into b from public.shipping_packages where is_active order by max_items desc, sort_order limit 1; end if;
  if not found then return null; end if;
  return jsonb_build_object('package_id', b.id, 'package', b.name, 'jewels', v_jewels,
    'weight_oz', greatest(1, ceil(b.empty_weight_oz + v_items_oz))::integer,
    'length_in', b.length_in, 'width_in', b.width_in, 'height_in', b.height_in);
end $$;

/** Cotización vigente para ese destino y paquete: mismo origen, peso, medidas y servicio; no vencida ni anterior a "Renovar tarifas". */
create or replace function public._shipping_valid_quote(p_zip text, p_parcel jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', q.id, 'rate_cents', q.rate_cents, 'delivery_days', q.delivery_days, 'fetched_at', q.fetched_at)
    from public.shipping_quotes q, public.shipping_settings s
   where s.id = 1 and p_zip ~ '^\d{5}$' and p_parcel is not null
     and q.service = 'GroundAdvantage' and q.origin_zip = s.origin_zip and q.dest_zip3 = left(p_zip, 3)
     and q.weight_oz = (p_parcel ->> 'weight_oz')::integer and q.length_in = (p_parcel ->> 'length_in')::numeric
     and q.width_in = (p_parcel ->> 'width_in')::numeric and q.height_in = (p_parcel ->> 'height_in')::numeric
     and q.expires_at > now() and q.fetched_at >= s.rates_valid_from
   limit 1
$$;

/** Para el carrito: ¿hay cotización guardada?, y si no, todo lo necesario para pedirla (solo servidor). */
create or replace function public.shipping_quote_lookup(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_zip text := p ->> 'zip'; v_lines jsonb; v_parcel jsonb; v_quote jsonb; s public.shipping_settings;
        v_calls integer; v_std public.shipping_methods; v_pick public.shipping_methods;
begin
  select * into s from public.shipping_settings where id = 1;
  select * into v_std from public.shipping_methods where code = 'standard';
  select * into v_pick from public.shipping_methods where code = 'pickup';
  select coalesce(jsonb_agg(jsonb_build_object('variant_id', v.id, 'quantity', least(greatest((e ->> 'quantity')::integer, 1), 20))), '[]'::jsonb)
    into v_lines
    from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) e
    join public.product_variants v on v.id = (e ->> 'variant_id')::uuid and v.is_active;
  v_parcel := public._shipping_parcel(v_lines);
  if v_zip ~ '^\d{5}$' and v_parcel is not null then
    v_quote := public._shipping_valid_quote(v_zip, v_parcel);
    if v_quote is not null then update public.shipping_quotes set hits = hits + 1 where id = (v_quote ->> 'id')::uuid; end if;
  end if;
  select count(*) into v_calls from public.shipping_api_calls
   where kind = 'quote' and created_at >= date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York';
  return jsonb_build_object(
    'ship_active', coalesce(v_std.is_active and v_std.provider = 'easypost', false),
    'ready', s.origin_zip is not null and s.origin_street1 is not null and v_parcel is not null,
    'parcel', v_parcel, 'quote', v_quote, 'can_fetch', v_calls < s.max_quote_calls_month,
    'origin', jsonb_build_object('name', s.origin_name, 'company', s.origin_company, 'street1', s.origin_street1,
      'street2', s.origin_street2, 'city', s.origin_city, 'state', s.origin_state, 'zip', s.origin_zip, 'phone', s.origin_phone),
    'free_over_cents', v_std.free_over_cents, 'eta_min_days', v_std.eta_min_days, 'eta_max_days', v_std.eta_max_days,
    'pickup', case when v_pick.is_active then jsonb_build_object('area', s.pickup_area,
      'note_es', s.pickup_note_es, 'note_en', s.pickup_note_en) end);
end $$;

create or replace function public.shipping_quote_store(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.shipping_settings; v_parcel jsonb := p -> 'parcel'; v_id uuid;
begin
  select * into s from public.shipping_settings where id = 1;
  if (p ->> 'zip') !~ '^\d{5}$' or (p ->> 'rate_cents')::integer <= 0 then raise exception 'INVALID_QUOTE' using errcode = 'P0001'; end if;
  insert into public.shipping_quotes (service, origin_zip, dest_zip3, sample_zip, weight_oz, length_in, width_in, height_in,
                                      rate_cents, delivery_days, fetched_at, expires_at)
  values ('GroundAdvantage', s.origin_zip, left(p ->> 'zip', 3), p ->> 'zip', (v_parcel ->> 'weight_oz')::integer,
          (v_parcel ->> 'length_in')::numeric, (v_parcel ->> 'width_in')::numeric, (v_parcel ->> 'height_in')::numeric,
          (p ->> 'rate_cents')::integer, nullif(p ->> 'delivery_days', '')::integer, now(), now() + make_interval(hours => s.quote_ttl_hours))
  on conflict (service, origin_zip, dest_zip3, weight_oz, length_in, width_in, height_in) do update set
    sample_zip = excluded.sample_zip, rate_cents = excluded.rate_cents, delivery_days = excluded.delivery_days,
    fetched_at = excluded.fetched_at, expires_at = excluded.expires_at, hits = 0
  returning id into v_id;
  return public._shipping_valid_quote(p ->> 'zip', v_parcel);
end $$;

create or replace function public.shipping_api_log(p_kind text, p_ok boolean, p_detail text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.shipping_api_calls (kind, ok, detail) values (p_kind, p_ok, left(p_detail, 300));
$$;

-- ---------- El pedido hereda la cotización y marca si el ZIP cambió en Stripe ----------
create or replace function public._orders_shipping_from_checkout()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.checkouts; v_real text;
begin
  if new.checkout_id is null then return new; end if;
  select * into c from public.checkouts where id = new.checkout_id;
  if not found then return new; end if;
  new.delivery_mode := c.delivery_mode;
  new.quoted_zip := c.ship_zip;
  new.parcel := c.parcel;
  new.quoted_label_cents := (select rate_cents from public.shipping_quotes where id = c.shipping_quote_id);
  v_real := left(regexp_replace(coalesce(new.shipping_address ->> 'postal_code', ''), '\D', '', 'g'), 5);
  if c.ship_zip is not null and v_real is distinct from c.ship_zip then
    new.zip_mismatch := true;
    new.needs_attention := true;
    new.attention_reason := concat_ws(' · ', new.attention_reason,
      format('El código postal cambió en el pago (cotizado %s, dirección %s): revisa la diferencia antes de comprar la etiqueta',
             c.ship_zip, coalesce(nullif(v_real, ''), 'sin código')));
  end if;
  return new;
end $$;
create trigger orders_shipping_from_checkout before insert on public.orders
  for each row execute function public._orders_shipping_from_checkout();

-- ---------- checkout_start: usa la cotización vigente y respeta la forma de entrega ----------
do $mig$
declare v text := pg_get_functiondef('public.checkout_start(jsonb)'::regprocedure); o text;
  procedure_steps text[][] := array[
    array['a record; ad public.store_addons; v_free_stock numeric;
begin',
          'a record; ad public.store_addons; v_free_stock numeric;
  v_mode text; v_parcel jsonb; v_quote jsonb;
begin'],
    array['  select coalesce(jsonb_agg(jsonb_build_object(',
          '  v_mode := case when p -> ''delivery'' ->> ''mode'' = ''pickup'' then ''pickup'' else ''ship'' end;
  if v_mode = ''ship'' and exists (select 1 from public.shipping_methods where is_active and provider = ''easypost'') then
    v_parcel := public._shipping_parcel(v_lines);
    v_quote := public._shipping_valid_quote(p -> ''delivery'' ->> ''zip'', v_parcel);
    if v_quote is null then raise exception ''SHIPPING_QUOTE_REQUIRED'' using errcode = ''P0001''; end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('],
    array['then 0 else m.price_cents end,',
          'then 0 when m.provider = ''easypost'' then (v_quote ->> ''rate_cents'')::integer else m.price_cents end,'],
    array['where m.is_active and ''US'' = any (m.countries)',
          'where m.is_active and ''US'' = any (m.countries)
     and (case when v_mode = ''pickup'' then m.code = ''pickup'' else m.code <> ''pickup'' end)
     and (m.provider <> ''easypost'' or v_quote is not null)'],
    array['expires_at, client_ip_hash, addons_cents)',
          'expires_at, client_ip_hash, addons_cents, delivery_mode, ship_zip, shipping_quote_id, parcel)'],
    array['v_expires, left(p ->> ''ip_hash'', 128), v_addons_cents)',
          'v_expires, left(p ->> ''ip_hash'', 128), v_addons_cents, v_mode,
          case when v_quote is not null then p -> ''delivery'' ->> ''zip'' end, (v_quote ->> ''id'')::uuid, v_parcel)'],
    array['''addons_cents'', v_addons_cents);',
          '''addons_cents'', v_addons_cents, ''delivery_mode'', v_mode);']
  ];
  i int;
begin
  for i in 1 .. array_length(procedure_steps, 1) loop
    o := procedure_steps[i][1];
    if position(o in v) = 0 then raise exception 'checkout_start: fragmento % no encontrado', i; end if;
    v := replace(v, o, procedure_steps[i][2]);
  end loop;
  execute v;
end $mig$;

-- ---------- Recogida local: se entrega en persona sin pasar por "enviado" ----------
do $mig$
declare v text := pg_get_functiondef('public.admin_order_set_status(uuid, public.order_status, text)'::regprocedure);
        o text := 'and p_status = ''delivered'' and o.channel = ''in_person''))';
begin
  if position(o in v) = 0 then raise exception 'admin_order_set_status: fragmento no encontrado'; end if;
  execute replace(v, o, 'and p_status = ''delivered'' and (o.channel = ''in_person'' or o.delivery_mode = ''pickup'')))');
end $mig$;

-- ---------- "Marcar enviado" a mano: si ya hay etiqueta comprada, la completa en vez de duplicarla ----------
create or replace function public.admin_order_ship(p_order uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_url text := nullif(trim(p ->> 'tracking_url'), ''); v_ship uuid;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status not in ('paid', 'preparing') then raise exception 'INVALID_TRANSITION' using errcode = 'P0001'; end if;
  if v_url is not null and v_url !~ '^https://' then raise exception 'INVALID_URL' using errcode = 'P0001'; end if;
  select id into v_ship from public.shipments
   where order_id = p_order and provider = 'easypost' and shipped_at is null and refund_status is null limit 1;
  if v_ship is not null then
    update public.shipments set shipped_at = now() where id = v_ship;
  else
    insert into public.shipments (order_id, carrier, service, tracking_number, tracking_url, label_cost_cents, shipped_at)
    values (p_order, nullif(trim(p ->> 'carrier'), ''), nullif(trim(p ->> 'service'), ''), nullif(trim(p ->> 'tracking_number'), ''),
            v_url, nullif(p ->> 'label_cost_cents', '')::integer, now());
  end if;
  update public.orders set status = 'shipped', shipped_at = now(), updated_at = now() where id = p_order;
  insert into public.order_events (order_id, type, from_status, to_status, message, is_internal, actor_id)
  values (p_order, 'status_changed', o.status, 'shipped',
          concat_ws(' · ', 'Enviado', nullif(trim(p ->> 'carrier'), ''), nullif(trim(p ->> 'tracking_number'), '')), false, (select auth.uid()));
end $$;

-- ---------- Etiquetas desde el panel ----------
create or replace function public.admin_label_draft_set(p_order uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.label_drafts (order_id, easypost_shipment_id, rate_id, rate_cents, service, to_zip, parcel)
  values (p_order, p ->> 'shipment_id', p ->> 'rate_id', (p ->> 'rate_cents')::integer, p ->> 'service', p ->> 'to_zip', p -> 'parcel')
  on conflict (order_id) do update set easypost_shipment_id = excluded.easypost_shipment_id, rate_id = excluded.rate_id,
    rate_cents = excluded.rate_cents, service = excluded.service, to_zip = excluded.to_zip, parcel = excluded.parcel, created_at = now();
end $$;

create or replace function public.admin_label_record_purchase(p_order uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_id uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into public.shipments (order_id, provider, carrier, service, tracking_number, tracking_url, label_cost_cents,
                                easypost_shipment_id, rate_id, label_url, tracker_id, tracking_status, tracking_updated_at)
  values (p_order, 'easypost', 'USPS', p ->> 'service', p ->> 'tracking_number', p ->> 'tracking_url', (p ->> 'label_cost_cents')::integer,
          p ->> 'shipment_id', p ->> 'rate_id', p ->> 'label_url', p ->> 'tracker_id', 'pre_transit', now())
  on conflict (easypost_shipment_id) do nothing
  returning id into v_id;
  if v_id is null then return (select id from public.shipments where easypost_shipment_id = p ->> 'shipment_id'); end if;
  delete from public.label_drafts where order_id = p_order;
  if o.status = 'paid' then update public.orders set status = 'preparing', updated_at = now() where id = p_order; end if;
  insert into public.order_events (order_id, type, from_status, to_status, message, is_internal, actor_id)
  values (p_order, 'note', o.status, case when o.status = 'paid' then 'preparing' else o.status end,
          format('Etiqueta USPS comprada · %s · $%s', p ->> 'tracking_number', to_char((p ->> 'label_cost_cents')::numeric / 100, 'FM999990.00')),
          true, (select auth.uid()));
  return v_id;
end $$;

create or replace function public._label_refund_apply(p_shipment uuid, p_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.shipments;
begin
  select * into s from public.shipments where id = p_shipment for update;
  if not found or p_status not in ('submitted', 'refunded', 'rejected') then return null; end if;
  if s.refund_status = 'refunded' then return s.order_id; end if; -- definitivo: no se registra dos veces
  update public.shipments set refund_status = p_status,
    refund_requested_at = coalesce(refund_requested_at, now()),
    label_refunded_at = case when p_status = 'refunded' then now() end,
    label_refund_cents = case when p_status = 'refunded' then label_cost_cents end
   where id = p_shipment;
  if p_status is distinct from s.refund_status then
    insert into public.order_events (order_id, type, message, is_internal)
    values (s.order_id, 'note', case p_status when 'submitted' then 'Reembolso de etiqueta solicitado a USPS'
                                              when 'refunded' then format('Etiqueta reembolsada: $%s volvió al saldo de EasyPost', to_char(s.label_cost_cents::numeric / 100, 'FM999990.00'))
                                              else 'USPS rechazó el reembolso de la etiqueta (el paquete ya se movió)' end, true);
  end if;
  return s.order_id;
end $$;

create or replace function public.admin_label_refund_set(p_shipment uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform public._label_refund_apply(p_shipment, p_status);
end $$;

-- ---------- Avisos de EasyPost (solo servidor, con firma verificada) ----------
create or replace function public.easypost_event_claim(p_id text, p_type text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.easypost_events (id, type) values (left(p_id, 100), left(p_type, 60));
  return true;
exception when unique_violation then
  return (select status = 'failed' from public.easypost_events where id = p_id);
end $$;

create or replace function public.easypost_event_done(p_id text, p_status text, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.easypost_events set status = p_status, error = left(p_error, 300) where id = p_id;
$$;

/** Seguimiento: primer escaneo de USPS → "enviado" (y correo); entregado → "entregado". Devuelve si hay que mandar el correo. */
create or replace function public.easypost_tracker_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.shipments; o public.orders; v_status text := p ->> 'status'; v_shipped boolean := false;
begin
  select * into s from public.shipments
   where (tracker_id is not null and tracker_id = p ->> 'tracker_id')
      or (p ->> 'tracking_code' is not null and tracking_number = p ->> 'tracking_code' and provider = 'easypost')
   order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('found', false); end if;
  update public.shipments set tracking_status = v_status, tracking_updated_at = now(),
         tracker_id = coalesce(tracker_id, p ->> 'tracker_id') where id = s.id;
  select * into o from public.orders where id = s.order_id for update;
  if v_status in ('in_transit', 'out_for_delivery', 'available_for_pickup', 'delivered') and o.status in ('paid', 'preparing') then
    update public.shipments set shipped_at = coalesce(shipped_at, now()) where id = s.id;
    update public.orders set status = 'shipped', shipped_at = now(), updated_at = now() where id = o.id;
    insert into public.order_events (order_id, type, from_status, to_status, message, is_internal)
    values (o.id, 'status_changed', o.status, 'shipped', concat_ws(' · ', 'USPS recibió el paquete', s.tracking_number), false);
    v_shipped := true; o.status := 'shipped';
  end if;
  if v_status = 'delivered' and o.status = 'shipped' then
    update public.orders set status = 'delivered', delivered_at = now(), updated_at = now() where id = o.id;
    update public.shipments set delivered_at = coalesce(delivered_at, now()) where id = s.id;
    insert into public.order_events (order_id, type, from_status, to_status, message, is_internal)
    values (o.id, 'status_changed', 'shipped', 'delivered', 'USPS confirmó la entrega', false);
  elsif v_status in ('return_to_sender', 'failure', 'error') then
    update public.orders set needs_attention = true,
      attention_reason = concat_ws(' · ', attention_reason, 'USPS reporta un problema con el envío (' || v_status || ')') where id = o.id;
  end if;
  return jsonb_build_object('found', true, 'order_id', o.id, 'notify_shipped', v_shipped);
end $$;

create or replace function public.easypost_refund_update(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.shipments
   where provider = 'easypost' and (easypost_shipment_id = p ->> 'shipment_id' or tracking_number = p ->> 'tracking_code')
   order by created_at desc limit 1;
  if v_id is null then return null; end if;
  return public._label_refund_apply(v_id, p ->> 'status');
end $$;

-- ---------- Contabilidad ----------
do $mig$
declare v text := pg_get_functiondef('public._journal(date, date)'::regprocedure);
  o1 text := '(''1000'', -s.label_cost_cents::bigint)';
  o2 text := 'exp as (';
  o3 text := 'union all select * from ship union all';
begin
  if position(o1 in v) = 0 or position(o2 in v) = 0 or position(o3 in v) = 0 then raise exception '_journal: fragmento no encontrado'; end if;
  v := replace(v, o1, '(case when s.provider = ''easypost'' then ''1020'' else ''1000'' end, -s.label_cost_cents::bigint)');
  v := replace(v, o2, 'ship_ref as (
  select (s.label_refunded_at at time zone (select tz from ny))::date, ''envio''::text, ''#'' || o.order_number, ''Reembolso de etiqueta #'' || o.order_number, a, amt
    from public.shipments s join public.orders o on o.id = s.order_id,
         lateral (values (case when s.provider = ''easypost'' then ''1020'' else ''1000'' end, s.label_refund_cents::bigint), (''5020'', -s.label_refund_cents::bigint)) v(a, amt)
   where coalesce(s.label_refund_cents, 0) > 0 and s.label_refunded_at is not null
     and (s.label_refunded_at at time zone (select tz from ny))::date >= p_from
     and (s.label_refunded_at at time zone (select tz from ny))::date < p_to),
exp as (');
  v := replace(v, o3, 'union all select * from ship union all select * from ship_ref union all');
  execute v;
end $mig$;

do $mig$
declare v text := pg_get_functiondef('public.admin_finance_overview'::regproc);
  o text := 'select coalesce(sum(s.label_cost_cents), 0) into v_ship from public.shipments s;';
begin
  if position(o in v) = 0 then raise exception 'admin_finance_overview: fragmento no encontrado'; end if;
  execute replace(v, o, 'select coalesce(sum(s.label_cost_cents - coalesce(s.label_refund_cents, 0)), 0) into v_ship from public.shipments s;');
end $mig$;

-- ---------- Permisos ----------
revoke all on function public._shipping_parcel(jsonb), public._shipping_valid_quote(text, jsonb),
  public.shipping_quote_lookup(jsonb), public.shipping_quote_store(jsonb), public.shipping_api_log(text, boolean, text),
  public._orders_shipping_from_checkout(), public._label_refund_apply(uuid, text),
  public.easypost_event_claim(text, text), public.easypost_event_done(text, text, text),
  public.easypost_tracker_update(jsonb), public.easypost_refund_update(jsonb),
  public.admin_label_draft_set(uuid, jsonb), public.admin_label_record_purchase(uuid, jsonb), public.admin_label_refund_set(uuid, text)
  from public, anon, authenticated;
grant execute on function public.shipping_quote_lookup(jsonb), public.shipping_quote_store(jsonb), public.shipping_api_log(text, boolean, text),
  public.easypost_event_claim(text, text), public.easypost_event_done(text, text, text),
  public.easypost_tracker_update(jsonb), public.easypost_refund_update(jsonb) to service_role;
grant execute on function public.admin_label_draft_set(uuid, jsonb), public.admin_label_record_purchase(uuid, jsonb),
  public.admin_label_refund_set(uuid, text) to authenticated;
grant execute on function public._shipping_parcel(jsonb) to service_role;
