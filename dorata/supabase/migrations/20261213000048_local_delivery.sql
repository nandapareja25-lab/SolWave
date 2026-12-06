-- Entrega local gratis (a domicilio) dentro de 20 millas de Dover, NJ (07801), además de la recogida gratis.
-- La zona es una lista de códigos postales (centroides a ≤ 20 millas en línea recta) editable desde el panel.

alter table public.checkouts drop constraint if exists checkouts_delivery_mode_check;
alter table public.checkouts add constraint checkouts_delivery_mode_check check (delivery_mode in ('ship', 'pickup', 'local'));
alter table public.orders drop constraint if exists orders_delivery_mode_check;
alter table public.orders add constraint orders_delivery_mode_check check (delivery_mode in ('ship', 'pickup', 'local'));

alter table public.shipping_settings
  add column if not exists local_center_zip text check (local_center_zip ~ '^\d{5}$'),
  add column if not exists local_radius_miles integer check (local_radius_miles between 1 and 100),
  add column if not exists local_zips text[] not null default '{}';

update public.shipping_settings set local_center_zip = '07801', local_radius_miles = 20,
  local_zips = string_to_array('07004,07005,07006,07007,07009,07013,07021,07028,07034,07035,07039,07040,07041,07042,07043,07044,07045,07046,07050,07051,07052,07054,07058,07059,07068,07069,07078,07079,07081,07082,07088,07092,07184,07189,07191,07198,07403,07405,07416,07417,07419,07420,07421,07422,07424,07428,07435,07436,07438,07439,07440,07442,07444,07456,07457,07460,07462,07465,07470,07474,07477,07480,07501,07502,07505,07508,07509,07510,07511,07512,07522,07533,07538,07543,07544,07801,07802,07803,07806,07820,07821,07822,07828,07830,07834,07836,07837,07839,07840,07842,07843,07845,07846,07847,07848,07849,07850,07852,07853,07855,07856,07857,07860,07866,07869,07870,07871,07874,07875,07876,07878,07879,07880,07885,07890,07901,07902,07920,07921,07922,07924,07926,07927,07928,07930,07931,07932,07933,07934,07935,07936,07938,07939,07940,07945,07946,07950,07960,07961,07962,07963,07970,07974,07976,07977,07978,07979,07980,07981,07983,07999,08858', ','),
  pickup_area = coalesce(pickup_area, 'Dover, NJ')
 where id = 1;

insert into public.shipping_methods (code, type, price_cents, eta_min_days, eta_max_days, countries, provider, is_active, sort_order)
values ('local_delivery', 'free', 0, 1, 3, array['US'], 'local', false, 1)
on conflict (code) do nothing;
insert into public.shipping_method_translations (shipping_method_id, locale, name, description)
select id, l.locale, l.name, l.descr from public.shipping_methods m,
  (values ('es'::public.locale_code, 'Entrega local gratis', 'Te lo llevamos; coordinamos por WhatsApp.'),
          ('en'::public.locale_code, 'Free local delivery', 'We deliver it; we’ll coordinate on WhatsApp.')) l(locale, name, descr)
 where m.code = 'local_delivery'
on conflict do nothing;

-- ---------- checkout_start: modo 'local' solo con un código postal de la zona ----------
do $mig$
declare v text := pg_get_functiondef('public.checkout_start(jsonb)'::regprocedure); o text;
  steps text[][] := array[
    array['v_mode := case when p -> ''delivery'' ->> ''mode'' = ''pickup'' then ''pickup'' else ''ship'' end;',
          'v_mode := case p -> ''delivery'' ->> ''mode'' when ''pickup'' then ''pickup'' when ''local'' then ''local'' else ''ship'' end;
  if v_mode = ''local'' and not exists (select 1 from public.shipping_settings s
       where s.id = 1 and (p -> ''delivery'' ->> ''zip'') = any (s.local_zips)) then
    raise exception ''LOCAL_ZIP_OUTSIDE'' using errcode = ''P0001'';
  end if;'],
    array['and (case when v_mode = ''pickup'' then m.code = ''pickup'' else m.code <> ''pickup'' end)',
          'and (case when v_mode = ''pickup'' then m.code = ''pickup'' when v_mode = ''local'' then m.code = ''local_delivery''
                else m.code not in (''pickup'', ''local_delivery'') end)'],
    array['case when v_quote is not null then p -> ''delivery'' ->> ''zip'' end,',
          'case when v_quote is not null or v_mode = ''local'' then p -> ''delivery'' ->> ''zip'' end,']
  ];
  i int;
begin
  for i in 1 .. array_length(steps, 1) loop
    o := steps[i][1];
    if position(o in v) = 0 then raise exception 'checkout_start: fragmento % no encontrado', i; end if;
    v := replace(v, o, steps[i][2]);
  end loop;
  execute v;
end $mig$;

-- ---------- Pedido: si la dirección final de una entrega local queda fuera de la zona, se avisa ----------
create or replace function public._orders_shipping_from_checkout()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.checkouts; v_real text; v_zips text[];
begin
  if new.checkout_id is null then return new; end if;
  select * into c from public.checkouts where id = new.checkout_id;
  if not found then return new; end if;
  new.delivery_mode := c.delivery_mode;
  new.quoted_zip := c.ship_zip;
  new.parcel := c.parcel;
  new.quoted_label_cents := (select rate_cents from public.shipping_quotes where id = c.shipping_quote_id);
  v_real := left(regexp_replace(coalesce(new.shipping_address ->> 'postal_code', ''), '\D', '', 'g'), 5);
  if c.delivery_mode = 'local' then
    select local_zips into v_zips from public.shipping_settings where id = 1;
    if not (v_real = any (coalesce(v_zips, '{}'))) then
      new.zip_mismatch := true;
      new.needs_attention := true;
      new.attention_reason := concat_ws(' · ', new.attention_reason,
        format('Entrega local: la dirección del pago (%s) está fuera de la zona. Escríbele para coordinar o enviarlo por USPS',
               coalesce(nullif(v_real, ''), 'sin código')));
    end if;
  elsif c.ship_zip is not null and v_real is distinct from c.ship_zip then
    new.zip_mismatch := true;
    new.needs_attention := true;
    new.attention_reason := concat_ws(' · ', new.attention_reason,
      format('El código postal cambió en el pago (cotizado %s, dirección %s): revisa la diferencia antes de comprar la etiqueta',
             c.ship_zip, coalesce(nullif(v_real, ''), 'sin código')));
  end if;
  return new;
end $$;

-- ---------- Entrega local: se marca entregado sin pasar por "enviado" ----------
do $mig$
declare v text := pg_get_functiondef('public.admin_order_set_status(uuid, public.order_status, text)'::regprocedure);
        o text := 'o.delivery_mode = ''pickup''';
begin
  if position(o in v) = 0 then raise exception 'admin_order_set_status: fragmento no encontrado'; end if;
  execute replace(v, o, 'o.delivery_mode in (''pickup'', ''local'')');
end $mig$;

-- ---------- Carrito: datos de la zona local ----------
do $mig$
declare v text := pg_get_functiondef('public.shipping_quote_lookup(jsonb)'::regprocedure);
  o1 text := 'v_calls integer; v_std public.shipping_methods; v_pick public.shipping_methods;';
  o2 text := '''pickup'', case when v_pick.is_active then';
begin
  if position(o1 in v) = 0 or position(o2 in v) = 0 then raise exception 'shipping_quote_lookup: fragmento no encontrado'; end if;
  v := replace(v, o1, o1 || ' v_loc public.shipping_methods;');
  v := replace(v, '  select * into v_pick from public.shipping_methods where code = ''pickup'';',
    '  select * into v_pick from public.shipping_methods where code = ''pickup'';
  select * into v_loc from public.shipping_methods where code = ''local_delivery'';');
  v := replace(v, o2, '''local'', case when v_loc.is_active then jsonb_build_object(''center'', s.local_center_zip, ''area'', s.pickup_area,
      ''radius'', s.local_radius_miles, ''zips'', to_jsonb(s.local_zips), ''eta_min_days'', v_loc.eta_min_days,
      ''eta_max_days'', v_loc.eta_max_days) end,
    ' || o2);
  execute v;
end $mig$;
