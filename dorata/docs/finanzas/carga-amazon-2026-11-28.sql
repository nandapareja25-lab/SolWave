-- Carga de las compras Amazon del 28-nov-2026 (aplicada el 5-dic como la dueña, con verificación en dos pasos).
-- Montos tal cual los pedidos; impuestos y descuentos se reparten al confirmar (admin_confirm_purchase).
-- Pedido 112-1738553-9525053: subtotal 86.30 − descuento 0.31 + impuestos 5.70 + envío 0 = 91.69
--   24 cajas blancas 24.99 · 50 bolsas rosadas 23.75 · hilo azul 6.29 · hilo negro 4.99 · hilo rosado 5.03
--   vinilo dorado Cricut 7.69 · 24 contenedores organizadores 13.56
-- Pedido 112-2721188-5265849: subtotal 44.65 + impuestos 2.96 + envío 0 = 47.61
--   telar ajustable 8.88 · hilo rojo 7.99 · papel Koala 260 gsm 100 hojas 16.79 · cinta de transferencia Cricut 10.99
-- Resultado por renglón (USD, con su parte de impuesto/descuento):
--   26.55 · 25.23 · 6.68 · 5.30 · 5.35 · 8.17 · 14.41 = 91.69
--   9.47 · 8.52 · 17.90 · 11.72 = 47.61
-- Rendimientos sin dato quedan NULL (pendientes). Cada hilo, vinilo y cinta = 1 rollo.

begin;
select set_config('request.jwt.claims','{"sub":"__OWNER__","aal":"aal2","role":"authenticated"}',true);
select set_config('request.jwt.claim.sub','__OWNER__',true);
do $$
declare sup uuid; p1 uuid; p2 uuid; r record; i int; s1 numeric; s2 numeric;
begin
  select id into sup from public.suppliers where lower(name) = 'amazon';
  if sup is null then insert into public.suppliers (name) values ('Amazon') returning id into sup; end if;
  insert into public.materials (name, category, purchase_unit, unit, yield_per_unit, supplier_id) values
    ('Caja blanca de joyería', 'packaging', 'unidad', 'unidad', null, sup),
    ('Bolsa rosada de regalo', 'packaging', 'unidad', 'unidad', null, sup),
    ('Hilo de nylon azul', 'bracelet_raw', 'rollo', 'cm', null, sup),
    ('Hilo de nylon negro', 'bracelet_raw', 'rollo', 'cm', null, sup),
    ('Hilo de nylon rosado', 'bracelet_raw', 'rollo', 'cm', null, sup),
    ('Hilo de nylon rojo', 'bracelet_raw', 'rollo', 'cm', null, sup),
    ('Vinilo dorado Cricut', 'packaging', 'rollo', 'unidad', null, sup),
    ('Cinta de transferencia Cricut', 'packaging', 'rollo', 'unidad', null, sup),
    ('Papel fotográfico Koala doble cara 260 g/m²', 'packaging', 'hoja', 'tarjeta', null, sup),
    ('Contenedores organizadores', 'tools', 'unidad', 'unidad', null, sup),
    ('Telar ajustable para pulseras', 'tools', 'unidad', 'unidad', null, sup);
  insert into public.purchases (supplier_id, reference, purchased_at, currency, status, kind, invoice_total, notes, created_by)
  values (sup, '112-1738553-9525053', '2026-11-28', 'USD', 'draft', 'purchase', 91.69,
          'Amazon. Subtotal 86.30 − descuento 0.31 + impuestos 5.70, envío 0 = 91.69', auth.uid()) returning id into p1;
  i := 0;
  for r in select * from (values ('Caja blanca de joyería', 24, 24.99, '24 cajas blancas de joyería'), ('Bolsa rosada de regalo', 50, 23.75, '50 bolsas rosadas de regalo'),
      ('Hilo de nylon azul', 1, 6.29, 'Hilo de nylon azul'), ('Hilo de nylon negro', 1, 4.99, 'Hilo de nylon negro'),
      ('Hilo de nylon rosado', 1, 5.03, 'Hilo de nylon rosado'), ('Vinilo dorado Cricut', 1, 7.69, 'Vinilo dorado Cricut'),
      ('Contenedores organizadores', 24, 13.56, '24 contenedores organizadores')) x(n, q, tot, d) loop
    insert into public.purchase_lines (purchase_id, kind, material_id, description, quantity, unit_amount, position)
    values (p1, 'material', (select id from public.materials where name = r.n), r.d, r.q, r.tot / r.q, i); i := i + 1;
  end loop;
  insert into public.purchase_charges (purchase_id, kind, description, currency, amount) values
    (p1, 'tax', 'Impuestos', 'USD', 5.70), (p1, 'discount', 'Descuento', 'USD', 0.31);
  insert into public.purchases (supplier_id, reference, purchased_at, currency, status, kind, invoice_total, notes, created_by)
  values (sup, '112-2721188-5265849', '2026-11-28', 'USD', 'draft', 'purchase', 47.61,
          'Amazon. Subtotal 44.65 + impuestos 2.96, envío 0 tras descuento = 47.61', auth.uid()) returning id into p2;
  i := 0;
  for r in select * from (values ('Telar ajustable para pulseras', 1, 8.88, 'Telar ajustable para pulseras'), ('Hilo de nylon rojo', 1, 7.99, 'Hilo de nylon rojo'),
      ('Papel fotográfico Koala doble cara 260 g/m²', 100, 16.79, 'Papel fotográfico Koala doble cara 260 gsm, 100 hojas'),
      ('Cinta de transferencia Cricut', 1, 10.99, 'Cinta de transferencia Cricut')) x(n, q, tot, d) loop
    insert into public.purchase_lines (purchase_id, kind, material_id, description, quantity, unit_amount, position)
    values (p2, 'material', (select id from public.materials where name = r.n), r.d, r.q, r.tot / r.q, i); i := i + 1;
  end loop;
  insert into public.purchase_charges (purchase_id, kind, description, currency, amount) values (p2, 'tax', 'Impuestos', 'USD', 2.96);
  perform public.admin_confirm_purchase(p1);
  perform public.admin_confirm_purchase(p2);
  select sum(line_total_usd) into s1 from public.purchase_lines where purchase_id = p1;
  select sum(line_total_usd) into s2 from public.purchase_lines where purchase_id = p2;
  assert s1 = 91.69 and s2 = 47.61, format('no cuadra: %s / %s', s1, s2);
  update public.packaging_items set material_id = (select id from public.materials where name = 'Caja blanca de joyería'), unit_cost_usd = null where name = 'Caja de joyería';
  update public.packaging_items set material_id = (select id from public.materials where name = 'Bolsa rosada de regalo'), unit_cost_usd = null where name = 'Bolsa';
end $$;
commit;
