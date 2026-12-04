-- =============================================================================
-- MAXLO v1.0 · Entrega D — Correos de pedido (Resend). Solo el servidor los usa.
-- =============================================================================
-- Datos mínimos para el correo de un pedido (sin costos ni notas internas).
create or replace function public.order_email_data(p_order uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_number', o.order_number, 'email', o.email::text, 'name', o.customer_name, 'status', o.status,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'shipping_cents', o.shipping_cents,
    'tax_cents', o.tax_cents, 'total_cents', o.total_cents, 'shipping_address', o.shipping_address,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'variant', i.variant_title,
                'quantity', i.quantity, 'total_cents', i.line_total_cents, 'warranty_months', i.warranty_months) order by i.created_at), '[]')
                from public.order_items i where i.order_id = o.id),
    'shipment', (select jsonb_build_object('carrier', s.carrier, 'tracking_number', s.tracking_number, 'tracking_url', s.tracking_url)
                   from public.shipments s where s.order_id = o.id order by s.created_at desc limit 1),
    'store', (select jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name)
                from public.store_settings s where s.id = 1))
  from public.orders o where o.id = p_order;
$$;

create or replace function public.system_set_email_ready(p_ready boolean)
returns void language sql security definer set search_path = '' as $$
  update public.business_settings set email_ready = p_ready, updated_at = now() where id = 1;
$$;

revoke all on function public.order_email_data(uuid) from public, anon, authenticated;
revoke all on function public.system_set_email_ready(boolean) from public, anon, authenticated;
grant execute on function public.order_email_data(uuid) to service_role;
grant execute on function public.system_set_email_ready(boolean) to service_role;
