-- Cambio de nombre de la tienda: D'ORATA → Mariafer Joyería (pedido por la dueña, 29-nov-2026).
-- Solo valores por defecto; los datos reales se actualizan desde el panel o con la carga inicial.
alter table public.store_settings alter column store_name set default 'Mariafer Joyería';
alter table public.store_settings alter column social_display_name set default 'Mariafer Joyería | Oro Laminado 18K';
