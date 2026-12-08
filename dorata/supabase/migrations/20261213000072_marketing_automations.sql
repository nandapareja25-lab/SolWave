-- Automatizaciones de correo: recordatorio de carrito (2 como máximo: 1 h y 24 h) y solicitud de reseña tras la entrega.
-- TODO NACE APAGADO. Mientras una automatización está apagada, lo que "tocaría" enviarse queda como 'held' (no enviado)
-- y nunca se envía después: al encenderla no sale ningún correo viejo de golpe.
-- Para encender hace falta: dirección postal comercial (store_settings.business_address) y, para reseñas, el enlace de reseñas.
-- Sin descuentos en los recordatorios. Consentimiento voluntario (casilla desmarcada) para el carrito.

-- 1) Configuración por automatización (la dueña la cambia desde el panel)
create table public.marketing_automations (
  key           text primary key check (key in ('cart_reminder_1', 'cart_reminder_2', 'review_request')),
  enabled       boolean not null default false,
  delay_minutes integer not null check (delay_minutes between 30 and 43200),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  enabled_at    timestamptz  -- última vez que se encendió: las reseñas solo cuentan entregas desde aquí
);
insert into public.marketing_automations (key, enabled, delay_minutes) values
  ('cart_reminder_1', false, 60), ('cart_reminder_2', false, 1440), ('review_request', false, 10080);
alter table public.marketing_automations enable row level security;

-- Enlace donde la clienta deja su reseña (p. ej. perfil de Google). Público por diseño: va en el correo.
alter table public.store_settings add column if not exists review_url text
  check (review_url is null or (review_url ~ '^https://\S+$' and length(review_url) between 12 and 300));

-- Idioma del carrito (para escribir el recordatorio en el idioma de la clienta)
alter table public.carts add column if not exists locale text not null default 'es' check (locale in ('es', 'en'));

-- 2) Bajas de los correos automáticos (independiente del boletín)
create table public.automation_optouts (
  email      citext primary key,
  source     text not null default 'link' check (source in ('link', 'one_click', 'admin')),
  created_at timestamptz not null default now()
);
alter table public.automation_optouts enable row level security;

-- 3) Cola y registro de cada correo
create table public.automation_messages (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null references public.marketing_automations (key),
  cart_id       uuid references public.carts (id) on delete set null,
  order_id      uuid references public.orders (id) on delete set null,
  email         citext not null,
  locale        text not null default 'es' check (locale in ('es', 'en')),
  status        text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'held', 'cancelled', 'failed')),
  scheduled_for timestamptz not null,
  sent_at       timestamptz,
  clicked_at    timestamptz,
  cancel_reason text check (cancel_reason in ('purchased', 'opted_out', 'cart_changed', 'returned', 'expired')),
  hold_reason   text check (hold_reason in ('disabled', 'no_address', 'no_review_url', 'email_off')),
  error         text,
  attempts      integer not null default 0,
  token         uuid not null unique default gen_random_uuid(),
  is_test       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (kind, cart_id),
  unique (kind, order_id),
  check (cart_id is not null or order_id is not null or status <> 'scheduled')
);
create index automation_messages_due on public.automation_messages (scheduled_for) where status = 'scheduled';
create index automation_messages_email on public.automation_messages (email);
create index automation_messages_kind_created on public.automation_messages (kind, created_at);
alter table public.automation_messages enable row level security;
-- Sin políticas: solo se accede por las funciones de abajo (panel = is_admin; envío = clave de servidor).

-- 4) La clienta deja su correo y marca (o no) la casilla del recordatorio
drop function if exists public.cart_set_contact(uuid, text, boolean);
create or replace function public.cart_set_contact(p_cart uuid, p_email text, p_consent boolean, p_locale text default 'es')
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_email));
begin
  if v_email is null or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'INVALID_EMAIL'; end if;
  if not exists (select 1 from public.carts where id = p_cart and status <> 'converted') then raise exception 'CART_NOT_FOUND'; end if;
  update public.carts set email = v_email, recovery_consent = coalesce(p_consent, false),
    recovery_consent_at = case when p_consent then now() end,
    locale = case when p_locale = 'en' then 'en' else 'es' end,
    recovery_status = case when coalesce(p_consent, false) then recovery_status else 'not_eligible' end
   where id = p_cart;
  if coalesce(p_consent, false) then
    -- Nueva casilla marcada = nuevo permiso explícito: deja de estar dada de baja.
    delete from public.automation_optouts where email = v_email::extensions.citext;
  else
    update public.automation_messages set status = 'cancelled', cancel_reason = 'opted_out', updated_at = now()
     where cart_id = p_cart and status = 'scheduled';
  end if;
end $$;
revoke all on function public.cart_set_contact(uuid, text, boolean, text) from public;
grant execute on function public.cart_set_contact(uuid, text, boolean, text) to anon, authenticated;

-- 5) Programador (pg_cron cada 5 min): crea, cancela y retiene. No envía nada por sí mismo.
create or replace function public.automations_schedule()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := 0; k integer; v_review_since timestamptz;
begin
  -- Recordatorios de carrito: solo carritos abandonados con casilla marcada, recientes y sin baja.
  insert into public.automation_messages (kind, cart_id, email, locale, scheduled_for, is_test)
  select a.key, c.id, c.email, c.locale, c.last_activity_at + make_interval(mins => a.delay_minutes), c.is_test
    from public.carts c
    cross join public.marketing_automations a
   where a.key in ('cart_reminder_1', 'cart_reminder_2') and a.enabled  -- apagada = no se programa nada
     and c.status = 'abandoned' and c.recovery_consent and c.email is not null and c.item_count > 0
     and c.last_activity_at > now() - interval '48 hours'
     and not exists (select 1 from public.automation_optouts x where x.email = c.email)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Solicitud de reseña: solo con la automatización encendida y pedidos entregados DESPUÉS de encenderla (nunca viejos).
  select enabled_at into v_review_since from public.marketing_automations where key = 'review_request';
  insert into public.automation_messages (kind, order_id, email, locale, scheduled_for)
  select 'review_request', o.id, o.email, coalesce(o.locale, 'es'), o.delivered_at + make_interval(mins => a.delay_minutes)
    from public.orders o cross join public.marketing_automations a
   where a.key = 'review_request' and a.enabled and o.status = 'delivered' and o.delivered_at is not null and o.email is not null
     and o.delivered_at > v_review_since and o.delivered_at > now() - interval '45 days'
     and not exists (select 1 from public.automation_optouts x where x.email = o.email)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- La clienta volvió a tocar el carrito: se borran los pendientes y se reprograman si lo vuelve a dejar.
  delete from public.automation_messages m using public.carts c
   where m.cart_id = c.id and m.status = 'scheduled' and c.status = 'active';
  -- Compró (este carrito u otro pedido pagado con el mismo correo después del carrito): se cancela.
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
  -- El carrito se borró por la limpieza automática: ya no hay qué recordar.
  update public.automation_messages set status = 'cancelled', cancel_reason = 'expired', updated_at = now()
   where status = 'scheduled' and cart_id is null and order_id is null;
  -- Lo que se quedó a medio enviar más de 30 min vuelve a la cola (un reintento; después queda como fallido).
  update public.automation_messages set status = case when attempts >= 2 then 'failed' else 'scheduled' end,
         error = coalesce(error, 'timeout'), updated_at = now()
   where status = 'sending' and updated_at < now() - interval '30 minutes';
  return n;
end $$;
revoke all on function public.automations_schedule() from public, anon, authenticated;
grant execute on function public.automations_schedule() to service_role;

-- 6) El servidor toma los correos que tocan. Si la automatización está apagada (o falta un requisito), quedan
--    'held' para siempre. Devuelve lo necesario para armar cada correo con fotos reales y precios actuales.
create or replace function public.automations_claim(p_can_send boolean, p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    if m.cart_id is not null then
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', coalesce(tl.name, te.name), 'variant', case when (select count(*) from public.product_variants z where z.product_id = v.product_id and z.is_active) > 1 then v.title end,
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
       where ci.cart_id = m.cart_id;
      if jsonb_array_length(v_items) = 0 then
        update public.automation_messages set status = 'cancelled', cancel_reason = 'cart_changed', updated_at = now() where id = m.id;
        continue;
      end if;
      v_order := null;
    else
      select jsonb_build_object('order_number', o.order_number, 'name', split_part(coalesce(o.customer_name, ''), ' ', 1)) into v_order
        from public.orders o where o.id = m.order_id;
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(tl.name, i.product_name), 'variant', i.variant_title, 'quantity', i.quantity,
               'image_path', (select coalesce(pm.variants ->> '800', pm.storage_path) from public.product_media pm
                               where pm.product_id = i.product_id order by pm.position, pm.created_at limit 1)) order by i.created_at), '[]'::jsonb)
        into v_items
        from public.order_items i left join public.product_translations tl on tl.product_id = i.product_id and tl.locale = m.locale
       where i.order_id = m.order_id;
    end if;
    update public.automation_messages set status = 'sending', attempts = attempts + 1, updated_at = now() where id = m.id;
    v_out := v_out || jsonb_build_object('id', m.id, 'kind', m.kind, 'email', m.email, 'locale', m.locale, 'token', m.token,
      'items', v_items, 'order', v_order, 'review_url', v_review,
      'store', (select jsonb_build_object('contact_email', s.contact_email, 'whatsapp', s.whatsapp_e164, 'legal_name', s.legal_name,
                 'address', s.business_address) from public.store_settings s limit 1));
  end loop;
  return v_out;
end $$;
revoke all on function public.automations_claim(boolean, integer) from public, anon, authenticated;
grant execute on function public.automations_claim(boolean, integer) to service_role;

create or replace function public.automations_mark(p_id uuid, p_ok boolean, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.automation_messages set
    status = case when p_ok then 'sent' when attempts >= 2 then 'failed' else 'scheduled' end,
    sent_at = case when p_ok then now() end,
    scheduled_for = case when p_ok then scheduled_for else now() + interval '15 minutes' end,
    error = case when p_ok then null else left(p_error, 200) end, updated_at = now()
   where id = p_id and status = 'sending';
  update public.carts c set recovery_status = 'sent', recovery_sent_at = now()
    from public.automation_messages m where p_ok and m.id = p_id and m.cart_id = c.id and c.recovery_status <> 'recovered';
$$;
revoke all on function public.automations_mark(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.automations_mark(uuid, boolean, text) to service_role;

-- 7) Enlaces públicos del correo (solo con el token aleatorio de ESE correo)
-- Volver al carrito: piezas aún a la venta (los precios los vuelve a calcular el carrito). 7 días de validez.
create or replace function public.public_automation_cart(p_token uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.automation_messages;
begin
  select * into m from public.automation_messages where token = p_token and cart_id is not null and status = 'sent';
  if not found or m.sent_at < now() - interval '7 days' then return null; end if;
  update public.automation_messages set clicked_at = coalesce(clicked_at, now()), updated_at = now() where id = m.id;
  return jsonb_build_object('locale', m.locale, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('variant_id', v.id, 'quantity', ci.quantity, 'product_slug', te.slug,
             'category_slug', ct.slug) order by ci.added_at)
      from public.cart_items ci join public.product_variants v on v.id = ci.variant_id and v.is_active
      join public.products p on p.id = v.product_id and p.status = 'active'
      join public.category_translations ct on ct.category_id = p.primary_category_id and ct.locale = 'es'
      join public.product_translations te on te.product_id = p.id and te.locale = 'es'
     where ci.cart_id = m.cart_id), '[]'::jsonb));
end $$;
revoke all on function public.public_automation_cart(uuid) from public;
grant execute on function public.public_automation_cart(uuid) to anon, authenticated;

create or replace function public.public_automation_review_click(p_token uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
  select s.review_url into v_url from public.store_settings s limit 1;
  update public.automation_messages set clicked_at = coalesce(clicked_at, now()), updated_at = now()
   where token = p_token and kind = 'review_request' and status = 'sent';
  if not found then return null; end if;
  return v_url;
end $$;
revoke all on function public.public_automation_review_click(uuid) from public;
grant execute on function public.public_automation_review_click(uuid) to anon, authenticated;

-- Estado y baja (la página de baja muestra el correo enmascarado y pide confirmar con un botón)
create or replace function public.public_automation_status(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', case when exists (select 1 from public.automation_optouts x where x.email = m.email) then 'unsubscribed' else 'subscribed' end,
    'email', left(split_part(m.email::text, '@', 1), 2) || '•••@' || split_part(m.email::text, '@', 2))
    from public.automation_messages m where m.token = p_token;
$$;
revoke all on function public.public_automation_status(uuid) from public;
grant execute on function public.public_automation_status(uuid) to anon, authenticated;

create or replace function public.public_automation_optout(p_token uuid, p_one_click boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_email extensions.citext;
begin
  select email into v_email from public.automation_messages where token = p_token;
  if v_email is null then return false; end if;
  insert into public.automation_optouts (email, source) values (v_email, case when p_one_click then 'one_click' else 'link' end)
  on conflict (email) do nothing;
  update public.automation_messages set status = 'cancelled', cancel_reason = 'opted_out', updated_at = now()
   where email = v_email and status = 'scheduled';
  update public.carts set recovery_consent = false, recovery_status = 'opted_out' where email = v_email and status <> 'converted';
  return true;
end $$;
revoke all on function public.public_automation_optout(uuid, boolean) from public;
grant execute on function public.public_automation_optout(uuid, boolean) to anon, authenticated;

-- 8) Panel: ajustes + resultados
create or replace function public.admin_automations(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 365));
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'settings', (select jsonb_object_agg(key, jsonb_build_object('enabled', enabled, 'delay_minutes', delay_minutes, 'updated_at', updated_at))
                   from public.marketing_automations),
    'has_address', (select business_address is not null and coalesce(business_address ->> 'line1', '') <> '' from public.store_settings limit 1),
    'address', (select business_address from public.store_settings limit 1),
    'review_url', (select review_url from public.store_settings limit 1),
    'consents', (select count(*) from public.carts where recovery_consent and recovery_consent_at >= v_from and not is_test),
    'optouts', (select count(*) from public.automation_optouts where created_at >= v_from),
    'stats', (select coalesce(jsonb_object_agg(k.key, jsonb_build_object(
        'scheduled', (select count(*) from public.automation_messages m where m.kind = k.key and m.status = 'scheduled' and not m.is_test),
        'sent', (select count(*) from public.automation_messages m where m.kind = k.key and m.status = 'sent' and m.sent_at >= v_from and not m.is_test),
        'held', (select count(*) from public.automation_messages m where m.kind = k.key and m.status = 'held' and m.created_at >= v_from and not m.is_test),
        'cancelled_purchase', (select count(*) from public.automation_messages m where m.kind = k.key and m.cancel_reason = 'purchased' and m.created_at >= v_from and not m.is_test),
        'cancelled_other', (select count(*) from public.automation_messages m where m.kind = k.key and m.status = 'cancelled' and m.cancel_reason <> 'purchased' and m.created_at >= v_from and not m.is_test),
        'failed', (select count(*) from public.automation_messages m where m.kind = k.key and m.status = 'failed' and m.created_at >= v_from and not m.is_test),
        'clicked', (select count(*) from public.automation_messages m where m.kind = k.key and m.clicked_at >= v_from and not m.is_test),
        'recovered', (select count(distinct o.id) from public.automation_messages m join public.orders o on o.email = m.email
                       and o.payment_status in ('paid', 'partially_refunded') and o.placed_at between m.sent_at and m.sent_at + interval '7 days'
                      where m.kind = k.key and m.status = 'sent' and m.sent_at >= v_from and not m.is_test and k.key <> 'review_request'),
        'recovered_cents', (select coalesce(sum(distinct_o.total_cents - distinct_o.tax_cents), 0) from (
                       select distinct o.id, o.total_cents, o.tax_cents from public.automation_messages m join public.orders o on o.email = m.email
                          and o.payment_status in ('paid', 'partially_refunded') and o.placed_at between m.sent_at and m.sent_at + interval '7 days'
                        where m.kind = k.key and m.status = 'sent' and m.sent_at >= v_from and not m.is_test and k.key <> 'review_request') distinct_o)
      )), '{}'::jsonb) from public.marketing_automations k));
end $$;
revoke all on function public.admin_automations(integer) from public, anon;
grant execute on function public.admin_automations(integer) to authenticated;

create or replace function public.admin_set_automation(p_key text, p_enabled boolean, p_delay_minutes integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_other integer;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_key not in ('cart_reminder_1', 'cart_reminder_2', 'review_request') then raise exception 'INVALID_KEY'; end if;
  if p_key = 'cart_reminder_1' and p_delay_minutes not between 30 and 720 then raise exception 'DELAY_RANGE'; end if;
  if p_key = 'cart_reminder_2' and p_delay_minutes not between 120 and 4320 then raise exception 'DELAY_RANGE'; end if;
  if p_key = 'review_request' and p_delay_minutes not between 1440 and 43200 then raise exception 'DELAY_RANGE'; end if;
  if p_key like 'cart_reminder_%' then
    select delay_minutes into v_other from public.marketing_automations
     where key = case p_key when 'cart_reminder_1' then 'cart_reminder_2' else 'cart_reminder_1' end;
    if (p_key = 'cart_reminder_1' and p_delay_minutes >= v_other) or (p_key = 'cart_reminder_2' and p_delay_minutes <= v_other) then
      raise exception 'DELAY_ORDER';
    end if;
  end if;
  if p_enabled then
    if not exists (select 1 from public.store_settings where business_address is not null and coalesce(business_address ->> 'line1', '') <> '') then
      raise exception 'NEEDS_ADDRESS';
    end if;
    if p_key = 'review_request' and not exists (select 1 from public.store_settings where review_url is not null) then
      raise exception 'NEEDS_REVIEW_URL';
    end if;
  end if;
  update public.marketing_automations set enabled = p_enabled, delay_minutes = p_delay_minutes, updated_at = now(), updated_by = auth.uid(),
         enabled_at = case when p_enabled and not enabled then now() else enabled_at end
   where key = p_key;
  -- Al apagar, lo pendiente queda retenido (no sale después).
  if not p_enabled then
    update public.automation_messages set status = 'held', hold_reason = 'disabled', updated_at = now()
     where kind = p_key and status = 'scheduled';
  end if;
  -- Lo ya programado sigue la nueva espera.
  update public.automation_messages m set scheduled_for = coalesce(
           (select c.last_activity_at from public.carts c where c.id = m.cart_id),
           (select o.delivered_at from public.orders o where o.id = m.order_id), m.scheduled_for)
         + make_interval(mins => p_delay_minutes), updated_at = now()
   where m.kind = p_key and m.status = 'scheduled';
end $$;
revoke all on function public.admin_set_automation(text, boolean, integer) from public, anon;
grant execute on function public.admin_set_automation(text, boolean, integer) to authenticated;

-- Dirección postal COMERCIAL (aparece al pie de los correos; nunca la residencial) y enlace de reseñas.
create or replace function public.admin_set_marketing_contact(p_address jsonb, p_review_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_addr jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_address is not null and coalesce(trim(p_address ->> 'line1'), '') <> '' then
    v_addr := jsonb_build_object('line1', left(trim(p_address ->> 'line1'), 120), 'line2', nullif(left(trim(coalesce(p_address ->> 'line2', '')), 120), ''),
      'city', left(trim(coalesce(p_address ->> 'city', '')), 80), 'state', upper(left(trim(coalesce(p_address ->> 'state', '')), 2)),
      'postal_code', left(trim(coalesce(p_address ->> 'postal_code', '')), 10));
    if v_addr ->> 'city' = '' or v_addr ->> 'state' !~ '^[A-Z]{2}$' or v_addr ->> 'postal_code' !~ '^\d{5}(-\d{4})?$' then raise exception 'INVALID_ADDRESS'; end if;
  end if;
  if p_review_url is not null and (p_review_url !~ '^https://\S+$' or length(p_review_url) not between 12 and 300) then raise exception 'INVALID_URL'; end if;
  update public.store_settings set business_address = v_addr, review_url = nullif(trim(p_review_url), ''), updated_at = now(), updated_by = auth.uid();
  -- Sin dirección no puede seguir encendido nada; sin enlace, tampoco las reseñas.
  if v_addr is null then
    update public.marketing_automations set enabled = false, updated_at = now() where enabled;
    update public.automation_messages set status = 'held', hold_reason = 'no_address', updated_at = now() where status = 'scheduled';
  end if;
  if p_review_url is null then
    update public.marketing_automations set enabled = false, updated_at = now() where key = 'review_request' and enabled;
    update public.automation_messages set status = 'held', hold_reason = 'no_review_url', updated_at = now() where kind = 'review_request' and status = 'scheduled';
  end if;
end $$;
revoke all on function public.admin_set_marketing_contact(jsonb, text) from public, anon;
grant execute on function public.admin_set_marketing_contact(jsonb, text) to authenticated;

-- 9) Margen real del período: ventas cobradas − todo lo que cuestan − publicidad REGISTRADA como gasto.
--    El presupuesto de una campaña NO cuenta: solo lo que la dueña registra como gasto consumido.
create or replace function public.admin_margin_after_ads(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  with f as (
    select public._order_financials(o.id) x from public.orders o
     where o.payment_status in ('paid', 'partially_refunded') and o.status <> 'cancelled'
       and (o.paid_at at time zone 'America/New_York')::date between p_from and p_to)
  select jsonb_build_object(
    'orders', count(*),
    'gross_cents', coalesce(sum((x ->> 'subtotal_cents')::bigint + (x ->> 'addons_cents')::bigint), 0),
    'discount_cents', coalesce(sum((x ->> 'discount_cents')::bigint), 0),
    'shipping_charged_cents', coalesce(sum((x ->> 'shipping_cents')::bigint), 0),
    'refunded_cents', coalesce(sum((x ->> 'refunded_cents')::bigint - (x ->> 'refunded_tax_cents')::bigint), 0),
    'net_revenue_cents', coalesce(sum((x ->> 'net_revenue_cents')::bigint), 0),
    'cogs_cents', coalesce(sum((x ->> 'cogs_cents')::bigint), 0),
    'packaging_cents', coalesce(sum((x ->> 'packaging_cents')::bigint), 0),
    'label_cents', coalesce(sum((x ->> 'label_cents')::bigint), 0),
    'fee_cents', coalesce(sum((x ->> 'payment_fee_cents')::bigint), 0),
    'tax_absorbed_cents', coalesce(sum((x ->> 'tax_absorbed_cents')::bigint), 0),
    'warranty_cents', coalesce(sum((x ->> 'warranty_reserve_cents')::bigint), 0),
    'profit_after_reserve_cents', coalesce(sum((x ->> 'profit_after_reserve_cents')::bigint), 0))
    into r from f;
  return r || jsonb_build_object(
    'ads_cents', (select coalesce(sum(e.amount_usd_cents), 0) from public.expenses e
                   where e.campaign_id is not null and e.voided_at is null and e.incurred_on between p_from and p_to),
    'campaigns_active', (select count(*) from public.ad_campaigns c
                      where coalesce(c.starts_on, p_from) <= p_to and coalesce(c.ends_on, p_to) >= p_from));
end $$;
revoke all on function public.admin_margin_after_ads(date, date) from public, anon;
grant execute on function public.admin_margin_after_ads(date, date) to authenticated;

-- 10) Programador cada 5 minutos (el envío lo hace el servidor de la tienda; ver /api/automations/run)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('automations-schedule', '*/5 * * * *', $cron$ select public.automations_schedule(); $cron$);
  end if;
end $$;

-- 11) La tienda solo muestra la casilla "recordarme mi carrito" si el recordatorio está encendido y puede enviarse
--     (no se promete un correo que no va a salir).
create or replace function public.public_cart_recovery_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.marketing_automations where key = 'cart_reminder_1' and enabled)
     and exists (select 1 from public.store_settings where business_address is not null and coalesce(business_address ->> 'line1', '') <> '');
$$;
revoke all on function public.public_cart_recovery_enabled() from public;
grant execute on function public.public_cart_recovery_enabled() to anon, authenticated;
