-- 63 · Ubicación fiscal de la recogida: solo ciudad, estado y código postal (nunca la calle).
-- La usa el servidor para que Stripe Tax calcule el impuesto de la recogida en Dover, NJ,
-- sin depender de la dirección de facturación de la clienta y sin exponer la dirección de la dueña.
create or replace function public.checkout_pickup_tax_location()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when origin_city is not null and origin_state is not null and origin_zip is not null
    then jsonb_build_object('city', origin_city, 'state', origin_state, 'postal_code', origin_zip, 'country', 'US') end
    from public.shipping_settings where id = 1;
$$;
revoke all on function public.checkout_pickup_tax_location() from public, anon, authenticated;
grant execute on function public.checkout_pickup_tax_location() to service_role;
