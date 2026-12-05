-- Costos PROVISIONALES (estimados, sin confirmar con el proveedor).
-- Caso: el set 6410-6443 se compró entero (DLJ-15046 ítem 34, 49.999,99 COP) y se separó en cadena 6410 y dije 6443.
-- El total histórico se conserva; el reparto entre las dos piezas es una estimación hasta que D'Lujo lo confirme.
-- El historial de costos es inmutable: se agrega una fila nueva con source = 'estimate' (las anteriores quedan intactas).
alter table public.variant_costs drop constraint variant_costs_source_check;
alter table public.variant_costs add constraint variant_costs_source_check
  check (source in ('manual', 'legacy', 'purchase', 'fabrication', 'adjustment', 'assembly', 'estimate'));

insert into public.variant_costs (variant_id, original_currency, original_amount, fx_cop_per_usd, is_current, notes, source)
select v.id, 'COP', x.amount, 3400, true,
       format('PROVISIONAL (estimado, sin confirmar): parte de %s del set 6410-6443 comprado entero (DLJ-15046 ítem 34). '
              'Total histórico conservado: 49.999,99 COP. Confirmar el reparto con D''Lujo.', x.part),
       'estimate'
  from (values ('6410', 40000::numeric, 'la cadena'), ('6443', 9999.99::numeric, 'el dije')) x(sku, amount, part)
  join public.product_variants v on v.sku = x.sku
 where not exists (select 1 from public.variant_costs c where c.variant_id = v.id and c.source = 'estimate');
