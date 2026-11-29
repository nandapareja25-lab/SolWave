import { z } from "zod";
import {json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callPublicRpc, supabasePublicConfig } from "@/server/supabase/rpc";

/**
 * Carrito en Supabase (esencial para vender: se registra aunque la persona no haya aceptado la analítica).
 * Solo viaja: id aleatorio del carrito, piezas y cantidades. Los precios los pone la base, nunca el navegador.
 * El id de visita (sid) solo llega si la persona aceptó la analítica.
 */
const body = z.object({
  cartId: z.string().uuid(),
  sid: z.string().uuid().nullable().optional(),
  items: z.array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).max(30),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (!(await allowRequest("cart", req))) return json(429, { error: "too_many" });
  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  if (!supabasePublicConfig()) return json(200, { status: "local" });
  const d = parsed.data;
  try {
    const status = await callPublicRpc<string>("cart_sync", {
      p_cart: d.cartId, p_session: d.sid ?? null,
      p_items: d.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
    });
    return json(200, { status });
  } catch (e) {
    console.error("cart_sync_failed", e instanceof Error ? e.message : "unknown");
    return json(200, { status: "unavailable" }); // el carrito sigue funcionando en el navegador
  }
}
