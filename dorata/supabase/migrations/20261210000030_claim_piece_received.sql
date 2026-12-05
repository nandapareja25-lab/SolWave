-- Garantías: los 15 días hábiles para resolver corren desde que la pieza llega físicamente (política 5-dic).
alter table public.warranty_claims add column if not exists piece_received_on date;

create or replace function public.admin_claim_piece_received(p_claim_id uuid, p_on date default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.warranty_claims; v_on date := coalesce(p_on, (now() at time zone 'America/New_York')::date);
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.warranty_claims where id = p_claim_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if c.status in ('resolved', 'rejected') then raise exception 'INVALID_TRANSITION'; end if;
  if v_on > (now() at time zone 'America/New_York')::date or v_on < (c.created_at at time zone 'America/New_York')::date then raise exception 'INVALID_DATE'; end if;
  update public.warranty_claims set piece_received_on = v_on, updated_at = now() where id = p_claim_id;
  insert into public.warranty_claim_events (claim_id, type, message, actor_id)
  values (p_claim_id, 'piece_received', 'Pieza recibida el ' || to_char(v_on, 'DD/MM/YYYY'), (select auth.uid()));
end $$;
revoke all on function public.admin_claim_piece_received(uuid, date) from public, anon;
grant execute on function public.admin_claim_piece_received(uuid, date) to authenticated;
