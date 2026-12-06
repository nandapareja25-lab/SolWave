-- Política de envíos sincronizada con la configuración del panel.
-- El borrador lleva marcadores ({{usps_rate}}, {{free_over}}, {{usps_eta}}, {{local_radius}}, {{local_days}},
-- {{local_min_short}}, {{local_min_sentence}}). Al publicarse una versión se reemplazan por los valores vigentes,
-- de modo que cada versión guardada (inmutable) refleja exactamente lo que decía la tienda ese día.

create or replace function public._money_label(p_cents int, p_locale public.locale_code)
returns text language sql immutable set search_path = '' as $$
  select case when p_locale = 'en' then '$' else 'US$' end
         || case when p_cents % 100 = 0 then (p_cents / 100)::text else to_char(p_cents / 100.0, 'FM999990.00') end;
$$;

create or replace function public._days_label(p_days smallint[], p_locale public.locale_code)
returns text language plpgsql immutable set search_path = '' as $$
declare
  es text[] := array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  en text[] := array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  names text[] := case when p_locale = 'en' then en else es end;
  ord int[]; d int; n int;
begin
  -- Orden lunes→domingo.
  select array_agg(x order by (x + 6) % 7) into ord from (select distinct unnest(p_days)::int x) s where x between 0 and 6;
  n := coalesce(array_length(ord, 1), 0);
  if n = 0 then return ''; end if;
  if n = 7 then return case when p_locale = 'en' then 'every day' else 'todos los días' end; end if;
  if n >= 3 and ((ord[n] + 6) % 7) - ((ord[1] + 6) % 7) = n - 1 then
    return names[ord[1] + 1] || case when p_locale = 'en' then ' to ' else ' a ' end || names[ord[n] + 1];
  end if;
  if n = 1 then return names[ord[1] + 1]; end if;
  return array_to_string((select array_agg(names[x + 1] order by i) from unnest(ord[1:n-1]) with ordinality u(x, i)), ', ')
         || case when p_locale = 'en' then ' and ' else ' y ' end || names[ord[n] + 1];
end $$;

create or replace function public.render_shipping_policy(p_body text, p_locale public.locale_code)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  std record; loc record; s record; v_min text; out text := p_body;
begin
  if p_body is null or position('{{' in p_body) = 0 then return p_body; end if;
  select price_cents, free_over_cents, eta_min_days, eta_max_days into std from public.shipping_methods where code = 'standard';
  select min_subtotal_cents into loc from public.shipping_methods where code = 'local_delivery';
  select local_radius_miles, local_days into s from public.shipping_settings where id = 1;
  v_min := case when coalesce(loc.min_subtotal_cents, 0) > 0 then public._money_label(loc.min_subtotal_cents, p_locale) end;
  out := replace(out, '{{usps_rate}}', public._money_label(coalesce(std.price_cents, 0), p_locale));
  out := replace(out, '{{free_over}}', coalesce(public._money_label(std.free_over_cents, p_locale), '—'));
  out := replace(out, '{{usps_eta}}', case when std.eta_min_days is null then '—'
           when std.eta_min_days = std.eta_max_days then std.eta_min_days::text
           else std.eta_min_days || case when p_locale = 'en' then ' to ' else ' a ' end || std.eta_max_days end);
  out := replace(out, '{{local_radius}}', coalesce(s.local_radius_miles::text, '—'));
  out := replace(out, '{{local_days}}', public._days_label(coalesce(s.local_days, '{1,2,3,4,5,6}'), p_locale));
  out := replace(out, '{{local_min_short}}', case when v_min is null then ''
           when p_locale = 'en' then ' on orders from ' || v_min else ' en compras desde ' || v_min end);
  out := replace(out, '{{local_min_sentence}}', case when v_min is null then ''
           when p_locale = 'en' then ' Free local home delivery applies to orders from ' || v_min || '; below that, you can choose free pickup.'
           else ' La entrega local a domicilio es gratis en compras desde ' || v_min || '; si no llegas al mínimo, puedes elegir la recogida gratis.' end);
  return out;
end $$;
revoke all on function public.render_shipping_policy(text, public.locale_code) from public, anon, authenticated;

-- Al publicar cualquier versión de la política de envíos, se guardan los valores reales (no los marcadores).
-- El nombre empieza por "0" para ejecutarse antes del trigger que calcula la huella (page_versions_hash).
create or replace function public.page_versions_render()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.pages p where p.id = new.page_id and p.kind = 'shipping') then
    new.body_md := public.render_shipping_policy(new.body_md, new.locale);
  end if;
  return new;
end $$;
drop trigger if exists page_versions_0_render on public.page_versions;
create trigger page_versions_0_render before insert on public.page_versions
  for each row execute function public.page_versions_render();

-- Publica una versión nueva de la política de envíos cuando la configuración cambió su texto.
-- Solo en idiomas que ya tienen una versión publicada; conserva el estado de aprobación de la anterior.
create or replace function public.sync_shipping_policy()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_page uuid; r record; last record; v_body text; v_parts int[]; v_label text; published text[] := '{}';
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id into v_page from public.pages where kind = 'shipping' and region_code is null limit 1;
  if v_page is null then return published; end if;
  for r in select locale, title, body_md from public.page_translations where page_id = v_page and coalesce(body_md, '') <> '' loop
    select * into last from public.page_versions where page_id = v_page and locale = r.locale
      order by published_at desc limit 1;
    if last.id is null then continue; end if;
    v_body := public.render_shipping_policy(r.body_md, r.locale);
    if v_body is not distinct from last.body_md and r.title is not distinct from last.title then continue; end if;
    select string_to_array(max_label, '.')::int[] into v_parts from (
      select version_label as max_label from public.page_versions where page_id = v_page and locale = r.locale
       order by string_to_array(version_label, '.')::int[] desc limit 1) m;
    v_label := v_parts[1] || '.' || (coalesce(v_parts[2], 0) + 1);
    insert into public.page_versions (page_id, locale, version_label, title, body_md, change_summary, effective_at, legal_review_status, published_by)
    values (v_page, r.locale, v_label, r.title, r.body_md,
            case when r.locale = 'en' then 'Updated automatically from the shipping settings' else 'Actualizada automáticamente desde la configuración de envíos' end,
            now(), last.legal_review_status, auth.uid());
    published := published || (r.locale::text || ' ' || v_label);
  end loop;
  return published;
end $$;
revoke all on function public.sync_shipping_policy() from public, anon;
grant execute on function public.sync_shipping_policy() to authenticated;
