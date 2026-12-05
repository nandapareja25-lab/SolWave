-- Formulario de contacto: valida, guarda, anónimo no lee, staff lee y cambia estado, límite por correo.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'staff-ct@test.local');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'staff');

set local role anon;
do $$
declare r jsonb; n int;
begin
  r := public.public_submit_contact('Ana', 'Ana@Example.com', 'pedido', 1003, 'Hola, ¿cuándo llega mi pedido?');
  if (r ->> 'number') is null then raise exception 'sin número'; end if;
  raise notice 'OK contacto: guarda y devuelve número';
  begin perform public.public_submit_contact('A', 'a@example.com', 'pedido', null, 'mensaje suficiente'); raise exception 'debió fallar';
  exception when others then if sqlerrm <> 'INVALID_NAME' then raise; end if; end;
  begin perform public.public_submit_contact('Ana', 'no-es-correo', 'pedido', null, 'mensaje suficiente'); raise exception 'debió fallar';
  exception when others then if sqlerrm <> 'INVALID_EMAIL' then raise; end if; end;
  begin perform public.public_submit_contact('Ana', 'a@example.com', 'spam', null, 'mensaje suficiente'); raise exception 'debió fallar';
  exception when others then if sqlerrm <> 'INVALID_TOPIC' then raise; end if; end;
  begin perform public.public_submit_contact('Ana', 'a@example.com', 'otro', null, 'corto'); raise exception 'debió fallar';
  exception when others then if sqlerrm <> 'INVALID_MESSAGE' then raise; end if; end;
  raise notice 'OK contacto: rechaza nombre, correo, tema y mensaje inválidos';
  select count(*) into n from public.contact_messages;
  if n <> 0 then raise exception 'anónimo pudo leer'; end if;
  raise notice 'OK contacto: anónimo no puede leer mensajes';
  for i in 1..4 loop perform public.public_submit_contact('Ana', 'ana@example.com', 'otro', null, 'mensaje número ' || i); end loop;
  begin perform public.public_submit_contact('Ana', 'ana@example.com', 'otro', null, 'mensaje de más'); raise exception 'debió fallar';
  exception when others then if sqlerrm <> 'TOO_MANY' then raise; end if; end;
  raise notice 'OK contacto: límite de 5 por correo al día';
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
do $$
declare v uuid; s text;
begin
  select id into v from public.contact_messages where order_number = 1003;
  if v is null then raise exception 'staff no lee'; end if;
  perform public.admin_contact_set_status(v, 'answered');
  select status into s from public.contact_messages where id = v;
  if s <> 'answered' then raise exception 'no cambió'; end if;
  raise notice 'OK contacto: staff lee y marca respondido';
end $$;
reset role;
rollback;
