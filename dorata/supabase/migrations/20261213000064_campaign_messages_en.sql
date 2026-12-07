-- Barra de anuncios: el editor guarda también el texto en inglés de cada mensaje.
-- Antes solo guardaba español y, al reescribir los mensajes, se perdía la traducción.
do $mig$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.admin_save_campaign(jsonb)'::regprocedure);
  if position('text_en' in v_def) > 0 then return; end if;
  v_def := replace(v_def,
$a$    values (v_mid, 'es', trim(m ->> 'text'), nullif(m ->> 'link_label', ''));$a$,
$b$    values (v_mid, 'es', trim(m ->> 'text'), nullif(m ->> 'link_label', ''));
    if coalesce(trim(m ->> 'text_en'), '') <> '' then
      insert into public.announcement_message_translations (message_id, locale, text, link_label)
      values (v_mid, 'en', trim(m ->> 'text_en'), nullif(m ->> 'link_label', ''));
    end if;$b$);
  if position('text_en' in v_def) = 0 then raise exception 'admin_save_campaign: patrón no encontrado'; end if;
  execute v_def;
end $mig$;
