-- Fase 1 · Límite de intentos compartido (respaldo del limitador nativo de Cloudflare Workers).
-- En Cloudflare cada copia del servidor tiene su propia memoria, así que el límite "en memoria" no sirve.
-- Producción usa el limitador de Workers; si no está disponible, se cuenta aquí (ventanas fijas).
-- La clave llega ya convertida en huella (nunca la IP); las filas viejas se borran solas.
create table if not exists public.rate_limit_counters (
  key          text not null check (char_length(key) between 8 and 120),
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limit_counters enable row level security;
alter table public.rate_limit_counters force row level security;
-- Sin políticas: nadie lee ni escribe la tabla directamente; solo la función de abajo.

create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_start timestamptz; v_hits integer;
begin
  if p_key is null or char_length(p_key) not between 8 and 120 or p_limit not between 1 and 10000
     or p_window_seconds not between 10 and 86400 then
    raise exception 'INVALID_RATE_LIMIT';
  end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limit_counters as r (key, window_start, hits) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end $$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated, service_role;

create or replace function public.purge_rate_limits()
returns integer language sql volatile security definer set search_path = '' as $$
  with d as (delete from public.rate_limit_counters where window_start < now() - interval '1 day' returning 1)
  select count(*)::integer from d;
$$;
revoke all on function public.purge_rate_limits() from public, anon, authenticated;
grant execute on function public.purge_rate_limits() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-rate-limits', '23 * * * *', $cron$ select public.purge_rate_limits(); $cron$);
  end if;
end $$;
