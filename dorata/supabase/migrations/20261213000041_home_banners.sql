-- Banners de portada (rediseño 5-dic): foto para computadora y otra para celular, textos ES/EN, enlace, orden y fechas.
-- Las fotos viven en category-media/banners/<id>/… (lectura pública, escritura solo del equipo).
create table if not exists public.home_banners (
  id            uuid primary key default gen_random_uuid(),
  title         jsonb not null default '{}'::jsonb,     -- {es, en}
  subtitle      jsonb not null default '{}'::jsonb,
  cta_label     jsonb not null default '{}'::jsonb,
  href          text not null default '/tienda' check (href ~ '^/[a-z0-9/_?=&#-]*$' and char_length(href) <= 200),
  image_desktop text check (image_desktop is null or (image_desktop like 'banners/%' and char_length(image_desktop) <= 300)),
  image_mobile  text check (image_mobile is null or (image_mobile like 'banners/%' and char_length(image_mobile) <= 300)),
  text_tone     text not null default 'dark' check (text_tone in ('dark', 'light')),
  sort_order    integer not null default 0,
  is_active     boolean not null default false,
  starts_at     timestamptz,
  ends_at       timestamptz,
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
alter table public.home_banners enable row level security;
drop policy if exists "staff read home_banners" on public.home_banners;
create policy "staff read home_banners" on public.home_banners for select to authenticated using ((select public.is_staff()));
drop policy if exists "admin write home_banners" on public.home_banners;
create policy "admin write home_banners" on public.home_banners for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create index if not exists home_banners_live on public.home_banners (sort_order) where is_active;

-- Lo que ve la tienda: solo banners activos, vigentes y con al menos una foto.
create or replace function public.public_home_banners()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'subtitle', b.subtitle, 'cta_label', b.cta_label, 'href', b.href,
           'image_desktop', coalesce(b.image_desktop, b.image_mobile), 'image_mobile', coalesce(b.image_mobile, b.image_desktop), 'text_tone', b.text_tone)
           order by b.sort_order, b.created_at), '[]'::jsonb)
    from public.home_banners b
   where b.is_active and (b.image_desktop is not null or b.image_mobile is not null)
     and (b.starts_at is null or b.starts_at <= now()) and (b.ends_at is null or b.ends_at > now());
$$;
grant execute on function public.public_home_banners() to anon, authenticated, service_role;

-- Más vendidos: solo con ventas REALES pagadas (nunca se inventa). Devuelve ids de producto con unidades vendidas.
create or replace function public.public_best_sellers(p_limit integer default 8)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.product_id order by x.units desc), '[]'::jsonb) from (
    select v.product_id, sum(oi.quantity) units
      from public.order_items oi
      join public.orders o on o.id = oi.order_id and o.payment_status in ('paid', 'partially_refunded')
      join public.product_variants v on v.id = oi.variant_id
      join public.products p on p.id = v.product_id and p.status = 'active'
     group by v.product_id order by units desc limit least(greatest(p_limit, 1), 24)) x;
$$;
grant execute on function public.public_best_sellers(integer) to anon, authenticated, service_role;
