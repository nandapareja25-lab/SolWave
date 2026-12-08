import { z } from "zod";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callPublicRpcCoded, supabasePublicConfig } from "@/server/supabase/rpc";

/**
 * Casilla "recuérdame mi carrito" (desmarcada por defecto). Guarda el correo y el permiso en el carrito;
 * desmarcarla retira el permiso y cancela lo pendiente.
 */
const body = z.object({
  cartId: z.string().uuid(),
  email: z.string().trim().email().max(254),
  consent: z.boolean(),
  locale: z.enum(["es", "en"]),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (!(await allowRequest("consent", req))) return json(429, { error: "too_many" });
  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  if (!supabasePublicConfig()) return json(200, { ok: true });
  const d = parsed.data;
  try {
    await callPublicRpcCoded("cart_set_contact", { p_cart: d.cartId, p_email: d.email, p_consent: d.consent, p_locale: d.locale });
    return json(200, { ok: true });
  } catch (e) {
    console.error("cart_contact_failed", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return json(400, { error: "failed" });
  }
}
