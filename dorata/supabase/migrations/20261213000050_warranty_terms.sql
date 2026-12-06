-- Condiciones de garantía aprobadas (ES/EN): color, defectos de fabricación 3 meses, regalo, pérdida de componentes por defecto.
update warranty_policies set sort_order = case code when 'ball_beads_4y' then 1 when 'finished_pieces_1y' then 2 when 'wear_components' then 3 else sort_order end;
with v(code, locale, name, summary, coverage_md, exclusions_md) as (values
('ball_beads_4y','es','Balinería de oro laminado','Color: 4 años, incluso con agua, piscina, mar, sudor, cremas, lociones y perfumes. Defectos de fabricación: 3 meses.',
$$- **Color (4 años desde la compra):** pérdida o cambio de color propio del proceso de laminado, con exposición normal a agua, piscina, mar, sudor, cremas, lociones y perfumes.
- **Defectos de fabricación (3 meses desde la compra):** fallas de ensamble, del proceso de laminado o porosidad.
- Si un defecto de fabricación causa la pérdida de un componente dentro del plazo, se cubre cuando pueda comprobarse.
- También ampara a quien recibe la joya de regalo, con el certificado o el comprobante de compra.$$,
$$- Roturas, golpes, caídas, tirones o enganches accidentales.
- Modificaciones, ajustes o reparaciones hechos por terceros.
- Mal uso o desgaste natural por el uso.
- Daños causados por ácidos u otros químicos fuertes.
- Pérdida de componentes sin un defecto de fabricación comprobable.
- El hilo y el neopreno, que tienen su propia garantía de 30 días.$$),
('ball_beads_4y','en','Gold-layered beads','Color: 4 years, even with water, pools, the ocean, sweat, creams, lotions and perfume. Manufacturing defects: 3 months.',
$$- **Color (4 years from purchase):** loss or change of color caused by the layering process, with normal exposure to water, pools, the ocean, sweat, creams, lotions and perfume.
- **Manufacturing defects (3 months from purchase):** assembly flaws, layering-process flaws or porosity.
- If a manufacturing defect causes a component to be lost within the period, it is covered when it can be verified.
- It also covers whoever receives the piece as a gift, with the certificate or proof of purchase.$$,
$$- Accidental breakage, impacts, drops, pulls or snags.
- Modifications, adjustments or repairs made by third parties.
- Misuse or natural wear from use.
- Damage caused by acids or other harsh chemicals.
- Lost components without a verifiable manufacturing defect.
- Cord and neoprene, which have their own 30-day warranty.$$),
('finished_pieces_1y','es','Joyas de oro laminado','Color: 1 año, incluso con agua, piscina, mar, sudor, cremas, lociones y perfumes. Defectos de fabricación: 3 meses.',
$$- **Color (1 año desde la compra):** pérdida o cambio de color propio del proceso de laminado, con exposición normal a agua, piscina, mar, sudor, cremas, lociones y perfumes.
- **Defectos de fabricación (3 meses desde la compra):** fallas de ensamble, broches o soldaduras, del proceso de laminado o porosidad.
- Si un defecto de fabricación causa la pérdida de un componente dentro del plazo, se cubre cuando pueda comprobarse.
- También ampara a quien recibe la joya de regalo, con el certificado o el comprobante de compra.$$,
$$- Roturas, golpes, caídas, tirones o enganches accidentales.
- Modificaciones, ajustes o reparaciones hechos por terceros.
- Mal uso o desgaste natural por el uso.
- Daños causados por ácidos u otros químicos fuertes.
- Pérdida de piezas o componentes sin un defecto de fabricación comprobable.$$),
('finished_pieces_1y','en','Gold-layered jewelry','Color: 1 year, even with water, pools, the ocean, sweat, creams, lotions and perfume. Manufacturing defects: 3 months.',
$$- **Color (1 year from purchase):** loss or change of color caused by the layering process, with normal exposure to water, pools, the ocean, sweat, creams, lotions and perfume.
- **Manufacturing defects (3 months from purchase):** assembly, clasp or solder flaws, layering-process flaws or porosity.
- If a manufacturing defect causes a component to be lost within the period, it is covered when it can be verified.
- It also covers whoever receives the piece as a gift, with the certificate or proof of purchase.$$,
$$- Accidental breakage, impacts, drops, pulls or snags.
- Modifications, adjustments or repairs made by third parties.
- Misuse or natural wear from use.
- Damage caused by acids or other harsh chemicals.
- Lost pieces or components without a verifiable manufacturing defect.$$),
('wear_components','es','Hilo y neopreno','30 días por defectos de fabricación. Es independiente de la garantía de color de la balinería.',
$$- Defectos de fabricación del hilo o del neopreno, durante 30 días desde la compra.
- También ampara a quien recibe la joya de regalo, con el certificado o el comprobante de compra.$$,
$$- Desgaste natural o estiramiento por el uso.
- Cortes, tirones o enganches accidentales.
- Ajustes o reparaciones hechos por terceros.$$),
('wear_components','en','Cord and neoprene','30 days for manufacturing defects. Separate from the beads'' color warranty.',
$$- Manufacturing defects in the cord or neoprene, for 30 days from purchase.
- It also covers whoever receives the piece as a gift, with the certificate or proof of purchase.$$,
$$- Natural wear or stretching from use.
- Accidental cuts, pulls or snags.
- Adjustments or repairs made by third parties.$$)
)
insert into warranty_policy_translations (warranty_policy_id, locale, name, summary, coverage_md, exclusions_md)
select w.id, v.locale, v.name, v.summary, v.coverage_md, v.exclusions_md from v join warranty_policies w on w.code = v.code
on conflict (warranty_policy_id, locale) do update set name=excluded.name, summary=excluded.summary, coverage_md=excluded.coverage_md, exclusions_md=excluded.exclusions_md;
