-- Terminología (5-dic, pedido de la dueña): «Collares con dije» → «Cadenas con dije» / «Chains with Pendants».
-- Las cadenas se venden junto con su dije. Misma categoría (mismo id): no se duplica nada; la dirección vieja redirige.
update public.category_translations set name = 'Cadenas con dije', slug = 'cadenas-con-dije' where locale = 'es' and slug = 'collares-con-dije';
update public.category_translations set name = 'Chains with Pendants', slug = 'chains-with-pendants' where locale = 'en' and slug = 'pendant-necklaces';
insert into public.slug_redirects (locale, from_path, to_path)
select 'es', '/collares-con-dije', '/cadenas-con-dije'
 where not exists (select 1 from public.slug_redirects where locale = 'es' and from_path = '/collares-con-dije');
