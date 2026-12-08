-- Google Tag Manager como integración (se carga SOLO con consentimiento de marketing; ver CookieConsent).
alter type public.tracking_provider add value if not exists 'google_tag_manager';
