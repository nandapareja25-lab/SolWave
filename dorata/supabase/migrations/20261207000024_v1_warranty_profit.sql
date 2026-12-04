-- =============================================================================
-- v1.0 · Garantía de balinería = 4 años (dato confirmado por la dueña, 7-dic-2026).
--  Joyería terminada sigue en 1 año. Se renombra el código (ningún dato lo usa por
--  texto: los productos y categorías apuntan por id) y se actualizan los textos.
--  En una base nueva (pruebas) no hay filas aún: el seed ya trae los valores nuevos.
-- =============================================================================
update public.warranty_policies
   set code = 'ball_beads_4y', duration_months = 48, updated_at = now()
 where code = 'ball_beads_5y';

update public.warranty_policy_translations t
   set name = case t.locale when 'es' then 'Garantía 4 años' else '4-year warranty' end,
       summary = case t.locale
         when 'es' then 'Garantía de color por 4 años en balinería de oro laminado, incluso con piscina, mar, sudor, cremas y lociones.'
         else '4-year color warranty on gold-filled beads, even with pools, sea water, sweat, creams and lotions.' end
  from public.warranty_policies p
 where p.id = t.warranty_policy_id and p.code = 'ball_beads_4y';

update public.warranty_policy_translations t
   set summary = case t.locale
         when 'es' then 'No incluidos en la garantía de 4 años de la balinería. Condiciones por definir.'
         else 'Not included in the 4-year bead warranty. Terms to be defined.' end
  from public.warranty_policies p
 where p.id = t.warranty_policy_id and p.code = 'wear_components';
