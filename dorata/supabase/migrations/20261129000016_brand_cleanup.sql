-- Fase 1 · Restos de la marca anterior en la configuración (no visibles todavía, pero saldrían en
-- números de pedido y certificados).
--  * El dominio queda vacío hasta que la dueña lo compre (no se inventa uno).
--  * Prefijo de pedidos: MF (Mariafer). No hay pedidos todavía, así que ningún número cambia.
alter table public.store_settings alter column domain drop not null;
alter table public.store_settings alter column domain drop default;
update public.store_settings set domain = null where domain = 'dorata18k.com';
alter table public.store_settings alter column order_prefix set default 'MF';
update public.store_settings set order_prefix = 'MF' where order_prefix = 'DOR';
