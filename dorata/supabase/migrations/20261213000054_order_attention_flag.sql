-- Marca un pedido para revisión manual (p. ej., dirección fuera de los 48 estados continentales).
-- Solo la llama el servidor (webhook de Stripe) con la clave de servicio.
create or replace function public.order_flag_attention(p_order uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orders
     set needs_attention = true,
         attention_reason = case when attention_reason is null then left(p_reason, 300)
                                 when position(p_reason in attention_reason) > 0 then attention_reason
                                 else left(attention_reason || ' · ' || p_reason, 600) end,
         updated_at = now()
   where id = p_order;
  insert into public.order_events (order_id, type, message, is_internal)
  values (p_order, 'note', left(p_reason, 300), true);
end $$;
revoke all on function public.order_flag_attention(uuid, text) from public, anon, authenticated;
grant execute on function public.order_flag_attention(uuid, text) to service_role;
