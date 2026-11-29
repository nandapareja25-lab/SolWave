begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e5', 'owner-analytics@test.local'),
  ('00000000-0000-0000-0000-0000000000e6', 'staff-analytics@test.local');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000e5', 'owner'),
  ('00000000-0000-0000-0000-0000000000e6', 'staff');

-- Producto de prueba (como dueña)
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e5', true);
do $$
declare v_p uuid;
begin
  v_p := public.admin_upsert_product(jsonb_build_object('status', 'active', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Aretes analítica', 'slug', 'aretes-analitica'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'TST-AN-1', 'price_cents', 3900), jsonb_build_object('sku', 'TST-AN-2', 'price_cents', 4500))));
  perform set_config('test.product', v_p::text, true);
end $$;

-- Visitante anónimo
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v_sid uuid; v_sid2 uuid; v_var1 uuid; v_var2 uuid; v_st text; v_cart uuid := '00000000-0000-0000-0000-00000000ca01';
begin
  select id into v_var1 from public.product_variants where sku = 'TST-AN-1';
  select id into v_var2 from public.product_variants where sku = 'TST-AN-2';

  -- A1: visita nueva + eventos; el id de sesión lo confirma el servidor
  v_sid := public.track_activity(jsonb_build_object('session_id', '00000000-0000-0000-0000-00000000a5e1',
    'meta', jsonb_build_object('landing_path', '/aretes', 'source', 'instagram', 'medium', 'organico', 'device', 'mobile', 'browser', 'Safari', 'country', 'US', 'region', 'Florida'),
    'events', jsonb_build_array(jsonb_build_object('type', 'page_view', 'path', '/aretes'),
                                jsonb_build_object('type', 'product_view', 'path', '/aretes/x', 'product_id', current_setting('test.product')),
                                jsonb_build_object('type', 'add_to_cart', 'variant_id', v_var1, 'quantity', 2),
                                jsonb_build_object('type', 'hackeo', 'path', '/x'))));
  assert v_sid = '00000000-0000-0000-0000-00000000a5e1', 'misma sesión';

  -- A2: el anónimo NO puede leer nada
  begin perform 1 from public.analytics_sessions limit 1;
    assert (select count(*) from public.analytics_sessions) = 0, 'anon no debe ver sesiones';
  exception when insufficient_privilege then null; end;

  -- A3: carrito con precios del servidor (el navegador no puede inventar precios)
  v_st := public.cart_sync(v_cart, v_sid, jsonb_build_array(jsonb_build_object('variant_id', v_var1, 'quantity', 2, 'price_cents', 1),
                                                           jsonb_build_object('variant_id', '00000000-0000-0000-0000-000000000bad', 'quantity', 1)));
  assert v_st = 'active', v_st;

  -- A4: no puede guardar correo (solo el checkout del servidor)
  begin perform public.cart_set_contact(v_cart, 'x@test.com', true); raise exception 'debió fallar';
  exception when insufficient_privilege then null; end;
  perform set_config('test.sid', v_sid::text, true);
  perform set_config('test.var2', v_var2::text, true);
end $$;

reset role;
do $$
declare v_cart uuid := '00000000-0000-0000-0000-00000000ca01'; v_sid uuid; n int; r jsonb;
begin
  assert (select subtotal_cents from public.carts where id = v_cart) = 7800, 'subtotal con precio real (2 x 39.00)';
  assert (select count(*) from public.cart_items where cart_id = v_cart) = 1, 'la pieza inexistente no entra';
  assert (select count(*) from public.analytics_events where session_id = current_setting('test.sid')::uuid) = 3, 'evento desconocido descartado';
  assert (select page_views from public.analytics_sessions where id = current_setting('test.sid')::uuid) = 1;

  -- A5: la sesión vence tras 30 min sin actividad → la siguiente visita es otra sesión
  update public.analytics_sessions set last_seen_at = now() - interval '31 minutes' where id = current_setting('test.sid')::uuid;
  v_sid := public.track_activity(jsonb_build_object('session_id', current_setting('test.sid'), 'events', jsonb_build_array(jsonb_build_object('type', 'page_view', 'path', '/'))));
  assert v_sid <> current_setting('test.sid')::uuid, 'debía abrir sesión nueva';

  -- A6: abandono a los 60 min sin actividad (editable)
  update public.carts set last_activity_at = now() - interval '59 minutes' where id = v_cart;
  assert public.mark_abandoned_carts() = 0, 'aún no';
  update public.carts set last_activity_at = now() - interval '61 minutes' where id = v_cart;
  assert public.mark_abandoned_carts() = 1, 'debía marcarse';
  assert (select status from public.carts where id = v_cart) = 'abandoned';
  assert (select recovery_status from public.carts where id = v_cart) = 'not_eligible', 'sin correo ni consentimiento no es recuperable';

  -- A7: si vuelve, el carrito se reactiva
  perform public.cart_sync(v_cart, null, jsonb_build_array(jsonb_build_object('variant_id', current_setting('test.var2'), 'quantity', 1)));
  assert (select status from public.carts where id = v_cart) = 'active' and (select abandoned_at from public.carts where id = v_cart) is null;

  -- A8: recuperación preparada: con correo + consentimiento (desde el servidor) queda "recuperable"
  perform public.cart_set_contact(v_cart, 'Clienta@Test.com ', true);
  update public.carts set last_activity_at = now() - interval '2 hours' where id = v_cart;
  perform public.mark_abandoned_carts();
  assert (select recovery_status from public.carts where id = v_cart) = 'eligible';
  assert (select email from public.carts where id = v_cart) = 'clienta@test.com';

  -- A9: el tiempo de abandono es configurable
  update public.business_settings set cart_abandon_minutes = 15 where id = 1;
  perform public.cart_sync('00000000-0000-0000-0000-00000000ca02', null, jsonb_build_array(jsonb_build_object('variant_id', current_setting('test.var2'), 'quantity', 1)));
  update public.carts set last_activity_at = now() - interval '16 minutes' where id = '00000000-0000-0000-0000-00000000ca02';
  assert public.mark_abandoned_carts() = 1, 'con 15 min debía marcarse';

  -- A10: un carrito convertido no se reutiliza
  perform public.cart_mark_converted('00000000-0000-0000-0000-00000000ca02', null);
  assert public.cart_sync('00000000-0000-0000-0000-00000000ca02', null, '[]'::jsonb) = 'converted';
end $$;

-- A11: el resumen lo ve la dueña; el equipo (staff) no
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e5', true);
do $$
declare r jsonb;
begin
  r := public.admin_analytics(now() - interval '1 day', now() + interval '1 minute');
  assert (r ->> 'visitors')::int >= 2, r::text;
  assert (r -> 'sources' -> 0 ->> 'name') is not null;
  assert (r -> 'carts' ->> 'abandoned')::int >= 1, r::text;
  assert (r -> 'carts' ->> 'abandoned_value_cents')::int >= 4500, r::text;
  assert (r -> 'funnel' ->> 'added_to_cart')::int = 1, r::text;
  assert jsonb_array_length(r -> 'series') >= 1;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e6', true);
do $$
begin
  begin perform public.admin_analytics(now() - interval '1 day', now()); raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'FORBIDDEN', sqlerrm; end;
  assert (select count(*) from public.carts) = 0, 'staff no ve carritos';
  raise notice 'OK AN1 — analítica: sesiones con vencimiento, eventos validados, carritos con precio del servidor, abandono configurable, recuperación preparada, solo administración lee';
end $$;
reset role;
rollback;
