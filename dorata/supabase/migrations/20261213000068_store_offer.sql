-- Oferta visible en la tienda (ej. BIENVENIDA10). No cambia el descuento: solo permite mostrarlo.
alter table public.discounts add column if not exists show_in_store boolean not null default false;
update public.discounts set show_in_store = true where code = 'BIENVENIDA10';

create or replace function public.public_store_offer()
returns table (code text, type text, percent_off numeric, amount_off_cents integer, min_subtotal_cents integer, first_order_only boolean)
language sql stable security definer set search_path = public as $$
  select d.code::text, d.type::text, d.percent_off, d.amount_off_cents, d.min_subtotal_cents, d.first_order_only
  from public.discounts d
  where d.show_in_store and d.is_active and d.customer_id is null and d.scope = 'all'
    and (d.starts_at is null or d.starts_at <= now()) and (d.ends_at is null or d.ends_at > now())
    and (d.usage_limit is null or d.times_used < d.usage_limit)
  order by d.updated_at desc limit 1;
$$;
revoke all on function public.public_store_offer() from public;
grant execute on function public.public_store_offer() to anon, authenticated;
