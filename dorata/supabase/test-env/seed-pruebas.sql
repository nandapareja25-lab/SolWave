-- =============================================================================
-- DATOS FICTICIOS — SOLO para el proyecto de pruebas «maxlo-pruebas» (dedxtahpsnpdttvumnww).
-- ⛔ NUNCA ejecutar en producción (rsjbhvlfqlpqethplawp). El bloque inicial lo impide:
--    exige que la tienda se llame «Maxlo PRUEBAS», cosa que solo se pone en el proyecto de pruebas.
-- Todo es inventado y está marcado: productos «PRUEBA …», SKU «PR-…», correos @example.com
-- (dominio reservado: ningún correo llega a una persona real), precios de ejemplo sin valor comercial.
-- =============================================================================

begin;

-- Marca del entorno (correo de contacto también ficticio)
update public.store_settings
   set store_name = 'Maxlo PRUEBAS', contact_email = 'pruebas@example.com', store_mode = 'catalog',
       social_links = '{"instagram":"https://www.instagram.com/maxlojewelry","tiktok":"https://www.tiktok.com/@maxlojewelry"}'::jsonb;

do $$ begin
  if (select store_name from public.store_settings limit 1) <> 'Maxlo PRUEBAS' then
    raise exception 'ESTE SCRIPT ES SOLO PARA EL PROYECTO DE PRUEBAS';
  end if;
end $$;

-- Administradora ficticia (sin contraseña: no puede iniciar sesión; solo firma estas acciones)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a001', 'admin-pruebas@example.com')
on conflict (id) do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000a001', 'admin')
on conflict do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000a001', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000a001","aal":"aal2","role":"authenticated"}', true);

do $$
declare
  p record;
begin
  for p in select * from (values
    ('collares-con-dije', 'PRUEBA Collar Singapur + dije trébol', 'prueba-cadena-singapur', 'PR-CAD-01', 8900),
    ('collares-con-dije', 'PRUEBA Collar cartier + dije corazón', 'prueba-cadena-cartier', 'PR-CAD-02', 7400),
    ('dijes', 'PRUEBA Dije trébol', 'prueba-dije-trebol', 'PR-DIJ-01', 3600),
    ('aretes', 'PRUEBA Aretes argolla mediana', 'prueba-aretes-argolla', 'PR-ARE-01', 4200),
    ('aretes', 'PRUEBA Topitos esfera 6 mm', 'prueba-topitos-esfera', 'PR-TOP-01', 2800),
    ('pulseras', 'PRUEBA Pulsera eslabón', 'prueba-pulsera-eslabon', 'PR-PUL-01', 5200),
    ('pulseras', 'PRUEBA Pulsera balinería 4 mm', 'prueba-balineria-4mm', 'PR-BAL-01', 6400),
    ('pulseras', 'PRUEBA Pulsera de hilo con balines', 'prueba-hilo-balines', 'PR-HIL-01', 2400)
  ) as t(cat, name, slug, sku, price)
  loop
    perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', p.cat,
      'translation', jsonb_build_object('name', p.name, 'slug', p.slug,
        'short_description', 'Pieza de prueba con datos ficticios. No está a la venta.'),
      'variants', jsonb_build_array(jsonb_build_object('sku', p.sku, 'title', 'Única', 'price_cents', p.price))));
  end loop;
end $$;
reset role;

update public.products set status = 'active'
 where id in (select product_id from public.product_variants where sku like 'PR-%');
-- Cadenas y dijes no se venden sueltos: el dije de prueba queda como borrador (solo componente)
update public.products set status = 'draft'
 where id in (select product_id from public.product_variants where sku = 'PR-DIJ-01');
-- Tipos dentro de cada categoría (filtros «tipo»)
update public.products p set tags = t.tags
  from (values ('PR-TOP-01', array['topitos']), ('PR-BAL-01', array['balineria']),
               ('PR-HIL-01', array['tejida', 'artesanal']), ('PR-PUL-01', array['oro-laminado'])) as t(sku, tags)
 where p.id = (select product_id from public.product_variants where sku = t.sku);
update public.inventory_levels set on_hand = 12
 where variant_id in (select id from public.product_variants where sku like 'PR-%');
insert into public.variant_costs (variant_id, original_currency, original_amount, is_current)
select id, 'USD', round(price_cents / 100.0 * 0.22, 2), true from public.product_variants where sku like 'PR-%';

-- Envío de prueba (precio de ejemplo)
update public.shipping_methods set is_active = false;
insert into public.shipping_methods (code, type, price_cents, free_over_cents, eta_min_days, eta_max_days, is_active)
values ('prueba_std', 'standard', 599, 10000, 3, 6, true);

-- Ventas ficticias por canales manuales (la web solo entra por Stripe, y aquí Stripe está en modo prueba)
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000a001', true);
do $$
declare
  v_cad uuid := (select id from public.product_variants where sku = 'PR-CAD-01');
  v_are uuid := (select id from public.product_variants where sku = 'PR-ARE-01');
  v_bal uuid := (select id from public.product_variants where sku = 'PR-BAL-01');
  v_top uuid := (select id from public.product_variants where sku = 'PR-TOP-01');
  v_dij uuid := (select id from public.product_variants where sku = 'PR-DIJ-01');
  r jsonb;
begin
  -- 1 · Entregado (con guía)
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'whatsapp', 'customer_name', 'Ana Prueba',
        'email', 'ana.prueba@example.com', 'phone', '+13055550101', 'paid', true, 'method_label', 'Zelle (prueba)',
        'items', jsonb_build_array(jsonb_build_object('variant_id', v_cad, 'quantity', 1, 'unit_price_cents', 8900))));
  perform public.admin_order_set_status((r ->> 'order_id')::uuid, 'preparing');
  perform public.admin_order_ship((r ->> 'order_id')::uuid, jsonb_build_object('carrier', 'USPS', 'tracking_number', 'PRUEBA-9400', 'label_cost_cents', 450));
  perform public.admin_order_set_status((r ->> 'order_id')::uuid, 'delivered');
  perform set_config('t.o_ana', r ->> 'order_id', true);

  -- 2 · Enviado
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'instagram', 'customer_name', 'Bea Prueba',
        'email', 'bea.prueba@example.com', 'instagram', '@bea_prueba', 'paid', true, 'method_label', 'Efectivo (prueba)',
        'items', jsonb_build_array(jsonb_build_object('variant_id', v_bal, 'quantity', 1, 'unit_price_cents', 6400),
                                   jsonb_build_object('variant_id', v_top, 'quantity', 1, 'unit_price_cents', 2800))));
  perform public.admin_order_set_status((r ->> 'order_id')::uuid, 'preparing');
  perform public.admin_order_ship((r ->> 'order_id')::uuid, jsonb_build_object('carrier', 'USPS', 'tracking_number', 'PRUEBA-9401', 'label_cost_cents', 450));
  perform set_config('t.o_bea', r ->> 'order_id', true);

  -- 3 · Pagado, por preparar
  perform public.admin_create_manual_order(jsonb_build_object('channel', 'in_person', 'customer_name', 'Caro Prueba',
        'email', 'caro.prueba@example.com', 'paid', true, 'method_label', 'Efectivo (prueba)',
        'items', jsonb_build_array(jsonb_build_object('variant_id', v_dij, 'quantity', 2, 'unit_price_cents', 3600))));

  -- 4 · Pendiente de pago
  perform public.admin_create_manual_order(jsonb_build_object('channel', 'tiktok', 'customer_name', 'Dani Prueba',
        'email', 'dani.prueba@example.com', 'paid', false,
        'items', jsonb_build_array(jsonb_build_object('variant_id', v_are, 'quantity', 1, 'unit_price_cents', 4200))));

  -- 5 · Reembolso parcial (pieza rayada)
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'whatsapp', 'customer_name', 'Eli Prueba',
        'email', 'eli.prueba@example.com', 'paid', true, 'method_label', 'Zelle (prueba)',
        'items', jsonb_build_array(jsonb_build_object('variant_id', v_are, 'quantity', 1, 'unit_price_cents', 4200))));
  perform public.admin_order_refund((r ->> 'order_id')::uuid, 1000, 'Prueba: pieza rayada', false);

  -- 6 · Cancelado (no respondió)
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'instagram', 'customer_name', 'Fer Prueba',
        'email', 'fer.prueba@example.com', 'paid', false,
        'items', jsonb_build_array(jsonb_build_object('variant_id', v_top, 'quantity', 1, 'unit_price_cents', 2800))));
  perform public.admin_order_cancel((r ->> 'order_id')::uuid, 'Prueba: no respondió');

  -- Devolución por cambio de opinión (14 días) sobre el pedido entregado de Ana
  perform public.admin_create_return(current_setting('t.o_ana')::uuid,
    (select id from public.order_items where order_id = current_setting('t.o_ana')::uuid limit 1),
    'return', 'change_of_mind', 'Prueba: no era el largo que esperaba');

  -- Cupones de la promoción Instagram (10 %)
  perform public.admin_create_campaign_coupon('instagram_ugc', 10, '@bea_prueba', null, now() + interval '30 days');
  perform public.admin_create_campaign_coupon('instagram_ugc', 10, '@caro_prueba', null, null);
end $$;
reset role;

-- Reclamo de garantía de la clienta (como lo haría desde «Mi pedido»)
select public.public_submit_warranty_claim(
  (select order_number from public.orders where id = (select id from public.orders where customer_name = 'Bea Prueba' limit 1)),
  'bea.prueba@example.com',
  (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id
    join public.product_variants v on v.id = oi.variant_id where o.customer_name = 'Bea Prueba' and v.sku = 'PR-BAL-01' limit 1),
  'color', 'Prueba: un balín cambió de tono tras dos semanas.', true);

-- Igual que producción: sin banner de lanzamiento; destacados y lista de aviso para ver la tienda llena
update public.announcement_campaigns set is_active = false;
update public.store_settings set newsletter_enabled = true;
update public.products set is_featured = true
 where id in (select product_id from public.product_variants where sku in ('PR-CAD-01', 'PR-ARE-01', 'PR-BAL-01', 'PR-HIL-01'));

commit;
