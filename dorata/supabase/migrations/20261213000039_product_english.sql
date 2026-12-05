-- Texto en inglés de cada producto (tienda en /en). El slug es el mismo que en español: mismas URL.
-- Sin nombre en inglés, se borra la traducción y la tienda muestra el español.
create or replace function public.admin_set_product_english(p_product uuid, p_name text, p_short text, p_description text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_slug text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select slug into v_slug from public.product_translations where product_id = p_product and locale = 'es';
  if v_slug is null then raise exception 'NOT_FOUND'; end if;
  if nullif(trim(p_name), '') is null then
    delete from public.product_translations where product_id = p_product and locale = 'en';
    return;
  end if;
  insert into public.product_translations (product_id, locale, name, slug, short_description, description_md)
  values (p_product, 'en', left(trim(p_name), 120), v_slug, nullif(left(trim(p_short), 200), ''), nullif(left(trim(p_description), 8000), ''))
  on conflict (product_id, locale) do update
    set name = excluded.name, slug = excluded.slug, short_description = excluded.short_description, description_md = excluded.description_md;
end $$;
revoke all on function public.admin_set_product_english(uuid, text, text, text) from public, anon;
grant execute on function public.admin_set_product_english(uuid, text, text, text) to authenticated;
