-- =============================================================================
-- Pruebas: límite de intentos compartido (respaldo del limitador de Cloudflare). Se revierte.
-- =============================================================================
begin;
do $$
declare i int; ok boolean; denied boolean;
begin
  set local role anon;
  for i in 1..3 loop
    assert public.rate_limit_hit('login:prueba-123456', 3, 60), 'los 3 primeros intentos pasan';
  end loop;
  assert not public.rate_limit_hit('login:prueba-123456', 3, 60), 'el 4.º se bloquea';
  assert public.rate_limit_hit('login:otra-clave-999', 3, 60), 'otra clave no se ve afectada';
  -- la tabla no se puede leer ni escribir directamente
  begin
    perform 1 from public.rate_limit_counters;
    denied := not found;
  exception when insufficient_privilege then denied := true;
  end;
  assert denied, 'anon no ve la tabla';
  begin
    perform public.rate_limit_hit('x', 3, 60); ok := false;
  exception when others then ok := sqlerrm = 'INVALID_RATE_LIMIT';
  end;
  assert ok, 'claves y límites inválidos se rechazan';
  begin
    perform public.purge_rate_limits(); ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'anon no puede purgar';
  reset role;
  raise notice 'OK R1 — límite compartido: bloquea al pasar el tope, aislado por clave, tabla cerrada';
end $$;
rollback;
