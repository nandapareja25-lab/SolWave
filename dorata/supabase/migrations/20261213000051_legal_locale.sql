-- Políticas por idioma: las URL siguen siendo las españolas; el texto se sirve en el idioma pedido
-- y, si esa versión aún no existe, en español (el campo 'locale' dice cuál se mostró).
create or replace function public.public_legal_pages(p_locale public.locale_code default 'es')
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', p.kind, 'slug', es.slug, 'title', coalesce(nullif(tl.title, ''), es.title), 'show_in_footer', p.show_in_footer,
           'has_published_version', exists (
             select 1 from public.page_versions v where v.page_id = p.id and v.locale in (p_locale, 'es') and v.effective_at <= now()))
         order by p.sort_order), '[]'::jsonb)
    from public.pages p
    join public.page_translations es on es.page_id = p.id and es.locale = 'es'
    left join public.page_translations tl on tl.page_id = p.id and tl.locale = p_locale
   where p.region_code is null;
$$;

create or replace function public.public_legal_page(p_slug text, p_locale public.locale_code default 'es')
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'kind', p.kind, 'slug', es.slug, 'title', coalesce(v.title, es.title),
           'body_md', v.body_md, 'version_label', v.version_label, 'effective_at', v.effective_at,
           'legal_review_status', v.legal_review_status, 'locale', v.locale)
    from public.pages p
    join public.page_translations es on es.page_id = p.id and es.locale = 'es'
    left join lateral (
      select pv.* from public.page_versions pv
       where pv.page_id = p.id and pv.locale in (p_locale, 'es') and pv.effective_at <= now()
       order by (pv.locale = p_locale) desc, pv.effective_at desc, pv.published_at desc limit 1
    ) v on true
   where es.slug = p_slug and p.region_code is null
   limit 1;
$$;
grant execute on function public.public_legal_pages(public.locale_code) to anon, authenticated;
grant execute on function public.public_legal_page(text, public.locale_code) to anon, authenticated;
