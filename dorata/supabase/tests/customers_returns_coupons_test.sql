-- Fase 1: clientas, cambios/devoluciones, cupones Instagram, hilo/neopreno 30 días. Todo se deshace.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'admin-f1@test.local'), ('00000000-0000-0000-0000-0000000000f2', 'staff-f1@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000f1', 'admin'), ('00000000-0000-0000-0000-0000000000f2', 'staff');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$ begin
  perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', 'aretes',
    'translation', jsonb_build_object('name', 'Topos F1', 'slug', 'topos-f1'),
    'variants', jsonb_build_array(jsonb_build_object('sku', 'F1-A', 'title', 'Única', 'price_cents', 4000))));
end $$;
reset role;
update public.inventory_levels set on_hand = 5 where variant_id = (select id from public.product_variants where sku = 'F1-A');
insert into public.variant_costs (variant_id, original_currency, original_amount, is_current) select id, 'USD', 12, true from public.product_variants where sku = 'F1-A';
select set_config('t.v', (select id::text from public.product_variants where sku = 'F1-A'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$
declare r jsonb; l record; n integer := 0;
begin
  r := public.admin_create_manual_order(jsonb_build_object('channel', 'instagram', 'customer_name', 'Luisa Gómez', 'email', 'luisa@test.com', 'instagram', 'luisa.g',
        'items', jsonb_build_array(jsonb_build_object('variant_id', current_setting('t.v'), 'quantity', 1, 'unit_price_cents', 4000)), 'paid', true, 'method_label', 'Zelle'));
  perform set_config('t.o', r ->> 'order_id', true);
  for l in select * from public.admin_customer_list('LUISA', 25, 0) loop
    n := n + 1;
    assert l.orders_count = 1 and l.spent_cents = 4000 and l.instagram_handle = 'luisa.g', 'resumen: ' || l.orders_count || ' ' || l.spent_cents;
  end loop;
  assert n = 1, 'busca por nombre';
  assert (select count(*) from public.admin_customer_list('@luisa.g', 25, 0)) = 1, 'busca por Instagram';
  raise notice 'OK F1 — clientas: búsqueda por nombre/Instagram con pedidos y gasto';
end $$;

-- Cambios y devoluciones
do $$
declare v uuid; r public.return_requests; e text; item uuid;
begin
  select id into item from public.order_items where order_id = current_setting('t.o')::uuid;
  v := public.admin_create_return(current_setting('t.o')::uuid, item, 'return', 'change_of_mind', 'No le gustó el tamaño');
  select * into r from public.return_requests where id = v;
  assert r.excluded_item and r.customer_pays_return and r.within_window is null, 'aretes excluidos, paga la clienta, sin fecha de entrega';
  begin perform public.admin_update_return(v, 'rejected', '', null); exception when others then e := sqlerrm; end;
  assert e = 'REASON_REQUIRED', 'rechazo con motivo';
  perform public.admin_update_return(v, 'approved', 'Excepción aprobada por la dueña', null);
  select * into r from public.return_requests where id = v;
  assert r.refund_due_on = public.add_business_days((now() at time zone 'America/New_York')::date, 5), 'reembolso en 5 días hábiles';
  e := null;
  begin perform public.admin_update_return(v, 'exchanged', null, null); exception when others then e := sqlerrm; end;
  assert e = 'INVALID_TRANSITION', 'una devolución no se cierra como cambio';
  perform public.admin_update_return(v, 'refunded', null, null);
  assert (select status from public.return_requests where id = v) = 'refunded', 'cerrada';
  assert public.add_business_days('2026-12-04', 5) = '2026-12-11', 'vie + 5 hábiles = vie siguiente';
  raise notice 'OK F2 — devoluciones: excluidos marcados, motivo al rechazar, reembolso en 5 días hábiles';
end $$;

-- Cupones Instagram
do $$
declare r jsonb; d public.discounts; s jsonb; e text;
begin
  r := public.admin_create_campaign_coupon('instagram_ugc', 10, '@luisa.g', (select id from public.customers where email = 'luisa@test.com'), null);
  select * into d from public.discounts where id = (r ->> 'id')::uuid;
  assert d.code::text ~ '^IG-[A-Z2-9]{6}$' and d.percent_off = 10 and d.usage_limit = 1 and d.is_active and d.instagram_handle = 'luisa.g', 'cupón individual';
  begin perform public.admin_create_campaign_coupon('instagram_ugc', 10, 'mal handle!', null, null); exception when others then e := sqlerrm; end;
  assert e = 'INVALID_INSTAGRAM', 'usuario de Instagram válido';
  s := public.admin_campaign_stats('instagram_ugc');
  assert (s ->> 'codes')::int = 1 and (s ->> 'used')::int = 0 and (s ->> 'orders')::int = 0, 'estadística inicial';
  raise notice 'OK F3 — cupón IG: 10 %%, un uso, usuario de Instagram, estadística de campaña';
end $$;
reset role;

-- Staff no crea cupones ni ve estadísticas de campaña
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', true);
do $$
declare e text;
begin
  begin perform public.admin_create_campaign_coupon('instagram_ugc', 10, null, null, null); exception when others then e := sqlerrm; end;
  assert e = 'FORBIDDEN', 'staff sin cupones';
  assert (select count(*) from public.admin_customer_list(null, 25, 0)) >= 1, 'staff sí ve clientas';
  raise notice 'OK F4 — permisos: staff ve clientas, solo admin crea cupones';
end $$;
reset role;
do $$ begin
  assert (select duration_days from public.warranty_policies where code = 'wear_components') = 30, 'hilo/neopreno 30 días';
  raise notice 'OK F5 — hilo y neopreno: 30 días';
end $$;
rollback;
