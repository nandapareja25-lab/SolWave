-- Recordatorios: máx. 2 por correo cada 48 h (cualquier dispositivo), prioriza el carrito más reciente,
-- a prueba de ejecuciones simultáneas. Variantes traducidas en los correos. Tarea de envío preparada APAGADA.
alter table public.automation_messages drop constraint automation_messages_cancel_reason_check;
alter table public.automation_messages add constraint automation_messages_cancel_reason_check
  check (cancel_reason in ('purchased', 'opted_out', 'cart_changed', 'returned', 'expired', 'superseded'));

-- Garantía dura: nunca dos avisos pendientes del mismo tipo para el mismo correo.
update public.automation_messages m set status = 'cancelled', cancel_reason = 'superseded', updated_at = now()
 where m.status = 'scheduled' and m.kind like 'cart_reminder_%'
   and exists (select 1 from public.automation_messages n where n.kind = m.kind and n.email = m.email
               and n.status in ('scheduled', 'sending') and n.created_at > m.created_at);
create unique index if not exists automation_messages_one_pending_per_email
  on public.automation_messages (kind, email) where status in ('scheduled', 'sending') and kind like 'cart_reminder_%';

create or replace function public.automations_schedule()
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare n integer := 0; k integer; v_review_since timestamptz;
begin
  -- Una sola ejecución a la vez (aunque la tarea se dispare dos veces).
  if not pg_try_advisory_xact_lock(hashtext('automations_schedule')) then return 0; end if;

  -- Carrito elegible más reciente por correo.
  create temp table if not exists _elig (cart_id uuid, email extensions.citext, locale text, last_activity_at timestamptz, is_test boolean) on commit drop;
  truncate _elig;
  insert into _elig
  select distinct on (c.email) c.id, c.email, c.locale, c.last_activity_at, c.is_test
    from public.carts c
   where c.status = 'abandoned' and c.recovery_consent and c.email is not null and c.item_count > 0
     and c.last_activity_at > now() - interval '48 hours'
     and not exists (select 1 from public.automation_optouts x where x.email = c.email)
     and not exists (select 1 from public.orders o where o.email = c.email
                     and o.payment_status in ('paid', 'partially_refunded') and o.placed_at >= c.created_at)
   order by c.email, c.last_activity_at desc;

  -- Un carrito más nuevo reemplaza los avisos aún no enviados de carritos anteriores del mismo correo.
  update public.automation_messages m set status = 'cancelled', cancel_reason = 'superseded', updated_at = now()
    from _elig e
   where m.email = e.email and m.status = 'scheduled' and m.kind like 'cart_reminder_%' and m.cart_id <> e.cart_id;

  insert into public.automation_messages (kind, cart_id, email, locale, scheduled_for, is_test)
  select a.key, e.cart_id, e.email, e.locale, e.last_activity_at + make_interval(mins => a.delay_minutes), e.is_test
    from _elig e cross join public.marketing_automations a
   where a.key in ('cart_reminder_1', 'cart_reminder_2') and a.enabled
     -- máx. 1 de cada tipo (= 2 en total) por correo cada 48 h
     and not exists (select 1 from public.automation_messages m where m.email = e.email and m.kind = a.key
                     and m.status in ('scheduled', 'sending', 'sent') and m.created_at > now() - interval '48 hours')
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  select enabled_at into v_review_since from public.marketing_automations where key = 'review_request';
  insert into public.automation_messages (kind, order_id, email, locale, scheduled_for)
  select 'review_request', o.id, o.email, coalesce(o.locale, 'es'), o.delivered_at + make_interval(mins => a.delay_minutes)
    from public.orders o cross join public.marketing_automations a
   where a.key = 'review_request' and a.enabled and o.status = 'delivered' and o.delivered_at is not null and o.email is not null
     and o.delivered_at > v_review_since and o.delivered_at > now() - interval '45 days'
     and not exists (select 1 from public.automation_optouts x where x.email = o.email)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  delete from public.automation_messages m using public.carts c
   where m.cart_id = c.id and m.status = 'scheduled' and c.status = 'active';
  update public.automation_messages m set status = 'cancelled', cancel_reason = 'purchased', updated_at = now()
    from public.carts c
   where m.cart_id = c.id and m.status = 'scheduled'
     and (c.status = 'converted' or exists (select 1 from public.orders o where o.email = m.email
          and o.payment_status in ('paid', 'partially_refunded') and o.placed_at >= c.created_at));
  update public.automation_messages m set status = 'cancelled', cancel_reason = 'cart_changed', updated_at = now()
    from public.carts c where m.cart_id = c.id and m.status = 'scheduled' and (c.status = 'emptied' or not c.recovery_consent);
  update public.automation_messages m set status = 'cancelled', cancel_reason = 'opted_out', updated_at = now()
   where m.status = 'scheduled' and exists (select 1 from public.automation_optouts x where x.email = m.email);
  update public.automation_messages m set status = 'cancelled', cancel_reason = 'returned', updated_at = now()
   where m.status = 'scheduled' and m.kind = 'review_request'
     and exists (select 1 from public.return_requests r where r.order_id = m.order_id);
  update public.automation_messages set status = 'cancelled', cancel_reason = 'expired', updated_at = now()
   where status = 'scheduled' and cart_id is null and order_id is null;
  update public.automation_messages set status = case when attempts >= 2 then 'failed' else 'scheduled' end,
         error = coalesce(error, 'timeout'), updated_at = now()
   where status = 'sending' and updated_at < now() - interval '30 minutes';
  return n;
end $function$;
revoke all on function public.automations_schedule() from public, anon, authenticated;
grant execute on function public.automations_schedule() to service_role;

create or replace function public.automations_claim(p_can_send boolean, p_limit integer default 20)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_addr jsonb; v_review text; v_out jsonb := '[]'::jsonb; m public.automation_messages; a public.marketing_automations;
  v_hold text; v_items jsonb; v_order jsonb;
begin
  select business_address, review_url into v_addr, v_review from public.store_settings limit 1;
  for m in select * from public.automation_messages where status = 'scheduled' and scheduled_for <= now()
           order by scheduled_for limit least(greatest(p_limit, 1), 50) for update skip locked loop
    select * into a from public.marketing_automations where key = m.kind;
    v_hold := case when not a.enabled then 'disabled'
                   when v_addr is null or coalesce(v_addr ->> 'line1', '') = '' then 'no_address'
                   when m.kind = 'review_request' and v_review is null then 'no_review_url'
                   when not p_can_send then 'email_off' end;
    if v_hold is not null then
      update public.automation_messages set status = 'held', hold_reason = v_hold, updated_at = now() where id = m.id;
      continue;
    end if;
    -- Última barrera: si ya salió uno igual a este correo en 48 h, no se envía otro.
    if m.kind like 'cart_reminder_%' and exists (select 1 from public.automation_messages z where z.email = m.email and z.kind = m.kind
         and z.id <> m.id and z.status in ('sending', 'sent') and z.created_at > now() - interval '48 hours') then
      update public.automation_messages set status = 'cancelled', cancel_reason = 'superseded', updated_at = now() where id = m.id;
      continue;
    end if;
    if m.cart_id is not null then
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', coalesce(tl.name, te.name),
               'variant', case when (select count(*) from public.product_variants z where z.product_id = v.product_id and z.is_active) > 1
                               then coalesce(vt.title, v.title) end,
               'quantity', ci.quantity, 'price_cents', v.price_cents,
               'image_path', (select coalesce(pm.variants ->> '800', pm.storage_path) from public.product_media pm
                               where pm.product_id = v.product_id and (pm.variant_id is null or pm.variant_id = v.id)
                               order by (pm.variant_id = v.id) desc nulls last, pm.position, pm.created_at limit 1))
             order by ci.added_at), '[]'::jsonb)
        into v_items
        from public.cart_items ci join public.product_variants v on v.id = ci.variant_id and v.is_active
        join public.products p on p.id = v.product_id and p.status = 'active'
        left join public.product_translations te on te.product_id = p.id and te.locale = 'es'
        left join public.product_translations tl on tl.product_id = p.id and tl.locale = m.locale
        left join public.product_variant_translations vt on vt.variant_id = v.id and vt.locale = m.locale
       where ci.cart_id = m.cart_id;
      if jsonb_array_length(v_items) = 0 then
        update public.automation_messages set status = 'cancelled', cancel_reason = 'cart_changed', updated_at = now() where id = m.id;
        continue;
      end if;
      v_order := null;
    else
      select jsonb_build_object('order_number', o.order_number, 'name', split_part(coalesce(o.customer_name, ''), ' ', 1)) into v_order
        from public.orders o where o.id = m.order_id;
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(tl.name, i.product_name),
               'variant', case when i.variant_title is null then null else coalesce(vt.title, i.variant_title) end, 'quantity', i.quantity,
               'image_path', (select coalesce(pm.variants ->> '800', pm.storage_path) from public.product_media pm
                               where pm.product_id = i.product_id order by pm.position, pm.created_at limit 1)) order by i.created_at), '[]'::jsonb)
        into v_items
        from public.order_items i left join public.product_translations tl on tl.product_id = i.product_id and tl.locale = m.locale
        left join public.product_variant_translations vt on vt.variant_id = i.variant_id and vt.locale = m.locale
       where i.order_id = m.order_id;
    end if;
    update public.automation_messages set status = 'sending', attempts = attempts + 1, updated_at = now() where id = m.id;
    v_out := v_out || jsonb_build_object('id', m.id, 'kind', m.kind, 'email', m.email, 'locale', m.locale, 'token', m.token,
      'items', v_items, 'order', v_order, 'review_url', v_review,
      'store', (select jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name,
                 'address', s.business_address) from public.store_settings s limit 1));
  end loop;
  return v_out;
end $function$;
revoke all on function public.automations_claim(boolean, integer) from public, anon, authenticated;
grant execute on function public.automations_claim(boolean, integer) to service_role;

-- Tarea de envío cada 10 min: PREPARADA y APAGADA (active=false). Se enciende solo con aprobación.
create extension if not exists pg_net with schema extensions;
select cron.schedule('automations-send', '*/10 * * * *',
  $$ select net.http_post(url := 'https://maxlojewelry.com/api/automations/run', headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 20000); $$);
select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'automations-send'), active := false);
