-- P2 · Empaque por producto, sin duplicar costos (aprobado por la dueña: «asignar empaques a cada producto y verificar
-- que sus costos no se dupliquen en Contabilidad»).
--  • Crea el «Empaque estándar MAXLO» con lo que la política promete gratis: cajita de joyería + certificado de garantía
--    + tarjeta. NO incluye la bolsa de regalo: esa se cobra aparte ($2.99) y ya se descuenta sola al venderse.
--  • Lo asigna a los productos que todavía no tienen empaque (no toca los que ya tienen uno).
--  • Al empacar un pedido se descuenta el empaque de CADA joya × su cantidad (antes: uno por pedido). Sigue siendo una
--    sola vez por pedido (packaged_at). Contabilidad lee solo esos movimientos de inventario → ningún costo se cuenta dos veces.
--  • Solo se descuentan insumos vinculados a un material del inventario (hoy: la cajita). El certificado y la tarjeta
--    no tienen rendimiento por hoja registrado: no se inventa; cuando la dueña lo cargue, se descontarán solos.
-- No cambia precios, inventario de joyas ni pedidos existentes.

do $$
declare v_type uuid;
begin
  select id into v_type from public.packaging_types where name = 'Empaque estándar MAXLO';
  if v_type is null then
    insert into public.packaging_types (name, notes)
    values ('Empaque estándar MAXLO', 'Incluido gratis en cada joya: cajita, certificado de garantía y tarjeta. La bolsa de regalo es aparte.')
    returning id into v_type;
  end if;

  insert into public.packaging_type_items (packaging_type_id, item_id, quantity)
  select v_type, i.id, 1
  from (select distinct on (kind) id, kind from public.packaging_items
         where is_active and kind in ('box', 'warranty_card', 'thank_you_card') order by kind, created_at) i
  on conflict (packaging_type_id, item_id) do nothing;

  update public.products set packaging_type_id = v_type where packaging_type_id is null;
end $$;

-- Empacar: el empaque de cada joya × cantidad. p_type queda como respaldo para joyas sin empaque asignado (puede ser null).
create or replace function public.admin_order_pack(p_order uuid, p_type uuid)
returns numeric language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_cost numeric := 0; r record; v_types int := 0;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.packaged_at is not null then raise exception 'ALREADY_PACKED' using errcode = 'P0001'; end if;
  if o.status not in ('paid', 'preparing') then raise exception 'INVALID_TRANSITION' using errcode = 'P0001'; end if;
  if exists (select 1 from public.order_items oi left join public.products p on p.id = oi.product_id
              where oi.order_id = p_order and oi.product_id is not null and p.packaging_type_id is null) and p_type is null then
    raise exception 'PACKAGING_MISSING' using errcode = 'P0001';
  end if;

  for r in
    select coalesce(p.packaging_type_id, p_type) as type_id, sum(oi.quantity)::int as qty
      from public.order_items oi left join public.products p on p.id = oi.product_id
     where oi.order_id = p_order and oi.product_id is not null
     group by 1
  loop
    v_types := v_types + 1;
    -- un tipo sin insumos del inventario (p. ej. solo papelería sin rendimiento cargado) no bloquea el empaque
    if exists (select 1 from public.packaging_type_items t join public.packaging_items i on i.id = t.item_id
                where t.packaging_type_id = r.type_id and i.material_id is not null) then
      v_cost := v_cost + public.admin_prepare_orders(r.type_id, r.qty, format('Pedido #%s', o.order_number));
    end if;
  end loop;
  if v_types = 0 then raise exception 'NOT_FOUND'; end if;

  update public.orders set packaged_at = now(),
         packaging_type_id = coalesce(p_type, (select p.packaging_type_id from public.order_items oi join public.products p on p.id = oi.product_id
                                               where oi.order_id = p_order and p.packaging_type_id is not null limit 1)),
         updated_at = now(),
         status = (case when status = 'paid' then 'preparing' else status end)::public.order_status
   where id = p_order;
  insert into public.order_events (order_id, type, from_status, to_status, message, actor_id)
  values (p_order, 'packed', o.status, 'preparing', format('Empacado según el empaque de cada joya (insumos US$%s)', to_char(round(v_cost, 2), 'FM999990.00')), (select auth.uid()));
  return v_cost;
end $$;
