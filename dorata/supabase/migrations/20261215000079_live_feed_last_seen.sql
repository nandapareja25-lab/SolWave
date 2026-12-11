-- En vivo: el registro trae la última actividad real de cada visitante para mostrar «En línea · activa hace X».
do $$
declare d text;
begin
  d := pg_get_functiondef('public.live_snapshot()'::regprocedure);
  d := replace(d, $q$coalesce(lv.last_seen > now() - interval '5 minutes', false) online$q$,
                  $q$coalesce(lv.last_seen > now() - interval '5 minutes', false) online, lv.last_seen$q$);
  if position('false) online, lv.last_seen' in d) = 0 then raise exception 'PATCH_FAILED'; end if;
  execute d;
end $$;
