-- Páginas de ayuda nuevas (se crean vacías: solo aparecen en la tienda cuando la dueña publica su versión).
alter type public.page_kind add value if not exists 'faq';
alter type public.page_kind add value if not exists 'care';
