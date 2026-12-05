-- =============================================================================
-- Atención a clientas (Etapa 2): consulta de pedido, certificados verificables,
-- reclamos de garantía desde la web y baja de correos publicitarios.
-- Todo lo público pasa por funciones SECURITY DEFINER que devuelven SOLO lo
-- necesario (sin dirección, teléfono ni datos de pago) y con freno de abuso.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Freno de intentos fallidos (cuenta solo los fallos: la clienta real no se bloquea por consultar varias veces)
-- -----------------------------------------------------------------------------
create or replace function public.lookup_blocked(p_keys text[], p_limit integer, p_window_seconds integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rate_limit_counters r
     where r.key = any (p_keys)
       and r.window_start = to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)
       and r.hits >= p_limit);
$$;
revoke all on function public.lookup_blocked(text[], integer, integer) from public, anon, authenticated;

create or replace function public.lookup_fail(p_keys text[], p_window_seconds integer)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare k text;
begin
  foreach k in array p_keys loop perform public.rate_limit_hit(k, 10000, p_window_seconds); end loop;
end $$;
revoke all on function public.lookup_fail(text[], integer) from public, anon, authenticated;

-- Pedido que coincide con número + correo (o null). Lanza TOO_MANY tras 8 fallos por hora (por pedido o por correo).
create or replace function public.match_order(p_order_number bigint, p_email text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_keys text[] := array['olookup:n:' || coalesce(p_order_number, 0)::text, 'olookup:e:' || md5(lower(trim(coalesce(p_email, ''))))];
  v_id uuid;
begin
  if public.lookup_blocked(v_keys, 8, 3600) then raise exception 'TOO_MANY'; end if;
  select o.id into v_id from public.orders o
   where o.order_number = p_order_number
     and lower(o.email::text) = lower(trim(coalesce(p_email, '')))  -- citext sin search_path compara como texto: se baja a minúsculas
     and o.status <> 'pending'          -- un cobro sin terminar no es un pedido para la clienta
     and o.email not like 'anonimizado+%';
  if v_id is null then perform public.lookup_fail(v_keys, 3600); end if;
  return v_id;
end $$;
revoke all on function public.match_order(bigint, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Certificados: código público verificable y emisión desde el pedido
-- -----------------------------------------------------------------------------
create or replace function public.gen_certificate_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- sin 0/O ni 1/I: se dicta sin confusión
  b bytea := uuid_send(gen_random_uuid()); -- 16 bytes aleatorios (se evitan los bytes 6 y 8, que fijan la versión)
  idx constant integer[] := array[0, 1, 2, 3, 4, 5, 10, 11];
  s text := '';
begin
  for i in 1..8 loop s := s || substr(alphabet, (get_byte(b, idx[i]) % 32) + 1, 1); end loop;
  return 'MX-' || substr(s, 1, 4) || '-' || substr(s, 5, 4);
end $$;

alter table public.authenticity_certificates
  add column if not exists public_code text unique default public.gen_certificate_code();
update public.authenticity_certificates set public_code = public.gen_certificate_code() where public_code is null;
alter table public.authenticity_certificates alter column public_code set not null;

-- Emite las tarjetas de un pedido cobrado: una línea por joya (cantidad 2 = 2 joyas), máximo 3 joyas por tarjeta.
create or replace function public.issue_certificates(p_order_id uuid)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.orders;
  v_cards integer := 0;
  v_cert uuid;
  r record;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.payment_status not in ('paid', 'partially_refunded') or o.status in ('pending', 'cancelled', 'refunded') then
    raise exception 'NOT_PAID';
  end if;
  if exists (select 1 from public.authenticity_certificates where order_id = p_order_id) then raise exception 'ALREADY_ISSUED'; end if;

  for r in
    select row_number() over (order by oi.created_at, oi.id, u.n) - 1 as idx, oi.id as item_id,
           oi.product_name || coalesce(' · ' || nullif(oi.variant_title, ''), '') as piece,
           (oi.line_total_cents / greatest(oi.quantity, 1)) as unit_cents, oi.warranty_months
      from public.order_items oi
      cross join lateral generate_series(1, oi.quantity) as u(n)
     where oi.order_id = p_order_id
  loop
    if r.idx % 3 = 0 then
      v_cards := v_cards + 1;
      insert into public.authenticity_certificates (order_id, issued_on, customer_name, sequence, created_by)
      values (p_order_id, (now() at time zone 'America/New_York')::date, coalesce(nullif(trim(o.customer_name), ''), 'Clienta Maxlo'), v_cards, (select auth.uid()))
      returning id into v_cert;
    end if;
    insert into public.certificate_items (certificate_id, position, order_item_id, piece_name, price_cents, warranty_months)
    values (v_cert, (r.idx % 3) + 1, r.item_id, r.piece, r.unit_cents, coalesce(r.warranty_months, 0));
  end loop;

  if v_cards = 0 then raise exception 'NO_ITEMS'; end if;
  insert into public.order_events (order_id, type, message, actor_id)
  values (p_order_id, 'certificates_issued', v_cards || ' tarjeta(s) de autenticidad emitida(s)', (select auth.uid()));
  return v_cards;
end $$;
revoke all on function public.issue_certificates(uuid) from public, anon;
grant execute on function public.issue_certificates(uuid) to authenticated, service_role;

-- Verificación pública por código: solo iniciales de la clienta, nunca precio ni datos de contacto.
create or replace function public.public_verify_certificate(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.authenticity_certificates;
  v_status public.order_status;
  v_initials text;
begin
  if p_code is null or upper(trim(p_code)) !~ '^MX-[A-Z0-9]{4}-[A-Z0-9]{4}$' then return null; end if;
  select * into c from public.authenticity_certificates where public_code = upper(trim(p_code));
  if not found then return null; end if;
  select status into v_status from public.orders where id = c.order_id;
  select string_agg(left(w, 1) || '.', ' ') into v_initials
    from unnest(string_to_array(regexp_replace(trim(c.customer_name), '\s+', ' ', 'g'), ' ')) as w
   where c.customer_name <> 'Cliente anonimizado';
  return jsonb_build_object(
    'code', c.public_code,
    'issued_on', c.issued_on,
    'card', c.sequence,
    'holder', v_initials,
    'valid', v_status not in ('cancelled', 'refunded'),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'piece', ci.piece_name, 'warranty_months', ci.warranty_months,
                'warranty_ends_on', oi.warranty_ends_on) order by ci.position), '[]'::jsonb)
                from public.certificate_items ci left join public.order_items oi on oi.id = ci.order_item_id
               where ci.certificate_id = c.id));
end $$;
revoke all on function public.public_verify_certificate(text) from public;
grant execute on function public.public_verify_certificate(text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Consulta de pedido (número + correo): estado, piezas, envío, certificados y reclamos
-- -----------------------------------------------------------------------------
create or replace function public.public_order_lookup(p_order_number bigint, p_email text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := public.match_order(p_order_number, p_email);
  o public.orders;
begin
  if v_id is null then return null; end if;
  select * into o from public.orders where id = v_id;
  return jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'placed_at', o.placed_at,
    'paid_at', o.paid_at,
    'shipped_at', o.shipped_at,
    'delivered_at', o.delivered_at,
    'total_cents', o.total_cents,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', oi.id, 'name', oi.product_name, 'variant', oi.variant_title, 'quantity', oi.quantity,
                'warranty_months', oi.warranty_months, 'warranty_ends_on', oi.warranty_ends_on) order by oi.created_at), '[]'::jsonb)
                from public.order_items oi where oi.order_id = v_id),
    'shipments', (select coalesce(jsonb_agg(jsonb_build_object(
                'carrier', s.carrier, 'tracking_number', s.tracking_number, 'tracking_url', s.tracking_url,
                'shipped_at', s.shipped_at, 'delivered_at', s.delivered_at) order by s.created_at), '[]'::jsonb)
                from public.shipments s where s.order_id = v_id),
    'certificates', (select coalesce(jsonb_agg(jsonb_build_object('code', ac.public_code, 'card', ac.sequence) order by ac.sequence), '[]'::jsonb)
                from public.authenticity_certificates ac where ac.order_id = v_id),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object(
                'number', wc.claim_number, 'status', wc.status, 'created_at', wc.created_at, 'order_item_id', wc.order_item_id,
                'resolution', wc.resolution) order by wc.created_at desc), '[]'::jsonb)
                from public.warranty_claims wc where wc.order_id = v_id));
end $$;
revoke all on function public.public_order_lookup(bigint, text) from public;
grant execute on function public.public_order_lookup(bigint, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Reclamo de garantía desde la web (la decisión siempre la toma la tienda)
-- -----------------------------------------------------------------------------
alter table public.warranty_claims add column if not exists upload_token uuid default gen_random_uuid();
alter table public.warranty_claims add column if not exists source text not null default 'admin' check (source in ('admin', 'web'));
alter table public.warranty_claims
  drop constraint if exists warranty_claims_reason_check,
  add constraint warranty_claims_reason_check check (reason_category in ('color', 'ensamble', 'laminado', 'porosidad', 'broche', 'otro'));
create index if not exists warranty_claims_status on public.warranty_claims (status, created_at desc);
create index if not exists warranty_claim_photos_claim on public.warranty_claim_photos (claim_id);
create index if not exists warranty_claim_events_claim on public.warranty_claim_events (claim_id);

create or replace function public.public_submit_warranty_claim(
  p_order_number bigint, p_email text, p_order_item_id uuid, p_reason text, p_description text, p_piece_is_complete boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order uuid := public.match_order(p_order_number, p_email);
  oi public.order_items;
  v_claim public.warranty_claims;
begin
  if v_order is null then raise exception 'NOT_FOUND'; end if;
  select * into oi from public.order_items where id = p_order_item_id and order_id = v_order;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_reason is null or p_reason not in ('color', 'ensamble', 'laminado', 'porosidad', 'broche', 'otro') then raise exception 'INVALID_REASON'; end if;
  if p_description is null or char_length(trim(p_description)) not between 10 and 1000 then raise exception 'INVALID_DESCRIPTION'; end if;
  if p_piece_is_complete is null then raise exception 'INVALID_COMPLETE'; end if;
  if (select status from public.orders where id = v_order) in ('cancelled', 'refunded') then raise exception 'ORDER_CLOSED'; end if;
  if exists (select 1 from public.warranty_claims where order_item_id = p_order_item_id and status in ('submitted', 'in_review', 'approved')) then
    raise exception 'ALREADY_OPEN';
  end if;
  if not public.rate_limit_hit('wclaim:o:' || v_order::text, 3, 86400) then raise exception 'TOO_MANY'; end if;

  insert into public.warranty_claims (order_id, order_item_id, customer_id, reason_category, description, piece_is_complete,
                                      within_warranty, source)
  values (v_order, oi.id, (select customer_id from public.orders where id = v_order), p_reason, trim(p_description), p_piece_is_complete,
          case when oi.warranty_ends_on is null then null else current_date <= oi.warranty_ends_on end, 'web')
  returning * into v_claim;
  insert into public.warranty_claim_events (claim_id, type, message)
  values (v_claim.id, 'submitted', 'Reclamo enviado por la clienta desde la web');
  return jsonb_build_object('claim_id', v_claim.id, 'number', v_claim.claim_number, 'upload_token', v_claim.upload_token);
end $$;
revoke all on function public.public_submit_warranty_claim(bigint, text, uuid, text, text, boolean) from public;
grant execute on function public.public_submit_warranty_claim(bigint, text, uuid, text, text, boolean) to anon, authenticated, service_role;

-- Fotos: la clienta sube hasta 4 en la hora siguiente al envío, a <claim_id>/<upload_token>/<archivo>.
create or replace function public.claim_upload_allowed(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.warranty_claims c
     where c.id::text = split_part(p_name, '/', 1)
       and c.upload_token::text = split_part(p_name, '/', 2)
       and c.source = 'web' and c.created_at > now() - interval '1 hour')
   and split_part(p_name, '/', 3) ~ '^[0-9]\.(jpg|png|webp|heic)$'
   and (select count(*) from storage.objects o
         where o.bucket_id = 'warranty-claims' and split_part(o.name, '/', 1) = split_part(p_name, '/', 1)) < 4;
$$;
revoke all on function public.claim_upload_allowed(text) from public;
grant execute on function public.claim_upload_allowed(text) to anon, authenticated;

drop policy if exists "customer uploads claim photos" on storage.objects;
create policy "customer uploads claim photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'warranty-claims' and (select public.claim_upload_allowed(name)));

-- Registra las fotos ya subidas (solo las que existen de verdad en el bucket).
create or replace function public.public_attach_claim_photos(p_claim_id uuid, p_upload_token uuid)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare v_n integer;
begin
  if not exists (select 1 from public.warranty_claims where id = p_claim_id and upload_token = p_upload_token and source = 'web'
                  and created_at > now() - interval '2 hours') then
    raise exception 'NOT_FOUND';
  end if;
  insert into public.warranty_claim_photos (claim_id, storage_path, position)
  select p_claim_id, o.name, row_number() over (order by o.name)
    from storage.objects o
   where o.bucket_id = 'warranty-claims' and split_part(o.name, '/', 1) = p_claim_id::text
     and not exists (select 1 from public.warranty_claim_photos p where p.storage_path = o.name);
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into public.warranty_claim_events (claim_id, type, message) values (p_claim_id, 'photos', v_n || ' foto(s) recibida(s)');
  end if;
  return v_n;
end $$;
revoke all on function public.public_attach_claim_photos(uuid, uuid) from public;
grant execute on function public.public_attach_claim_photos(uuid, uuid) to anon, authenticated, service_role;

-- Decisión de la tienda (staff): cambia estado con historial. La política de resolución la define la dueña.
create or replace function public.admin_update_claim(
  p_claim_id uuid, p_status public.warranty_claim_status, p_resolution public.warranty_resolution, p_decision_notes text, p_internal_notes text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.warranty_claims;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.warranty_claims where id = p_claim_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if c.status = 'resolved' and p_status <> 'resolved' then raise exception 'INVALID_TRANSITION'; end if;
  if p_status in ('approved', 'resolved') and not c.piece_is_complete then raise exception 'PIECE_INCOMPLETE'; end if;
  if p_status = 'resolved' and p_resolution is null then raise exception 'RESOLUTION_REQUIRED'; end if;
  if p_status in ('rejected') and coalesce(trim(p_decision_notes), '') = '' then raise exception 'REASON_REQUIRED'; end if;

  update public.warranty_claims set
    status = p_status,
    resolution = coalesce(p_resolution, resolution),
    decision_notes = nullif(trim(coalesce(p_decision_notes, '')), ''),
    internal_notes = nullif(trim(coalesce(p_internal_notes, '')), ''),
    decided_at = case when p_status in ('approved', 'rejected') and c.status not in ('approved', 'rejected') then now() else decided_at end,
    decided_by = case when p_status in ('approved', 'rejected') and c.status not in ('approved', 'rejected') then (select auth.uid()) else decided_by end,
    resolved_at = case when p_status = 'resolved' and c.status <> 'resolved' then now() else resolved_at end
  where id = p_claim_id;
  if p_status <> c.status then
    insert into public.warranty_claim_events (claim_id, type, message, actor_id)
    values (p_claim_id, 'status', c.status || ' → ' || p_status, (select auth.uid()));
  end if;
end $$;
revoke all on function public.admin_update_claim(uuid, public.warranty_claim_status, public.warranty_resolution, text, text) from public, anon;
grant execute on function public.admin_update_claim(uuid, public.warranty_claim_status, public.warranty_resolution, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Baja de correos publicitarios (enlace con token; no requiere cuenta)
-- -----------------------------------------------------------------------------
create or replace function public.public_marketing_status(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', s.status,
    'email', left(split_part(s.email::text, '@', 1), 2) || '•••@' || split_part(s.email::text, '@', 2))
    from public.marketing_subscriptions s where s.unsubscribe_token = p_token and s.channel = 'email';
$$;
revoke all on function public.public_marketing_status(uuid) from public;
grant execute on function public.public_marketing_status(uuid) to anon, authenticated, service_role;

create or replace function public.public_unsubscribe(p_token uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare s public.marketing_subscriptions;
begin
  select * into s from public.marketing_subscriptions where unsubscribe_token = p_token for update;
  if not found then return false; end if;
  if s.status = 'subscribed' then
    update public.marketing_subscriptions set status = 'unsubscribed', unsubscribed_at = now(), updated_at = now() where id = s.id;
    insert into public.marketing_consent_events (subscription_id, action, source) values (s.id, 'opt_out', 'unsubscribe_link');
  end if;
  return true;
end $$;
revoke all on function public.public_unsubscribe(uuid) from public;
grant execute on function public.public_unsubscribe(uuid) to anon, authenticated, service_role;
