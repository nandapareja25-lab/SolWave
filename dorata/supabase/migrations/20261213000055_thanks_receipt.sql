-- Página de agradecimiento: recibo completo SOLO si Stripe ya confirmó el pago (pedido con paid_at).
-- El identificador es la sesión de Stripe (cs_…, aleatoria y larga); no se acepta el número de pedido.
-- El detalle se muestra durante 72 horas después del pago; luego solo el número (la clienta usa "Mi pedido").
-- Nunca se devuelven la dirección completa, el teléfono ni el correo completo.
create or replace function public.checkout_receipt(p_session text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when o.id is null or o.paid_at is null then jsonb_build_object('status', c.status)
    when o.paid_at < now() - interval '72 hours' then jsonb_build_object('status', 'paid', 'order_number', o.order_number, 'expired', true)
    else jsonb_build_object(
      'status', 'paid', 'expired', false,
      'order_number', o.order_number, 'total_cents', o.total_cents,
      'email', regexp_replace(o.email::text, '^(.).*(@.*)$', '\1•••\2'),
      'first_name', nullif(split_part(trim(coalesce(o.customer_name, '')), ' ', 1), ''),
      'subtotal_cents', o.subtotal_cents, 'addons_cents', o.addons_cents, 'discount_cents', o.discount_cents,
      'discount_code', o.discount_code, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents,
      'delivery_mode', coalesce(o.delivery_mode, 'ship'), 'shipping_method', o.shipping_method_name,
      'city', nullif(concat_ws(', ', o.shipping_address ->> 'city', o.shipping_address ->> 'state'), ''),
      'eta', (select jsonb_build_object('min', m.eta_min_days, 'max', m.eta_max_days)
                from public.shipping_methods m where m.code = 'standard'),
      'local_days', (select to_jsonb(s.local_days) from public.shipping_settings s where s.id = 1),
      'items', (select coalesce(jsonb_agg(jsonb_build_object(
                  'name', coalesce(pt.name, i.product_name), 'variant', i.variant_title, 'quantity', i.quantity,
                  'total_cents', i.line_total_cents, 'warranty_months', i.warranty_months,
                  'image', (select coalesce(pm.variants ->> '400', pm.variants ->> '800', pm.storage_path)
                              from public.product_media pm
                             where pm.product_id = i.product_id and pm.kind = 'image'
                             order by (pm.variant_id = i.variant_id) desc nulls last, pm.position limit 1))
                  order by i.created_at), '[]'::jsonb)
                  from public.order_items i
                  left join public.product_translations pt on pt.product_id = i.product_id
                       and pt.locale::text = coalesce(o.locale, 'es')
                 where i.order_id = o.id),
      'addons', (select coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'quantity', a.quantity, 'total_cents', a.line_total_cents)), '[]'::jsonb)
                   from public.order_addons a where a.order_id = o.id and a.quantity > 0))
  end
    from public.checkouts c left join public.orders o on o.id = c.order_id
   where c.stripe_session_id = p_session;
$$;
revoke all on function public.checkout_receipt(text) from public, anon, authenticated;
grant execute on function public.checkout_receipt(text) to service_role;
