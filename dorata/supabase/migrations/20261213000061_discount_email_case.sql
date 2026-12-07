-- Códigos de «primera compra» (BIENVENIDA10) y límite por clienta: el correo se compara SIN importar mayúsculas
-- ni espacios. Antes, «ANA@correo.com» no encontraba el pedido pagado de «ana@correo.com» y el código volvía a valer.
-- Solo cambian las dos comparaciones de correo; el resto de la función es idéntico. Grants se conservan (create or replace).
CREATE OR REPLACE FUNCTION public._discount_quote(p_code text, p_lines jsonb, p_email text, p_subtotal integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
         where lower(trim(o.email::text)) = lower(trim(p_email)) and o.payment_status in ('paid', 'partially_refunded', 'refunded')) then
      raise exception 'DISCOUNT_FIRST_ORDER' using errcode = 'P0001';
    end if;
    if d.usage_limit_per_customer is not null then
      select count(*) into v_used from public.discount_redemptions r where r.discount_id = d.id and lower(trim(r.email::text)) = lower(trim(p_email));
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
end $function$;
