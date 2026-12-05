-- Banners de portada: posición del texto y modo "solo imagen" (banner diseñado por la dueña, sin textos encima).
alter table public.home_banners
  add column if not exists show_text boolean not null default true,
  add column if not exists text_position text not null default 'left' check (text_position in ('left', 'center', 'right')),
  add column if not exists text_position_mobile text not null default 'bottom' check (text_position_mobile in ('top', 'bottom'));

create or replace function public.public_home_banners()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'subtitle', b.subtitle, 'cta_label', b.cta_label, 'href', b.href,
           'image_desktop', coalesce(b.image_desktop, b.image_mobile), 'image_mobile', coalesce(b.image_mobile, b.image_desktop), 'text_tone', b.text_tone,
           'show_text', b.show_text, 'text_position', b.text_position, 'text_position_mobile', b.text_position_mobile)
           order by b.sort_order, b.created_at), '[]'::jsonb)
    from public.home_banners b
   where b.is_active and (b.image_desktop is not null or b.image_mobile is not null)
     and (b.starts_at is null or b.starts_at <= now()) and (b.ends_at is null or b.ends_at > now());
$$;
grant execute on function public.public_home_banners() to anon, authenticated, service_role;
