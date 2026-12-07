-- Carrito: vista previa con los MISMOS precios y el MISMO cálculo de descuentos que el pago (public._discount_quote).
-- Devuelve los nombres en el idioma pedido (para traducir el carrito al cambiar de idioma) y, si hay código,
-- el descuento que aplicaría. Solo informa: el cobro lo vuelve a calcular checkout_start y Stripe es la autoridad final.
create or replace function public.cart_preview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_locale public.locale_code := case when p ->> 'locale' = 'en' then 'en' else 'es' end;
  v_all jsonb; v_lines jsonb; v_subtotal integer; v_n integer; v_disc jsonb; v_err text; v_detail text;
  v_email text := nullif(lower(trim(p ->> 'email')), '');
begin
  select count(*) into v_n from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb));
  if v_n > 30 then raise exception 'INVALID_ITEMS' using errcode = 'P0001'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;

  with req as (
    select (e ->> 'variant_id')::uuid variant_id, least(greatest(sum((e ->> 'quantity')::integer), 1), 20)::integer quantity
      from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) e group by 1),
  rows as (
    select r.variant_id, r.quantity, pr.id product_id, v.price_cents,
           coalesce(t.name, tes.name) name, nullif(v.title, 'Única') variant_title,
           (v.id is not null and v.is_active and pr.status = 'active' and v.price_cents > 0) available
      from req r
      left join public.product_variants v on v.id = r.variant_id
      left join public.products pr on pr.id = v.product_id
      left join public.product_translations t on t.product_id = pr.id and t.locale = v_locale
      left join public.product_translations tes on tes.product_id = pr.id and tes.locale = 'es')
  select coalesce(jsonb_agg(jsonb_build_object('variant_id', variant_id, 'name', name, 'variant_title', variant_title,
                                               'unit_price_cents', price_cents, 'available', available)), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('variant_id', variant_id, 'product_id', product_id, 'quantity', quantity,
                                               'unit_price_cents', price_cents)) filter (where available), '[]'::jsonb),
         coalesce(sum(quantity * price_cents) filter (where available), 0)::integer
    into v_all, v_lines, v_subtotal
    from rows;

  if nullif(trim(p ->> 'discount_code'), '') is not null and jsonb_array_length(v_lines) > 0 then
    begin
      v_disc := public._discount_quote(p ->> 'discount_code', v_lines, v_email, v_subtotal);
    exception when sqlstate 'P0001' then
      get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail;
      if v_err not like 'DISCOUNT_%' then v_err := 'DISCOUNT_INVALID'; end if;
    end;
  end if;

  return jsonb_build_object('lines', v_all, 'subtotal_cents', v_subtotal,
    'discount', case when v_disc is null then null else jsonb_build_object('code', v_disc ->> 'code', 'type', v_disc ->> 'type',
                  'amount_cents', (v_disc ->> 'amount_cents')::integer, 'free_shipping', (v_disc ->> 'free_shipping')::boolean) end,
    'discount_error', v_err, 'discount_error_detail', v_detail);
end $$;
revoke all on function public.cart_preview(jsonb) from public, anon, authenticated;
grant execute on function public.cart_preview(jsonb) to service_role;

-- Idioma elegido por la clienta (selector ES/EN): esencial, sin datos personales.
insert into public.cookie_declarations (name, provider, category, storage, purpose, duration, is_active)
select 'maxlo_lang', v.provider, 'essential'::public.cookie_category, v.storage,
       '{"es":"Recuerda el idioma que elegiste (español o inglés).","en":"Remembers the language you chose (Spanish or English)."}'::jsonb,
       '12 meses', true
  from (values ('cookie', 'Maxlo'), ('local_storage', 'Maxlo (copia en el navegador)')) v(storage, provider)
on conflict (name, provider) do nothing;
