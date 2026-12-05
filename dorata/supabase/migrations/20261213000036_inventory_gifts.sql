-- =============================================================================
-- Regalos de inventario (5-dic): una pieza sale del inventario SIN venta ni ingreso.
-- La dueña la clasifica como regalo personal (retiro de la propietaria) o promocional (gasto de promoción).
-- Reutiliza inventory_movements (tipo 'adjustment') y el costo vigente de variant_costs; el historial de compra queda intacto.
-- =============================================================================
create table if not exists public.inventory_gifts (
  id              uuid primary key default gen_random_uuid(),
  variant_id      uuid not null references public.product_variants (id),
  quantity        integer not null check (quantity between 1 and 100),
  unit_cost_cents integer not null check (unit_cost_cents >= 0),
  classification  text check (classification in ('personal', 'promotional')),   -- null = por clasificar
  note            text check (note is null or char_length(note) <= 300),
  given_on        date not null default (now() at time zone 'America/New_York')::date,
  movement_id     bigint references public.inventory_movements (id),
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  classified_at   timestamptz
);
create index if not exists inventory_gifts_variant on public.inventory_gifts (variant_id);
alter table public.inventory_gifts enable row level security;
drop policy if exists "staff read inventory_gifts" on public.inventory_gifts;
create policy "staff read inventory_gifts" on public.inventory_gifts for select to authenticated using ((select public.is_staff()));
revoke all on public.inventory_gifts from anon;

create or replace function public._record_gift(p_variant uuid, p_qty integer, p_class text, p_note text, p_actor uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_on integer; v_res integer; v_after integer; v_cost integer; v_mov bigint; v_id uuid;
begin
  if p_qty is null or p_qty < 1 then raise exception 'INVALID_QUANTITY'; end if;
  if p_class is not null and p_class not in ('personal', 'promotional') then raise exception 'INVALID_CLASSIFICATION'; end if;
  select on_hand, reserved into v_on, v_res from public.inventory_levels where variant_id = p_variant for update;
  if not found then raise exception 'VARIANT_NOT_FOUND'; end if;
  v_after := v_on - p_qty;
  if v_after < v_res or v_after < 0 then raise exception 'NOT_ENOUGH_STOCK' using errcode = 'P0001'; end if;
  select total_unit_cost_cents into v_cost from public.variant_costs where variant_id = p_variant and is_current;
  update public.inventory_levels set on_hand = v_after, updated_at = now() where variant_id = p_variant;
  insert into public.inventory_movements (variant_id, type, quantity_delta, on_hand_after, reason, variant_cost_id, created_by)
  values (p_variant, 'adjustment', -p_qty, v_after,
          'Regalo' || case p_class when 'personal' then ' personal' when 'promotional' then ' promocional' else '' end
            || coalesce(' · ' || nullif(trim(p_note), ''), ''),
          (select id from public.variant_costs where variant_id = p_variant and is_current), p_actor)
  returning id into v_mov;
  insert into public.inventory_gifts (variant_id, quantity, unit_cost_cents, classification, note, movement_id, created_by, classified_at)
  values (p_variant, p_qty, coalesce(v_cost, 0), p_class, nullif(trim(p_note), ''), v_mov, p_actor, case when p_class is not null then now() end)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._record_gift(uuid, integer, text, text, uuid) from public, anon, authenticated;

create or replace function public.admin_record_gift(p_variant uuid, p_qty integer, p_classification text, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return public._record_gift(p_variant, p_qty, nullif(p_classification, ''), p_note, (select auth.uid()));
end $$;

create or replace function public.admin_classify_gift(p_id uuid, p_classification text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_classification not in ('personal', 'promotional') then raise exception 'INVALID_CLASSIFICATION'; end if;
  update public.inventory_gifts set classification = p_classification, classified_at = now() where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function public.admin_list_gifts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', g.id, 'given_on', g.given_on, 'quantity', g.quantity, 'unit_cost_cents', g.unit_cost_cents,
             'classification', g.classification, 'note', g.note, 'sku', v.sku, 'internal_code', v.internal_code,
             'name', (select t.name from public.product_translations t where t.product_id = v.product_id and t.locale = 'es'))
             order by g.given_on desc, g.created_at desc)
      from public.inventory_gifts g join public.product_variants v on v.id = g.variant_id), '[]'::jsonb) end;
$$;
revoke all on function public.admin_record_gift(uuid, integer, text, text), public.admin_classify_gift(uuid, text), public.admin_list_gifts() from public, anon;
grant execute on function public.admin_record_gift(uuid, integer, text, text), public.admin_classify_gift(uuid, text), public.admin_list_gifts() to authenticated;

-- Correcciones de la dueña (5-dic) ------------------------------------------------
-- Pulsera trébol verde esmeralda fino (P00049): se regala → fuera del catálogo y del inventario vendible; compra y costo intactos.
do $$
declare v uuid; p uuid;
begin
  select pv.id, pv.product_id into v, p from public.product_variants pv where pv.internal_code = 'P00049' and pv.sku = '7280';
  if v is not null then
    update public.products set status = 'archived', updated_at = now() where id = p;
    if (select on_hand from public.inventory_levels where variant_id = v) > 0
       and not exists (select 1 from public.inventory_gifts where variant_id = v) then
      perform public._record_gift(v, 1, null, 'Pulsera trébol verde esmeralda fino', null);
    end if;
  end if;
  -- Denario balín 4 mm (P00077): pulsera de oro laminado comprada terminada, NO artesanal; sigue disponible.
  update public.products set tags = array(select distinct x from unnest(array_remove(coalesce(tags, '{}'), 'artesanal') || array['oro-laminado']) x),
         updated_at = now()
   where id = (select product_id from public.product_variants where internal_code = 'P00077' and sku = '7279');
end $$;

-- Bolsa de regalo: costo confirmado por la dueña ($38 por 50 → $0.76 c/u). NO se registra otra compra;
-- la diferencia con la factura Amazon ($25.23) se capitaliza en la contabilidad (asiento manual de la migración 37).
insert into public.material_costs (material_id, unit_cost_usd, source, notes)
select m.id, 0.76, 'adjustment', 'Corrección: costo confirmado por la dueña, $38 por 50 bolsas (factura Amazon registra $25.23)'
  from public.materials m
 where m.name = 'Bolsa rosada de regalo'
   and not exists (select 1 from public.material_costs c where c.material_id = m.id and c.is_current and c.unit_cost_usd = 0.76);
