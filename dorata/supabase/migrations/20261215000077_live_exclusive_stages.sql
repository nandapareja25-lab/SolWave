-- En vivo: cada persona en línea queda en UNA sola etapa (navegando / con carrito / en el pago), como Shopify.
-- «active_carts» ya no incluye a quien abrió el pago; el valor sigue sumando todos los carritos activos en línea.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.live_snapshot()'::regprocedure);
  d := replace(d, $q$'active_carts', (select count(*) from carts_on),$q$,
                  $q$'active_carts', (select count(*) from carts_on c where not exists (select 1 from checking k where k.lid = c.lid)),$q$);
  if position('where not exists (select 1 from checking k where k.lid = c.lid)),' in d) = 0 then raise exception 'PATCH_FAILED'; end if;
  execute d;
end $$;
