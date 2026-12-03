-- ============================================================================
-- Cambio de marca: la joyería ahora se llama Maxlo (logo entregado por la dueña, 3-dic-2026).
--  * Valores por defecto y textos guardados pasan de "Mariafer"/"Mariafer Joyería" a "Maxlo".
--  * Prefijo de pedidos MF → MX (todavía no hay pedidos, ningún número cambia).
--  * NO se toca: el historial de auditoría (es registro de lo que pasó) ni el enlace de Instagram
--    (la cuenta la cambia la dueña cuando la tenga).
-- ============================================================================
alter table public.store_settings alter column store_name set default 'Maxlo';
alter table public.store_settings alter column social_display_name set default 'Maxlo | Oro Laminado 18K';
alter table public.store_settings alter column order_prefix set default 'MX';

update public.store_settings set
  store_name = replace(replace(store_name, 'Mariafer Joyería', 'Maxlo'), 'Mariafer', 'Maxlo'),
  social_display_name = replace(replace(social_display_name, 'Mariafer Joyería', 'Maxlo'), 'Mariafer', 'Maxlo'),
  packaging_note = replace(packaging_note::text, 'Mariafer', 'Maxlo')::jsonb,
  order_prefix = case when order_prefix = 'MF' and not exists (select 1 from public.orders) then 'MX' else order_prefix end;

update public.page_translations set title = replace(title, 'Mariafer', 'Maxlo') where title ilike '%mariafer%';
update public.warranty_policy_translations set
  coverage_md = replace(coverage_md, 'Mariafer', 'Maxlo'),
  exclusions_md = replace(exclusions_md, 'Mariafer', 'Maxlo')
  where coverage_md ilike '%mariafer%' or exclusions_md ilike '%mariafer%';
update public.announcement_campaigns set internal_name = replace(internal_name, 'Mariafer', 'Maxlo') where internal_name ilike '%mariafer%';
update public.announcement_message_translations set text = replace(text, 'Mariafer', 'Maxlo') where text ilike '%mariafer%';
update public.cookie_declarations set provider = replace(replace(provider, 'Mariafer Joyería', 'Maxlo'), 'Mariafer', 'Maxlo') where provider ilike '%mariafer%';
