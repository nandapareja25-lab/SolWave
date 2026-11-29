-- Fase 1 · Nuevo modo de tienda "catálogo": se ve todo el catálogo, pero no se puede comprar.
-- (Va en su propio archivo: un valor nuevo de un tipo enumerado solo puede usarse después de confirmarse.)
alter type public.store_mode add value if not exists 'catalog' before 'live';
