-- Etapa 2: consulta de pedido, certificados, reclamos web y baja de correos. Todo se deshace al final.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'admin-cs@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000e1', 'admin');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
do $$
begin
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Topos servicio', 'slug', 'topos-servicio'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'CS-A', 'title', 'Única', 'price_cents', 3000))));
end $$;
reset role;
update public.inventory_levels set on_hand = 9 where variant_id = (select id from public.product_variants where sku = 'CS-A');
select set_config('t.v', (select id::text from public.product_variants where sku = 'CS-A'), true);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
do $$
declare r jsonb;
begin
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'instagram', 'customer_name', 'María Fernanda Paz', 'email', 'mafe@test.com',
        'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.v'), 'quantity', 4, 'unit_price_cents', 3000)),
        'paid', true, 'method_label', 'Zelle'));
  perform set_config('t.o', r ->> 'order_id', true);
  perform set_config('t.n', (r ->> 'order_number'), true);
end $$;

-- ---------- S1: certificados (staff) ----------
do $$
declare n integer; e text;
begin
  n := public.issue_certificates(current_setting('t.o')::uuid);
  assert n = 2, '4 joyas → 2 tarjetas: ' || n;
  assert (select count(*) from public.certificate_items ci join public.authenticity_certificates ac on ac.id = ci.certificate_id
           where ac.order_id = current_setting('t.o')::uuid) = 4, '4 líneas';
  assert (select bool_and(public_code ~ '^MX-[A-Z2-9]{4}-[A-Z2-9]{4}$') from public.authenticity_certificates where order_id = current_setting('t.o')::uuid), 'código';
  begin perform public.issue_certificates(current_setting('t.o')::uuid); exception when others then e := sqlerrm; end;
  assert e = 'ALREADY_ISSUED', 'no se duplica: ' || coalesce(e, 'null');
  perform set_config('t.code', (select public_code from public.authenticity_certificates where order_id = current_setting('t.o')::uuid and sequence = 1), true);
  raise notice 'OK S1 — certificados: 3 joyas por tarjeta, código verificable, sin duplicar';
end $$;
reset role;

-- ---------- S2: verificación y consulta públicas (anon) ----------
do $$
declare v jsonb;
begin
  v := public.public_verify_certificate(lower(current_setting('t.code')));
  assert v ->> 'holder' = 'M. F. P.', 'solo iniciales: ' || coalesce(v ->> 'holder', 'null');
  assert (v ->> 'valid')::boolean and jsonb_array_length(v -> 'items') = 3, 'tarjeta 1 con 3 joyas';
  assert not (v::text like '%price%' or v::text like '%mafe%'), 'sin precio ni correo';
  assert public.public_verify_certificate('MX-AAAA-AAAA') is null and public.public_verify_certificate('x') is null, 'código falso';
end $$;
set local role anon;
do $$
declare v jsonb; e text; i integer;
begin
  begin perform public.public_verify_certificate(current_setting('t.code')); exception when others then e := sqlerrm; end;
  assert e is not null, 'verificación pública cerrada (certificados solo físicos)';
  e := null;
  begin perform count(*) from public.authenticity_certificates; exception when others then e := sqlerrm; end;
  assert e is not null or (select count(*) from public.authenticity_certificates) = 0, 'anon no lee la tabla';

  assert public.public_order_lookup(current_setting('t.n')::bigint, 'otra@test.com') is null, 'correo distinto → nada';
  v := public.public_order_lookup(current_setting('t.n')::bigint, ' MAFE@test.com ');
  assert v ->> 'status' = 'paid' and jsonb_array_length(v -> 'items') = 1 and jsonb_array_length(v -> 'certificates') = 2, 'pedido visible: ' || coalesce(v::text, 'null');
  assert not (v::text like '%shipping_address%' or v::text like '%phone%' or v::text like '%Paz%'), 'sin datos personales';
  perform set_config('t.item', v -> 'items' -> 0 ->> 'id', true);
  raise notice 'OK S2 — verificación interna con iniciales (pública cerrada) y consulta por número + correo sin datos personales';
end $$;

-- ---------- S3: reclamo web, fotos y freno de abuso ----------
do $$
declare r jsonb; e text;
begin
  begin perform public.public_submit_warranty_claim(current_setting('t.n')::bigint, 'mafe@test.com', current_setting('t.item')::uuid, 'magia', 'Se peló el color del arete', true);
  exception when others then e := sqlerrm; end;
  assert e = 'INVALID_REASON', 'motivo: ' || coalesce(e, 'null');
  r := public.public_submit_warranty_claim(current_setting('t.n')::bigint, 'mafe@test.com', current_setting('t.item')::uuid, 'color', 'Se peló el color del arete', true);
  assert (r ->> 'number') is not null, 'reclamo creado';
  e := null;
  begin perform public.public_submit_warranty_claim(current_setting('t.n')::bigint, 'mafe@test.com', current_setting('t.item')::uuid, 'color', 'Otra vez el color', true);
  exception when others then e := sqlerrm; end;
  assert e = 'ALREADY_OPEN', 'un reclamo abierto por pieza: ' || coalesce(e, 'null');
  assert public.claim_upload_allowed((r ->> 'claim_id') || '/' || (r ->> 'upload_token') || '/1.jpg'), 'ruta con token: sí';
  assert not public.claim_upload_allowed((r ->> 'claim_id') || '/' || gen_random_uuid() || '/1.jpg'), 'token falso: no';
  assert not public.claim_upload_allowed((r ->> 'claim_id') || '/' || (r ->> 'upload_token') || '/../x.exe'), 'nombre raro: no';
  perform set_config('t.claim', r ->> 'claim_id', true);
  raise notice 'OK S3 — reclamo web: motivo válido, uno abierto por pieza, fotos solo con token';
end $$;
do $$
declare e text;
begin
  for i in 1..8 loop perform public.public_order_lookup(999999, 'nadie@test.com'); end loop;
  begin perform public.public_order_lookup(999999, 'nadie@test.com'); exception when others then e := sqlerrm; end;
  assert e = 'TOO_MANY', 'freno tras 8 fallos: ' || coalesce(e, 'null');
  assert public.public_order_lookup(current_setting('t.n')::bigint, 'mafe@test.com') is not null, 'la clienta real sigue entrando';
  raise notice 'OK S4 — 8 intentos fallidos por hora y se frena (solo cuentan los fallos)';
end $$;
reset role;

-- ---------- S5: decisión de la tienda ----------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
do $$
declare e text;
begin
  begin perform public.admin_update_claim(current_setting('t.claim')::uuid, 'rejected', null, '', null); exception when others then e := sqlerrm; end;
  assert e = 'REASON_REQUIRED', 'rechazo con motivo: ' || coalesce(e, 'null');
  e := null;
  begin perform public.admin_update_claim(current_setting('t.claim')::uuid, 'resolved', null, 'ok', null); exception when others then e := sqlerrm; end;
  assert e = 'RESOLUTION_REQUIRED', 'resolver exige resolución';
  perform public.admin_update_claim(current_setting('t.claim')::uuid, 'approved', null, 'Cumple', 'nota interna');
  e := null;
  begin perform public.admin_claim_piece_received(current_setting('t.claim')::uuid, current_date + 3); exception when others then e := sqlerrm; end;
  assert e = 'INVALID_DATE', 'no se registra una llegada futura';
  perform public.admin_claim_piece_received(current_setting('t.claim')::uuid, null);
  assert (select piece_received_on is not null from public.warranty_claims where id = current_setting('t.claim')::uuid), 'pieza recibida';
  perform public.admin_update_claim(current_setting('t.claim')::uuid, 'resolved', 'replacement', 'Se cambia', null);
  assert (select status = 'resolved' and decided_at is not null and resolved_at is not null from public.warranty_claims where id = current_setting('t.claim')::uuid), 'resuelto';
  assert (select count(*) from public.warranty_claim_events where claim_id = current_setting('t.claim')::uuid and type = 'status') = 2, 'historial';
  raise notice 'OK S5 — la tienda decide con motivo, resolución, llegada de la pieza e historial';
end $$;
reset role;

-- ---------- S6: baja de correos ----------
insert into public.marketing_subscriptions (email, status, subscribed_at, unsubscribe_token)
values ('lista@test.com', 'subscribed', now(), '00000000-0000-0000-0000-00000000aaaa');
set local role anon;
do $$
begin
  assert public.public_marketing_status('00000000-0000-0000-0000-00000000aaaa') ->> 'email' = 'li•••@test.com', 'correo enmascarado';
  assert public.public_unsubscribe('00000000-0000-0000-0000-00000000aaaa'), 'baja';
  assert public.public_unsubscribe('00000000-0000-0000-0000-00000000aaaa'), 'repetir no falla';
  assert not public.public_unsubscribe(gen_random_uuid()), 'token falso';
  raise notice 'OK S6 — baja con un clic, idempotente';
end $$;
reset role;
do $$
begin
  assert (select status from public.marketing_subscriptions where email = 'lista@test.com') = 'unsubscribed', 'estado';
  assert (select count(*) from public.marketing_consent_events e join public.marketing_subscriptions s on s.id = e.subscription_id
           where s.email = 'lista@test.com' and e.action = 'opt_out' and e.source = 'unsubscribe_link') = 1, 'un solo evento';
  raise notice 'OK S7 — la baja queda registrada una sola vez';
end $$;
rollback;
