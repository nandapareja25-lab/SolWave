-- Carga de la compra real D'Lujo: DLJ-15046 (compra) + DLJ-15304 (cambio). Reemplaza la cotización DLJ-1202.
begin;
select set_config('request.jwt.claims', '{"sub":"__OWNER__","aal":"aal2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '__OWNER__', true);
do $load$
declare
  d jsonb := '{"p":[["7328","Topitos circón verde esmeralda 3 mm","topitos","3 mm","topitos-circon-verde-esmeralda-3-mm-7328"],["7326","Topitos circón negro 4 mm","topitos","4 mm","topitos-circon-negro-4-mm-7326"],["7263","Topitos cruz verde esmeralda 0,7 cm","topitos","0,7 cm","topitos-cruz-verde-esmeralda-0-7-cm-7263"],["7262","Topitos cuadrado verde esmeralda 4 mm","topitos","4 mm","topitos-cuadrado-verde-esmeralda-4-mm-7262"],["7137","Topitos cuadrado tipo oro verde esmeralda 4 mm","topitos","4 mm","topitos-cuadrado-tipo-oro-verde-esmeralda-4-mm-7137"],["7280","Pulsera trébol verde esmeralda fino 18 + 5 cm","pulseras","18 + 5 cm","pulsera-trebol-verde-esmeralda-fino-18-5-cm-7280"],["7264","Topitos caja puntos verde esmeralda 4 mm","topitos","4 mm","topitos-caja-puntos-verde-esmeralda-4-mm-7264"],["6403","Cadena Caracol 1,8 mm 45 cm","cadenas","1,8 mm · 45 cm","cadena-caracol-1-8-mm-45-cm-6403"],["7286","Dije trébol Clover mini verde esmeralda 0,9 cm","dijes","0,9 cm","dije-trebol-clover-mini-verde-esmeralda-0-9-cm-7286"],["6419","Cadena Cubanita 2 mm 45 cm","cadenas","2 mm · 45 cm","cadena-cubanita-2-mm-45-cm-6419"],["6411","Cadena Cartier 3x1 delgada 1 mm 45 cm","cadenas","1 mm · 45 cm","cadena-cartier-3x1-delgada-1-mm-45-cm-6411"],["6401","Cadena Singapur 1 mm 45 cm","cadenas","1 mm · 45 cm","cadena-singapur-1-mm-45-cm-6401"],["6410-6443","Set Protección San Benito (cadena + dije)","sets",null,"set-proteccion-san-benito-cadena-dije-6410-6443"],["6452","Dije Virgen de Guadalupe","dijes",null,"dije-virgen-de-guadalupe-6452"],["7358","Dije Clover mini negro 0,9 cm","dijes","0,9 cm","dije-clover-mini-negro-0-9-cm-7358"],["7477","Dije cruz verde esmeralda 0,7 cm","dijes","0,7 cm","dije-cruz-verde-esmeralda-0-7-cm-7477"],["7437","Dije San Benito diamantado 1,2 cm","dijes","1,2 cm","dije-san-benito-diamantado-1-2-cm-7437"],["6814","Dije trébol diamantado 1,4 cm","dijes","1,4 cm","dije-trebol-diamantado-1-4-cm-6814"],["7248","Dije trébol nácar negro 1,1 cm","dijes","1,1 cm","dije-trebol-nacar-negro-1-1-cm-7248"],["6323","Dije avión liso 2 cm","dijes","2 cm","dije-avion-liso-2-cm-6323"],["7257","Dije corazón diamantado 1 cm","dijes","1 cm","dije-corazon-diamantado-1-cm-7257"],["7256","Dije cruz imperial centro verde esmeralda 2,5 cm","dijes","2,5 cm","dije-cruz-imperial-centro-verde-esmeralda-2-5-cm-7256"],["7254","Dije rondel esmeralda puntos cristal 1,2 cm","dijes","1,2 cm","dije-rondel-esmeralda-puntos-cristal-1-2-cm-7254"],["6526","Dije Protección 3 Gracias 1 cm","dijes","1 cm","dije-proteccion-3-gracias-1-cm-6526"],["7272","Candongas Milano cristal · ref. 7272","aretes",null,"candongas-milano-cristal-ref-7272-7272"],["7273","Candongas Milano cristal · ref. 7273","aretes",null,"candongas-milano-cristal-ref-7273-7273"],["7267","Topitos corona RX verde esmeralda 0,7 cm","topitos","0,7 cm","topitos-corona-rx-verde-esmeralda-0-7-cm-7267"],["7138","Topitos corazón caja tipo oro verde esmeralda 5 mm","topitos","5 mm","topitos-corazon-caja-tipo-oro-verde-esmeralda-5-mm-7138"],["7140","Topitos trébol tipo oro verde esmeralda 0,7 cm","topitos","0,7 cm","topitos-trebol-tipo-oro-verde-esmeralda-0-7-cm-7140"],["7287","Topitos trébol Clover diamantado 1,2 cm","topitos","1,2 cm","topitos-trebol-clover-diamantado-1-2-cm-7287"],["7266","Topitos flor cristal rondel 0,6 cm","topitos","0,6 cm","topitos-flor-cristal-rondel-0-6-cm-7266"],["7350","Topitos flor tres puntos negro 0,6 cm","topitos","0,6 cm","topitos-flor-tres-puntos-negro-0-6-cm-7350"],["6407","Cadena Cartier 3x1 clásica 2,5 mm 60 cm","cadenas","2,5 mm · 60 cm","cadena-cartier-3x1-clasica-2-5-mm-60-cm-6407"],["7279","Pulsera denario balín 4 mm 18 + 5 cm","pulseras","4 mm · 18 + 5 cm","pulsera-denario-balin-4-mm-18-5-cm-7279"],["7428","Dije ratoncito 1 cm","dijes","1 cm","dije-ratoncito-1-cm-7428"],["7422","Topitos ratoncito 1 cm","topitos","1 cm","topitos-ratoncito-1-cm-7422"],["7324","Topitos Clover negro 0,7 cm","topitos","0,7 cm","topitos-clover-negro-0-7-cm-7324"],["6401-7428-7422","Conjunto Singapur + dije ratoncito + topitos ratoncito","sets",null,"conjunto-singapur-dije-ratoncito-topitos-ratoncito-6401-7428-7422"],["6419-6323","Conjunto Cubanita + dije avión","sets",null,"conjunto-cubanita-dije-avion-6419-6323"],["6411-6452","Conjunto Cartier delgada + dije Guadalupe","sets",null,"conjunto-cartier-delgada-dije-guadalupe-6411-6452"],["6411-7248","Conjunto Cartier delgada + trébol nácar negro","sets",null,"conjunto-cartier-delgada-trebol-nacar-negro-6411-7248"],["6403-6526","Conjunto Caracol + Protección 3 Gracias","sets",null,"conjunto-caracol-proteccion-3-gracias-6403-6526"],["6403-7254","Conjunto Caracol + rondel esmeralda","sets",null,"conjunto-caracol-rondel-esmeralda-6403-7254"],["6403-6814","Conjunto Caracol + trébol diamantado","sets",null,"conjunto-caracol-trebol-diamantado-6403-6814"],["6403-7358","Conjunto Caracol + Clover mini negro","sets",null,"conjunto-caracol-clover-mini-negro-6403-7358"],["6419-7477","Conjunto Cubanita + cruz verde","sets",null,"conjunto-cubanita-cruz-verde-6419-7477"],["6419-7358","Conjunto Cubanita + Clover mini negro","sets",null,"conjunto-cubanita-clover-mini-negro-6419-7358"],["6403-7256","Conjunto Caracol + cruz imperial","sets",null,"conjunto-caracol-cruz-imperial-6403-7256"],["6401-7286","Conjunto Singapur + Clover mini verde","sets",null,"conjunto-singapur-clover-mini-verde-6401-7286"],["6401-7437","Conjunto Singapur + San Benito diamantado","sets",null,"conjunto-singapur-san-benito-diamantado-6401-7437"],["6401-7257","Conjunto Singapur + corazón diamantado","sets",null,"conjunto-singapur-corazon-diamantado-6401-7257"]],"m":[["6791","Balín diamantado 4 mm · ref. 6791",null],["6878","Balín diamantado 6 mm · ref. 6878","Devuelto en el cambio DLJ-15304"],["6369","Balín liso dorado 3 mm · ref. 6369",null],["6370","Balín liso dorado 4 mm · ref. 6370",null],["6626","Neopreno negro liso 4 mm · ref. 6626",null],["6628","Neopreno negro liso 6 mm · ref. 6628",null],["6630","Neopreno negro liso 8 mm · ref. 6630",null],["6627","Neopreno rojo liso 4 mm · ref. 6627",null],["6629","Neopreno rojo liso 6 mm · ref. 6629",null],["6631","Neopreno rojo liso 8 mm · ref. 6631",null],["6923","Bola neopreno azul 4 mm · ref. 6923",null],["6922","Bola neopreno azul 6 mm · ref. 6922",null],["6920","Bola neopreno azul 8 mm · ref. 6920",null],["7472","Herraje mini Guadalupe · ref. 7472",null],["7473","Herraje Guadalupe diamantado 1 cm · ref. 7473",null],["7475","Herraje pasante San Benito 1 cm · ref. 7475",null],["7259","Herraje trébol pequeño puntos verde 0,7 cm · ref. 7259",null],["7258","Herraje trébol verde esm. 1,1 cm · ref. 7258",null],["7342","Herraje trébol gold diamantado 1,2 cm · ref. 7342",null],["6632","Neopreno rosado liso 4 mm · ref. 6632",null],["PANO01","Paño exhibidor de joyas · ref. PANO01","No se usa"],["6781","Estuche en tela (obsequio) · ref. 6781","No se usa"],["7494","Balín 5 mm dorado diamantado · ref. 7494",null],["7347","Herraje Rolex gold 2,6 cm · ref. 7347",null]],"l46":[["m","6791",1,"Balín diamantado 4 mm",100,"1950.0054"],["m","6878",2,"Balín diamantado 6 mm",100,"4949.9954"],["m","6369",3,"Balín liso dorado 3 mm",100,"800.0013"],["m","6370",4,"Balín liso dorado 4 mm",100,"1199.996"],["m","6626",5,"Neopreno negro liso 4 mm",50,"149.9996"],["m","6628",6,"Neopreno negro liso 6 mm",100,"149.9995"],["m","6630",7,"Neopreno negro liso 8 mm",50,"149.9996"],["m","6627",8,"Neopreno rojo liso 4 mm",50,"149.9996"],["m","6629",9,"Neopreno rojo liso 6 mm",100,"149.9995"],["m","6631",10,"Neopreno rojo liso 8 mm",50,"149.9996"],["m","6923",11,"Bola neopreno azul 4 mm",25,"149.9996"],["m","6922",12,"Bola neopreno azul 6 mm",50,"149.9996"],["m","6920",13,"Bola neopreno azul 8 mm",25,"149.9996"],["p","7328",14,"Topo circón verde esm. 3 mm",1,"12500"],["p","7326",15,"Topo circón negro 4 mm",1,"15000"],["p","7263",16,"Topo cruz verde esm. 0,7 cm",1,"27500"],["p","7262",17,"Topo cuadrado verde esm. 4 mm",1,"22500"],["p","7137",18,"Topo cuadrado tipo oro verde esm. 4 mm",1,"22500"],["m","7472",19,"Herraje mini Guadalupe",5,"9999.998"],["m","7473",20,"Herraje Guadalupe diamantado 1 cm",3,"17499.996667"],["m","7475",21,"Herraje pasante San Benito 1 cm",2,"30000"],["m","7259",22,"Herraje trébol pequeño puntos verde 0,7 cm",2,"17499.995"],["m","7258",23,"Herraje trébol verde esm. 1,1 cm",2,"20000.005"],["m","7342",24,"Herraje trébol gold diamantado 1,2 cm",1,"30000"],["m","6632",25,"Neopreno rosado liso 4 mm",100,"149.9995"],["p","7280",26,"Pulsera tipo trébol verde esm. fino 18+5 cm",1,"49999.99"],["p","7264",27,"Topo caja puntos verde esm. 4 mm",1,"25000"],["p","6403",28,"Cadena Caracol 1,8 mm 45 cm",1,"39999.99"],["p","7286",29,"Dije trébol Clover mini verde esm. 0,9 cm",1,"22500"],["p","6419",30,"Cadena Cubanita 2 mm 45 cm",3,"39999.996667"],["p","6411",31,"Cadena Cartier 3x1 delgada 1 mm 45 cm",3,"39999.996667"],["p","6403",32,"Cadena Caracol 1,8 mm 45 cm",3,"39999.996667"],["p","6401",33,"Cadena Singapur 1 mm 45 cm",3,"39999.996667"],["p","6410-6443",34,"Set Protección San Benito (cadena + dije)",1,"49999.99"],["p","6401",35,"Cadena Singapur del set Guadalupe (división aprobada)",1,"40000"],["p","6452",35,"Dije Guadalupe del set (división aprobada)",1,"9999.99"],["p","7358",36,"Dije Clover mini negro 0,9 cm",1,"22500"],["p","7286",37,"Dije trébol Clover mini verde esm. 0,9 cm",1,"22500"],["p","7477",38,"Dije cruz verde esm. 0,7 cm",1,"20000"],["p","7437",39,"Dije San Benito diamantado 1,2 cm",1,"15000"],["p","6814",40,"Dije trébol diamantado 1,4 cm",1,"25000"],["p","7248",41,"Dije trébol nácar negro 1,1 cm",1,"27500"],["p","6323",42,"Dije avión liso 2 cm",1,"17500"],["p","7257",43,"Dije corazón diamantado 1 cm",1,"27500"],["p","7256",44,"Dije cruz imperial centro verde esm. 2,5 cm",1,"39999.99"],["p","7254",45,"Dije rondel esmeralda puntos cristal 1,2 cm",1,"25000"],["p","6526",46,"Dije Protección 3 Gracias 1 cm",1,"20000"],["p","7272",47,"Candongas Milano, par ref. 7272",1,"32500"],["p","7273",47,"Candongas Milano, par ref. 7273",1,"32500"],["p","7267",48,"Topo corona RX verde esm. 0,7 cm",1,"32499.99"],["p","7138",49,"Topo corazón caja tipo oro verde esm. 5 mm",1,"22500"],["p","7140",50,"Topo trébol tipo oro verde esm. 0,7 cm",1,"27500"],["p","7287",51,"Topo trébol Clover diamantado 1,2 cm",1,"32499.99"],["p","7266",52,"Topo flor cristal rondel 0,6 cm",1,"15000"],["p","7350",53,"Topo flor tres puntos negro 0,6 cm",1,"17500"],["m","PANO01",54,"Paño exhibidor de joyas",1,"0"],["m","6781",55,"Estuche en tela (obsequio)",12,"0"]],"l04":[["m","7494",null,"Balín 5 mm dorado diamantado",100,"1650"],["p","6407",null,"Cadena Cartier 3x1 clásica 2,5 mm 60 cm",1,"60000"],["p","7279",null,"Pulsera denario balín 4 mm 18+5 cm",1,"55000"],["m","7347",null,"Herraje Rolex gold 2,6 cm",1,"39500"],["p","6401",null,"Cadena Singapur 1 mm 45 cm",1,"40000"],["p","7428",null,"Dije ratoncito 1 cm",1,"12500"],["p","7422",null,"Topo ratoncito 1 cm",1,"15000"],["p","6403",null,"Cadena Caracol 1,8 mm 45 cm",1,"40000"],["p","7358",null,"Dije Clover mini negro 0,9 cm",1,"22500"],["p","7324",null,"Topo Clover negro 0,7 cm",1,"30000"]],"k":[["6401-7428-7422",["6401","7428","7422"]],["6419-6323",["6419","6323"]],["6411-6452",["6411","6452"]],["6411-7248",["6411","7248"]],["6403-6526",["6403","6526"]],["6403-7254",["6403","7254"]],["6403-6814",["6403","6814"]],["6403-7358",["6403","7358"]],["6419-7477",["6419","7477"]],["6419-7358",["6419","7358"]],["6403-7256",["6403","7256"]],["6401-7286",["6401","7286"]],["6401-7437",["6401","7437"]],["6401-7257",["6401","7257"]]],"pr":{"6411":5999,"6407":8999,"6401":5999,"7286":3999,"7280":7999,"7328":2999,"7326":2999,"7263":4499,"7262":3999,"7137":3999,"7264":4499,"7267":4999,"7138":3999,"7140":4499,"7287":4999,"7266":3499,"7350":3499,"7324":4999,"7272":5499,"7273":5499,"7279":8999,"6410-6443":7999,"6401-7428-7422":11999,"6419-6323":7999,"6411-6452":8999,"6411-7248":9999,"6403-6526":8999,"6403-7254":9999,"6403-6814":9999,"6403-7358":8999,"6419-7477":8999,"6419-7358":8999,"6403-7256":11999,"6401-7286":8999,"6401-7437":8999,"6401-7257":9999}}'::jsonb;
  sup uuid := (select id from public.suppliers where name = 'DLUJO Joyería S.A.S.');
  x jsonb; k jsonb; c text; i integer; v_id uuid; p46 uuid; p04 uuid; t numeric; r record;
  vmap jsonb := '{}'; mmap jsonb := '{}';
begin
  assert public.is_admin(), 'sin permiso de administración';
  assert sup is not null, 'falta el proveedor';

  -- 1. Retirar la cotización DLJ-1202 y sus borradores (sin ventas ni fotos).
  create temp table _old on commit drop as
    select p.id product_id, v.id variant_id from public.products p join public.product_variants v on v.product_id = p.id
     where 'factura-dlj-1202' = any (p.tags);
  assert (select count(distinct product_id) from _old) = 41, 'se esperaban los borradores de la cotización';
  assert not exists (select 1 from public.order_items oi join _old o on o.variant_id = oi.variant_id), 'hay ventas';
  assert not exists (select 1 from public.product_media m join _old o on o.product_id = m.product_id), 'hay fotos';
  -- El historial es inmutable para el uso normal; aquí se apaga solo durante este retiro y se vuelve a encender.
  alter table public.inventory_movements disable trigger inventory_movements_immutable;
  alter table public.variant_costs disable trigger variant_costs_immutable;
  delete from public.inventory_movements where variant_id in (select variant_id from _old);
  delete from public.price_recommendations where variant_id in (select variant_id from _old);
  delete from public.variant_costs where variant_id in (select variant_id from _old);
  delete from public.purchases where reference = 'DLJ-1202' and status = 'draft';
  delete from public.products where id in (select product_id from _old);
  alter table public.variant_costs enable trigger variant_costs_immutable;
  alter table public.inventory_movements enable trigger inventory_movements_immutable;

  -- 2. Materiales e insumos.
  for x in select * from jsonb_array_elements(d -> 'm') loop
    insert into public.materials (name, unit, reference, supplier_id, notes)
    values (x ->> 1, 'unidad', x ->> 0, sup, x ->> 2) returning id into v_id;
    mmap := mmap || jsonb_build_object(x ->> 0, v_id);
  end loop;

  -- 3. Productos en borrador, SKU = referencia del proveedor, sin precio de venta.
  for x in select * from jsonb_array_elements(d -> 'p') loop
    perform public.admin_upsert_product(jsonb_build_object('status', 'draft', 'category_slug', x ->> 2, 'measurements', x ->> 3,
      'translation', jsonb_build_object('name', x ->> 1, 'slug', x ->> 4),
      'variants', jsonb_build_array(jsonb_build_object('sku', x ->> 0, 'title', 'Única', 'price_cents', 0))));
    select v.id into v_id from public.product_variants v join public.product_translations pt on pt.product_id = v.product_id and pt.locale = 'es'
     where pt.slug = x ->> 4;
    update public.product_variants set supplier_id = sup where id = v_id;
    vmap := vmap || jsonb_build_object(x ->> 0, v_id);
  end loop;

  -- 4. Compra DLJ-15046.
  p46 := public.admin_save_purchase(jsonb_build_object('reference', 'DLJ-15046', 'purchased_at', '2026-11-25',
    'currency', 'COP', 'fx_cop_per_usd', 3400, 'fx_note', 'Tasa que usaste para pagar la compra', 'allocation_method', 'value',
    'supplier_id', sup,
    'notes', 'Factura real. Totales netos de línea (ya incluyen el descuento del 50 % y el IVA). El ítem 35 se dividió entre la cadena Singapur y el dije Guadalupe; el ítem 47 en sus dos pares de candongas.',
    'lines', (select jsonb_agg(jsonb_build_object('kind', case when e ->> 0 = 'p' then 'product' else 'material' end,
                'variant_id', case when e ->> 0 = 'p' then vmap ->> (e ->> 1) end,
                'material_id', case when e ->> 0 = 'm' then mmap ->> (e ->> 1) end,
                'description', case when e ->> 2 is null then e ->> 3 else 'Ítem ' || (e ->> 2) || ' · ' || (e ->> 3) end,
                'quantity', (e ->> 4)::numeric, 'unit_amount', (e ->> 5)::numeric) order by o)
              from jsonb_array_elements(d -> 'l46') with ordinality as a(e, o))));
  update public.purchases set invoice_total = 2539999.34 where id = p46;
  insert into public.purchase_adjustments (purchase_id, kind, description, currency, amount)
  values (p46, 'rounding', 'Redondeo de la factura: las 55 líneas suman 2.539.999,41 COP y el total impreso es 2.539.999,34 COP', 'COP', -0.07);
  perform public.admin_confirm_purchase(p46);

  -- 5. Cambio DLJ-15304 (sin pago adicional).
  p04 := public.admin_save_purchase(jsonb_build_object('reference', 'DLJ-15304', 'purchased_at', '2026-11-27',
    'currency', 'COP', 'fx_cop_per_usd', 3400, 'fx_note', 'Misma tasa de la compra original', 'allocation_method', 'value',
    'supplier_id', sup,
    'notes', 'Cambio de mercancía sin pago adicional. Sale la ref. 6878 y entran estas referencias con el valor de la observación de la orden.',
    'lines', (select jsonb_agg(jsonb_build_object('kind', case when e ->> 0 = 'p' then 'product' else 'material' end,
                'variant_id', case when e ->> 0 = 'p' then vmap ->> (e ->> 1) end,
                'material_id', case when e ->> 0 = 'm' then mmap ->> (e ->> 1) end,
                'description', e ->> 3, 'quantity', (e ->> 4)::numeric, 'unit_amount', (e ->> 5)::numeric) order by o)
              from jsonb_array_elements(d -> 'l04') with ordinality as a(e, o))));
  update public.purchases set kind = 'exchange', related_purchase_id = p46, invoice_total = 0 where id = p04;
  insert into public.purchase_adjustments (purchase_id, kind, description, currency, amount, material_id, quantity) values
   (p04, 'return', 'Devolución de 100 balines diamantados de 6 mm (ref. 6878)', 'COP', -494999.54, (mmap ->> '6878')::uuid, 100),
   (p04, 'exchange_difference', 'Diferencia del cambio: devolviste 494.999,54 COP y recibiste 494.500 COP, sin pago adicional', 'COP', 499.54, null, null),
   (p04, 'unused_material', '15 estuches en tela que no se usan (gasto de material no utilizado; no es inventario ni se reparte en las joyas)', 'COP', 15000, (mmap ->> '6781')::uuid, 15);
  perform public.admin_confirm_purchase(p04);

  -- 6. Inventario de lo recibido, con el costo de su línea.
  for r in select pl.variant_id, pl.quantity, p.reference, (select vc.id from public.variant_costs vc where vc.purchase_line_id = pl.id) cost_id
             from public.purchase_lines pl join public.purchases p on p.id = pl.purchase_id
            where p.id in (p46, p04) and pl.kind = 'product' order by p.purchased_at, pl.position loop
    perform public.adjust_inventory(r.variant_id, 'restock', r.quantity::integer, 'Compra ' || r.reference, r.cost_id);
  end loop;
  update public.materials set is_active = false where id in ((mmap ->> '6878')::uuid, (mmap ->> 'PANO01')::uuid, (mmap ->> '6781')::uuid);

  -- 7. Conjuntos: componentes, armado y descuento de piezas.
  for k in select * from jsonb_array_elements(d -> 'k') loop
    i := 0;
    for c in select jsonb_array_elements_text(k -> 1) loop
      insert into public.kit_components (kit_variant_id, component_variant_id, position)
      values ((vmap ->> (k ->> 0))::uuid, (vmap ->> c)::uuid, i);
      i := i + 1;
    end loop;
    perform public.admin_assemble_kit((vmap ->> (k ->> 0))::uuid, 1);
  end loop;

  -- 8. Precios propuestos (borrador pendiente de aprobación; no se cobran ni se publican).
  update public.product_variants v set proposed_price_cents = (e.value)::integer,
         proposed_price_note = 'Propuesto en la lista de precios, pendiente de tu aprobación'
    from jsonb_each_text(d -> 'pr') e where v.id = (vmap ->> e.key)::uuid;

  -- 9. Comprobaciones.
  select sum(total_cop) into t from public.v_purchase_totals where purchase_id in (p46, p04);
  assert t = 2539999.34, 'total COP ' || t;
  assert round(t / 3400, 2) = 747.06, 'total USD';
  assert not exists (select 1 from public.products p join public.product_variants v on v.product_id = p.id
                      where v.supplier_id = sup and (p.status <> 'draft' or v.price_cents <> 0)), 'algo quedó publicado o con precio';
end $load$;
commit;
