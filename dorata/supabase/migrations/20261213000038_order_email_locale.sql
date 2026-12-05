-- Correos de pedido en el idioma en que se compró (español por defecto, inglés si compró en /en).
create or replace function public.order_email_data(p_order uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_number', o.order_number, 'locale', o.locale, 'email', o.email::text, 'name', o.customer_name, 'status', o.status,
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
