-- Formulario de contacto (la dueña no publica WhatsApp personal). Los mensajes llegan a la bandeja del panel.
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  message_number bigint generated always as identity,
  name text not null check (char_length(name) between 2 and 80),
  email text not null check (char_length(email) between 5 and 254),
  topic text not null check (topic in ('pedido', 'garantia', 'cambio', 'producto', 'privacidad', 'otro')),
  order_number bigint,
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'new' check (status in ('new', 'answered', 'archived')),
  handled_at timestamptz,
  handled_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists contact_messages_status on public.contact_messages (status, created_at desc);
create index if not exists contact_messages_email on public.contact_messages (lower(email));
alter table public.contact_messages enable row level security;

drop policy if exists "staff read contact_messages" on public.contact_messages;
create policy "staff read contact_messages" on public.contact_messages for select to authenticated using ((select public.is_staff()));

-- Envío público: valida, limita por correo (5/día) y global (200/h) y guarda. Sin lectura pública.
create or replace function public.public_submit_contact(
  p_name text, p_email text, p_topic text, p_order_number bigint, p_message text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v public.contact_messages;
begin
  if p_name is null or char_length(trim(p_name)) not between 2 and 80 then raise exception 'INVALID_NAME'; end if;
  if p_email is null or char_length(trim(p_email)) > 254 or trim(p_email) !~* '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then raise exception 'INVALID_EMAIL'; end if;
  if p_topic is null or p_topic not in ('pedido', 'garantia', 'cambio', 'producto', 'privacidad', 'otro') then raise exception 'INVALID_TOPIC'; end if;
  if p_order_number is not null and p_order_number not between 1 and 9999999999 then raise exception 'INVALID_ORDER'; end if;
  if p_message is null or char_length(trim(p_message)) not between 10 and 2000 then raise exception 'INVALID_MESSAGE'; end if;
  if not public.rate_limit_hit('contact:e:' || lower(trim(p_email)), 5, 86400) then raise exception 'TOO_MANY'; end if;
  if not public.rate_limit_hit('contact:all', 200, 3600) then raise exception 'TOO_MANY'; end if;
  insert into public.contact_messages (name, email, topic, order_number, message)
  values (trim(p_name), lower(trim(p_email)), p_topic, p_order_number, trim(p_message))
  returning * into v;
  return jsonb_build_object('number', v.message_number);
end $$;
revoke all on function public.public_submit_contact(text, text, text, bigint, text) from public;
grant execute on function public.public_submit_contact(text, text, text, bigint, text) to anon, authenticated, service_role;

-- Marcar como respondido / archivado / nuevo (staff+).
create or replace function public.admin_contact_set_status(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('new', 'answered', 'archived') then raise exception 'INVALID_STATUS'; end if;
  update public.contact_messages
     set status = p_status,
         handled_at = case when p_status = 'new' then null else now() end,
         handled_by = case when p_status = 'new' then null else (select auth.uid()) end
   where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;
revoke all on function public.admin_contact_set_status(uuid, text) from public;
grant execute on function public.admin_contact_set_status(uuid, text) to authenticated;
