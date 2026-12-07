-- Avisos al celular del equipo (Web Push) cuando entra un pedido PAGADO.
--  • Cada aparato autorizado (iPhone con el panel en la pantalla de inicio, computadora…) guarda aquí su suscripción.
--  • Solo alguien del equipo con sesión verificada en dos pasos (aal2) puede registrar o quitar SUS aparatos.
--  • El servidor (clave secreta) lee la lista para enviar el aviso y borra los aparatos que ya no existen.
-- La suscripción no es una contraseña: sin la clave privada del servidor (secreto en Cloudflare) nadie puede enviar avisos.

create table if not exists public.admin_push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  endpoint     text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh       text not null check (length(p256dh) between 40 and 200),
  auth         text not null check (length(auth) between 10 and 60),
  device_label text check (length(device_label) <= 120),
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz,
  failures     integer not null default 0
);
create index if not exists admin_push_subscriptions_user_idx on public.admin_push_subscriptions (user_id);
alter table public.admin_push_subscriptions enable row level security;

drop policy if exists "own push subscriptions read" on public.admin_push_subscriptions;
create policy "own push subscriptions read" on public.admin_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_role('staff')));
drop policy if exists "own push subscriptions delete" on public.admin_push_subscriptions;
create policy "own push subscriptions delete" on public.admin_push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_role('staff')));

-- Registrar (o renovar) el aparato actual. Si el mismo aparato estaba a nombre de otra persona, pasa a quien lo registra.
create or replace function public.admin_push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_label text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_role('staff') then raise exception 'FORBIDDEN'; end if;
  insert into public.admin_push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
  values ((select auth.uid()), p_endpoint, p_p256dh, p_auth, left(p_label, 120))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    device_label = excluded.device_label, failures = 0
  returning id into v_id;
  return v_id;
end $$;

-- Solo servidor: aparatos a los que se envía el aviso.
create or replace function public.push_targets()
returns table (endpoint text, p256dh text, auth text) language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth from public.admin_push_subscriptions s
   where exists (select 1 from public.user_roles r where r.user_id = s.user_id and r.role >= 'staff');
$$;

-- Solo servidor: resultado del envío. gone = el aparato ya no existe (404/410) → se borra.
create or replace function public.push_result(p_endpoint text, p_ok boolean, p_gone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_gone then delete from public.admin_push_subscriptions where endpoint = p_endpoint; return; end if;
  update public.admin_push_subscriptions
     set last_sent_at = case when p_ok then now() else last_sent_at end,
         failures = case when p_ok then 0 else failures + 1 end
   where endpoint = p_endpoint;
end $$;

revoke all on function public.admin_push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.admin_push_subscribe(text, text, text, text) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['public.push_targets()', 'public.push_result(text, boolean, boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
