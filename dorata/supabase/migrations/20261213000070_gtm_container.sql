-- Contenedor GTM entregado por Google Ads (ID público, no es secreto). Categoría: marketing.
-- Se registra APAGADO: se enciende solo cuando la Política de Cookies mencione Google Ads (aprobación de la dueña).
insert into public.tracking_integrations (provider, display_name, is_enabled, public_id, consent_category, settings)
select 'google_tag_manager', 'Google Tag Manager (Google Ads)', false, 'GTM-W3RL7PMJ', 'marketing', '{}'::jsonb
where not exists (select 1 from public.tracking_integrations where provider = 'google_tag_manager');
