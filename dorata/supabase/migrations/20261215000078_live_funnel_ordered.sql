-- En vivo: embudo de hoy ordenado (cada paso incluye a quienes pasaron al siguiente): quien agregó desde la lista
-- también «miró o eligió una joya», y quien abrió el pago también «agregó al carrito».
do $$
declare d text;
begin
  d := pg_get_functiondef('public.live_snapshot()'::regprocedure);
  d := replace(d, $q$'v_viewed', (select count(distinct lid) from today where kind = 'product_view'),$q$,
                  $q$'v_viewed', (select count(distinct lid) from today where kind in ('product_view', 'add_to_cart', 'checkout_started')),$q$);
  d := replace(d, $q$'v_added', (select count(distinct lid) from today where kind = 'add_to_cart'),$q$,
                  $q$'v_added', (select count(distinct lid) from today where kind in ('add_to_cart', 'checkout_started')),$q$);
  if position($q$kind in ('add_to_cart', 'checkout_started')),$q$ in d) = 0 then raise exception 'PATCH_FAILED'; end if;
  execute d;
end $$;
