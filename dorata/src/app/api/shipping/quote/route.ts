import { z } from "zod";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { cartShipping } from "@/server/shipping";

/** Calcula el envío del carrito con el código postal. El navegador solo manda el ZIP y las piezas; el precio lo pone el servidor. */
const body = z.object({
  zip: z.string().trim().regex(/^\d{5}$/),
  items: z.array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).min(1).max(30),
  locale: z.enum(["es", "en"]).optional(),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (!(await allowRequest("shipquote", req))) return json(429, { error: "too_many" });
  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "bad_body" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  const d = parsed.data;
  try {
    return json(200, await cartShipping(d.zip, d.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })), d.locale ?? "es"));
  } catch (e) {
    console.error("shipping_quote_failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    return json(503, { error: "unavailable" });
  }
}
