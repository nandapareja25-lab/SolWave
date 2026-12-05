import { z } from "zod";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest, clientIp, hashKey } from "@/server/security/rate-limit";
import { callSecretRpc, RpcError } from "@/server/supabase/rpc";
import { createCheckoutSession, type StartedCheckout } from "@/server/stripe";
import { checkoutAccess, taxMode } from "@/server/checkout";

/**
 * Abre el pago: la base calcula precios, descuento y envío y reserva el stock; luego se crea la página
 * de pago de Stripe con esos montos. El navegador solo manda qué piezas y cuántas.
 */
const body = z.object({
  items: z.array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).min(1).max(30),
  discountCode: z.string().trim().max(40).optional(),
  email: z.string().trim().max(254).email().optional().or(z.literal("")),
  cartId: z.string().uuid().optional(),
  addons: z.array(z.object({ code: z.string().regex(/^[a-z_]{3,30}$/), quantity: z.number().int().min(0).max(30) })).max(3).optional(),
});

const MESSAGES: Record<string, string> = {
  STORE_NOT_SELLING: "La tienda todavía no recibe pagos.",
  INSUFFICIENT_STOCK: "Una de tus piezas ya no tiene suficientes unidades. Ajusta la cantidad e inténtalo de nuevo.",
  VARIANT_UNAVAILABLE: "Una de tus piezas ya no está disponible. Quítala del carrito para continuar.",
  NO_SHIPPING: "Por ahora no tenemos envíos disponibles. Escríbenos y te ayudamos.",
  DISCOUNT_INVALID: "Ese código no existe, ya venció o todavía no está activo.",
  DISCOUNT_EXHAUSTED: "Ese código ya alcanzó su límite de usos.",
  DISCOUNT_MIN_SUBTOTAL: "Tu compra todavía no alcanza el mínimo para ese código.",
  DISCOUNT_NEEDS_EMAIL: "Para usar ese código escribe tu correo.",
  DISCOUNT_FIRST_ORDER: "Ese código es solo para la primera compra o ya lo usaste con este correo.",
  DISCOUNT_NOT_APPLICABLE: "Ese código no aplica a las piezas de tu carrito.",
  TAX_NOT_READY: "La tienda está terminando de configurar los impuestos. Inténtalo más tarde.",
  ADDON_UNAVAILABLE: "La bolsa de regalo no está disponible en este momento. Quítala para continuar.",
  ADDON_TOO_MANY: "Puedes agregar una bolsa de regalo por joya. Ajusta la cantidad.",
  ADDON_SHORT: "Nos quedan menos bolsas de regalo de las que elegiste. Ajusta la cantidad.",
};

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (!(await allowRequest("checkout", req))) return json(429, { message: "Demasiados intentos seguidos. Espera un minuto e inténtalo de nuevo." });
  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { message: "No pudimos leer tu carrito. Recarga la página." }); }
  if (!parsed.success) return json(400, { message: "Revisa tu carrito y el correo e inténtalo de nuevo." });

  const access = await checkoutAccess();
  if (!access.allowed) return json(409, { message: MESSAGES.STORE_NOT_SELLING });
  const tax = await taxMode();
  if (tax === "manual_rates" || (tax === "undecided" && !access.preview)) return json(409, { message: MESSAGES.TAX_NOT_READY });

  const d = parsed.data;
  let started: StartedCheckout;
  try {
    started = await callSecretRpc<StartedCheckout>("checkout_start", { p: {
      items: d.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
      discount_code: d.discountCode || null, email: d.email || null, cart_id: d.cartId ?? null,
      addons: (d.addons ?? []).filter((a) => a.quantity > 0),
      preview: access.preview, locale: "es", ip_hash: await hashKey("checkout", clientIp(req)),
    } });
  } catch (e) {
    const code = e instanceof RpcError ? e.code : "UNKNOWN";
    if (!MESSAGES[code]) console.error("checkout_start_failed", code);
    return json(MESSAGES[code] ? 409 : 503, { code, message: MESSAGES[code] ?? "No pudimos abrir el pago. Inténtalo en un momento." });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? new URL(req.url).origin;
  try {
    const s = await createCheckoutSession(started, { site, locale: "es", taxMode: tax });
    await callSecretRpc("checkout_attach_session", { p_checkout: started.checkout_id, p_session: s.id });
    return json(200, { url: s.url });
  } catch (e) {
    console.error("stripe_session_failed", e instanceof Error ? e.message.slice(0, 200) : "unknown");
    // No quedó página de pago: se libera el stock reservado de inmediato.
    await callSecretRpc("checkout_abandon", { p_checkout: started.checkout_id, p_status: "failed" }).catch(() => {});
    return json(502, { message: "El sistema de pago no respondió. No se cobró nada; inténtalo de nuevo en un momento." });
  }
}
