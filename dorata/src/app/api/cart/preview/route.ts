import { z } from "zod";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callSecretRpc } from "@/server/supabase/rpc";
import { discountMessage } from "@/lib/discount-messages";

/**
 * Vista previa del carrito: nombres en el idioma actual y, si hay código, el descuento que aplicaría.
 * Usa el mismo cálculo que el pago (public._discount_quote) con precios de la base. Solo informa:
 * al pagar, checkout_start lo vuelve a calcular todo y Stripe cobra ese resultado.
 */
const body = z.object({
  locale: z.enum(["es", "en"]),
  items: z.array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).min(1).max(30),
  code: z.string().trim().max(40).optional(),
  email: z.string().trim().max(254).optional(),
});

export type CartPreview = {
  lines: { variant_id: string; name: string | null; variant_title: string | null; unit_price_cents: number | null; available: boolean }[];
  subtotal_cents: number;
  discount: { code: string; type: "percentage" | "fixed_amount" | "free_shipping"; amount_cents: number; free_shipping: boolean } | null;
  discount_error: string | null;
  discount_error_detail: string | null;
};

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  const d = parsed.data;
  const code = d.code?.toUpperCase() || undefined;
  if (!(await allowRequest(code ? "coupon" : "cart", req))) return json(429, { error: "too_many", discount_message: code ? discountMessage("TOO_MANY", null, d.locale) : null });
  try {
    const r = await callSecretRpc<CartPreview>("cart_preview", { p: {
      locale: d.locale, discount_code: code ?? null, email: d.email || null,
      items: d.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
    } });
    return json(200, { ...r, discount_message: r.discount_error ? discountMessage(r.discount_error, r.discount_error_detail, d.locale) : null });
  } catch (e) {
    console.error("cart_preview_failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    return json(503, { error: "unavailable" });
  }
}
