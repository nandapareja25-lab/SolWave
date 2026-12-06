-- Envío con tarifa fija mientras EasyPost no tenga saldo: el método "standard" con provider 'manual' cobra price_cents.
-- checkout_start ya usa price_cents para métodos que no son EasyPost; aquí solo se informa la tarifa al carrito.
create or replace function public.shipping_quote_lookup(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    'flat_cents', case when v_std.is_active and v_std.provider <> 'easypost' then v_std.price_cents end,
    'ready', s.origin_zip is not null and s.origin_street1 is not null and v_parcel is not null,
    'parcel', v_parcel, 'quote', v_quote, 'can_fetch', v_calls < s.max_quote_calls_month,
    'origin', jsonb_build_object('name', s.origin_name, 'company', s.origin_company, 'street1', s.origin_street1,
      'street2', s.origin_street2, 'city', s.origin_city, 'state', s.origin_state, 'zip', s.origin_zip, 'phone', s.origin_phone),
    'free_over_cents', v_std.free_over_cents, 'eta_min_days', v_std.eta_min_days, 'eta_max_days', v_std.eta_max_days,
    'pickup', case when v_pick.is_active then jsonb_build_object('area', s.pickup_area,
      'note_es', s.pickup_note_es, 'note_en', s.pickup_note_en) end);
end $function$;
