-- P2 · Nombres y textos de producto sin marcas ajenas ni piedras no confirmadas (aprobado por la dueña).
--  • Sin «Cartier» en nombres públicos: la cadena se llama «3x1».
--  • Sin esmeralda / circón / nácar: se describe solo el color («verde», «negro») o «punto de luz».
--  • Inglés: «Gold-filled» → «18K gold-layered» (no hay respaldo técnico para gold filled).
--  • Oro laminado (Preguntas frecuentes): solo lo que describe el proveedor colombiano, sin micras ni porcentajes.
-- No cambia precios, SKU, fotos, inventario, estados ni publicación (7286 y 7280 siguen sin publicar).
-- Cada slug que cambia deja una redirección permanente '/p/<viejo>' → '/p/<nuevo>' (enlaces compartidos siguen funcionando).
-- Los nombres en Stripe se sincronizan al activar la venta, con la sincronización existente.

create or replace function pg_temp.mx_text(v text, l text) returns text language sql immutable as $$
  select case when v is null then null when l = 'en' then
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      v,
      'Cartier 3x1', '3x1', 'gi'),
      'Cartier \+', '3x1 +', 'gi'),
      'Emerald-green zircon studs', 'Green solitaire studs', 'g'),
      'zircon studs', 'solitaire studs', 'gi'),
      'Emerald-green', 'Green', 'g'),
      'emerald-green', 'green', 'g'),
      'mother-of-pearl ', '', 'gi'),
      'Gold-filled\.', '18K gold-layered.', 'g'),
      'Cartier', '3x1', 'gi')
  else
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      v,
      'Cartier 3x1', '3x1', 'gi'),
      'Cartier \+', '3x1 +', 'gi'),
      'circón verde esmeralda', 'punto de luz verde', 'g'),
      'circón', 'punto de luz', 'g'),
      ' verde esmeralda', ' verde', 'g'),
      'esmeralda', 'verde', 'g'),
      ' nácar', '', 'g'),
      'Cartier', '3x1', 'gi')
  end
$$;

create or replace function pg_temp.mx_slug(s text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    s,
    'cartier-3x1-', '3x1-', 'g'),
    '^cartier-', '3x1-'),
    'circon-verde-esmeralda', 'punto-de-luz-verde', 'g'),
    'circon-', 'punto-de-luz-', 'g'),
    '-verde-esmeralda', '-verde', 'g'),
    '-esmeralda', '-verde', 'g'),
    '-nacar', '', 'g'),
    'emerald-green-zircon-studs', 'green-solitaire-studs', 'g'),
    'mother-of-pearl-', '', 'g'),
    'cartier', '3x1', 'g')
$$;

do $$
declare n int;
begin
  -- nuevos slugs: el inglés también cambia «zircon-studs» y «emerald-green»
  create temp table mx_new on commit drop as
  select t.product_id, t.locale, t.slug as old_slug,
         case when t.locale = 'en'
              then regexp_replace(regexp_replace(pg_temp.mx_slug(t.slug), 'zircon-studs', 'solitaire-studs', 'g'), 'emerald-green', 'green', 'g')
              else pg_temp.mx_slug(t.slug) end as new_slug
  from public.product_translations t;

  -- seguridad: ningún slug nuevo puede chocar con otro producto del mismo idioma
  select count(*) into n from mx_new a join mx_new b
    on a.locale = b.locale and a.new_slug = b.new_slug and a.product_id <> b.product_id;
  if n > 0 then raise exception 'SLUG_COLLISION (%)', n; end if;

  insert into public.slug_redirects (locale, from_path, to_path)
  select m.locale, '/p/' || m.old_slug, '/p/' || m.new_slug
  from mx_new m
  where m.new_slug <> m.old_slug
    and not exists (select 1 from public.slug_redirects r where r.locale = m.locale and r.from_path = '/p/' || m.old_slug);

  update public.product_translations t set
    name = pg_temp.mx_text(t.name, t.locale),
    slug = m.new_slug,
    short_description = pg_temp.mx_text(t.short_description, t.locale),
    description_md = pg_temp.mx_text(t.description_md, t.locale),
    seo_title = pg_temp.mx_text(t.seo_title, t.locale),
    seo_description = pg_temp.mx_text(t.seo_description, t.locale)
  from mx_new m
  where m.product_id = t.product_id and m.locale = t.locale
    and (t.slug <> m.new_slug
      or t.name is distinct from pg_temp.mx_text(t.name, t.locale)
      or t.short_description is distinct from pg_temp.mx_text(t.short_description, t.locale)
      or t.description_md is distinct from pg_temp.mx_text(t.description_md, t.locale)
      or t.seo_title is distinct from pg_temp.mx_text(t.seo_title, t.locale)
      or t.seo_description is distinct from pg_temp.mx_text(t.seo_description, t.locale));
end $$;

-- Oro laminado: solo la descripción del proveedor (sin micras, porcentajes ni características adicionales).
update public.page_translations set body_md = replace(body_md,
  'Es una capa de oro de 18 quilates sobre una base metálica resistente. Te da el brillo y la calidez del oro en piezas pensadas para usarse todos los días.',
  'Nuestras joyas vienen de proveedores colombianos. El proveedor describe cada pieza así: una base metálica, una capa antialérgica libre de níquel, tres capas de oro de 18K y un barniz protector.')
where locale = 'es' and slug = 'preguntas-frecuentes';

update public.page_translations set body_md = replace(body_md,
  'It''s a layer of 18-karat gold over a durable metal base, giving you the glow and warmth of gold in pieces made to wear every day.',
  'Our jewelry comes from Colombian suppliers. The supplier describes each piece as a metal base, a nickel-free anti-allergy layer, three layers of 18K gold and a protective varnish.')
where locale = 'en' and slug = 'faq';
