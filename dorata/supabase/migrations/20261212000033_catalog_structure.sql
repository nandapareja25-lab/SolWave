-- Estructura del catálogo (5-dic, decisión de la dueña): Todas las joyas · Collares con dije · Pulseras · Aretes.
-- Cadenas y dijes NO se venden por separado (son componentes de los conjuntos): se ocultan, sin borrar productos,
-- costos ni inventario. Topitos pasan a Aretes (etiqueta «topitos» para filtrar). Categorías sin productos: ocultas.

insert into public.pages (kind, show_in_footer) values ('faq', true), ('care', true) on conflict do nothing;
insert into public.page_translations (page_id, locale, slug, title)
select p.id, x.locale, x.slug, x.title from public.pages p
join (values ('faq', 'es', 'preguntas-frecuentes', 'Preguntas frecuentes'), ('faq', 'en', 'faq', 'Frequently asked questions'),
             ('care', 'es', 'cuidado-de-las-joyas', 'Cuidado de las joyas'), ('care', 'en', 'jewelry-care', 'Jewelry care')) as x(kind, locale, slug, title)
  on p.kind::text = x.kind and p.region_code is null
on conflict do nothing;

do $$
declare
  c_sets uuid := (select category_id from public.category_translations where locale = 'es' and slug in ('sets', 'collares-con-dije') limit 1);
  c_pul uuid := (select category_id from public.category_translations where locale = 'es' and slug = 'pulseras');
  c_are uuid := (select category_id from public.category_translations where locale = 'es' and slug = 'aretes');
  c_top uuid := (select category_id from public.category_translations where locale = 'es' and slug = 'topitos');
begin
  if c_sets is null or c_pul is null or c_are is null then return; end if;

  update public.category_translations set name = 'Collares con dije', slug = 'collares-con-dije',
         description = coalesce(nullif(description, ''), 'Cadena y dije en oro laminado 18K, listos para usar.')
   where category_id = c_sets and locale = 'es';
  insert into public.category_translations (category_id, locale, name, slug) values
    (c_sets, 'en', 'Pendant necklaces', 'pendant-necklaces'), (c_pul, 'en', 'Bracelets', 'bracelets'), (c_are, 'en', 'Earrings', 'earrings')
  on conflict (category_id, locale) do update set name = excluded.name, slug = excluded.slug;

  update public.categories set is_visible = true, show_in_nav = true,
         sort_order = case id when c_sets then 0 when c_pul then 1 else 2 end
   where id in (c_sets, c_pul, c_are);

  if c_top is not null then
    update public.products set primary_category_id = c_are,
           tags = case when 'topitos' = any(tags) then tags else array_append(tags, 'topitos') end
     where primary_category_id = c_top;
  end if;

  update public.categories set is_visible = false, show_in_nav = false
   where id not in (c_sets, c_pul, c_are) and auto_rule is null;
  update public.categories set show_in_nav = false where auto_rule is not null;
end $$;
