-- ============================================================================
-- Historial de precios de venta por variante.
--  * Cada vez que cambia price_cents (o se crea la variante) queda una fila con el precio anterior,
--    el nuevo, quién y cuándo. Los pedidos guardan su propio precio unitario: un cambio de precio
--    nunca altera ventas anteriores.
--  * Solo el equipo lo lee; nadie lo edita ni lo borra (ni siquiera el admin desde la app).
-- ============================================================================
create table public.variant_price_history (
  id           bigint generated always as identity primary key,
  variant_id   uuid not null references public.product_variants (id) on delete cascade,
  old_cents    integer,
  new_cents    integer not null,
  changed_by   uuid references auth.users (id) on delete set null,
  changed_at   timestamptz not null default now(),
  note         text check (note is null or length(note) <= 200)
);
create index variant_price_history_variant on public.variant_price_history (variant_id, changed_at desc);
alter table public.variant_price_history enable row level security;
create policy variant_price_history_staff_read on public.variant_price_history
  for select to authenticated using ((select public.is_staff()));

create or replace function public.log_variant_price()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.price_cents is distinct from old.price_cents then
    insert into public.variant_price_history (variant_id, old_cents, new_cents, changed_by, note)
    values (new.id, case when tg_op = 'UPDATE' then old.price_cents end, new.price_cents, (select auth.uid()),
            nullif(current_setting('maxlo.price_note', true), ''));
  end if;
  return new;
end $$;
revoke all on function public.log_variant_price() from public, anon, authenticated;
create trigger product_variants_price_history after insert or update of price_cents on public.product_variants
  for each row execute function public.log_variant_price();

-- Precio vigente de partida: una fila por variante con su precio actual (si aún no tiene historial).
insert into public.variant_price_history (variant_id, old_cents, new_cents, note)
select v.id, null, v.price_cents, 'Precio inicial registrado'
  from public.product_variants v
 where not exists (select 1 from public.variant_price_history h where h.variant_id = v.id);
