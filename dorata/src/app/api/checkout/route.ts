import { isContiguousZip } from "@/lib/zip-region";
import { z } from "zod";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest, clientIp, hashKey } from "@/server/security/rate-limit";
import { callSecretRpc, RpcError } from "@/server/supabase/rpc";
import { createCheckoutSession, type StartedCheckout, type TaxLocation } from "@/server/stripe";
import { checkoutAccess, taxMode } from "@/server/checkout";
import { cartShipping } from "@/server/shipping";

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
  locale: z.enum(["es", "en"]).optional(),
  delivery: z.object({ mode: z.enum(["ship", "pickup", "local"]), zip: z.string().trim().regex(/^\d{5}$/).optional() })
    .refine((v) => v.mode !== "local" || !!v.zip).optional(),
});

const MESSAGES: Record<string, string> = {
  STORE_NOT_SELLING: "La tienda todavía no recibe pagos.",
  INSUFFICIENT_STOCK: "Una de tus piezas ya no tiene suficientes unidades. Ajusta la cantidad e inténtalo de nuevo.",
  VARIANT_UNAVAILABLE: "Una de tus piezas ya no está disponible. Quítala del carrito para continuar.",
  NO_SHIPPING: "Por ahora no tenemos envíos disponibles. Escríbenos y te ayudamos.",
  SHIP_ZIP_REQUIRED: "Escribe tu código postal en el carrito para calcular el envío.",
  SHIP_NOT_CONTIGUOUS: "Por ahora enviamos solo a los 48 estados continentales (no a Alaska, Hawái, Puerto Rico, territorios ni direcciones militares).",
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
  SHIPPING_QUOTE_REQUIRED: "Escribe tu código postal para calcular el envío antes de pagar.",
  LOCAL_ZIP_OUTSIDE: "Ese código postal está fuera de la zona de entrega local. Elige envío USPS.",
};

const MESSAGES_EN: Record<string, string> = {
  STORE_NOT_SELLING: "The shop isn’t accepting payments yet.",
  INSUFFICIENT_STOCK: "One of your pieces no longer has enough units. Adjust the quantity and try again.",
  VARIANT_UNAVAILABLE: "One of your pieces is no longer available. Remove it from your bag to continue.",
  NO_SHIPPING: "Shipping isn’t available right now. Message us and we’ll help.",
  SHIP_ZIP_REQUIRED: "Enter your ZIP code in the cart to calculate shipping.",
  SHIP_NOT_CONTIGUOUS: "For now we only ship to the 48 contiguous states (not Alaska, Hawaii, Puerto Rico, U.S. territories or military addresses).",
  DISCOUNT_INVALID: "That code doesn’t exist, has expired or isn’t active yet.",
  DISCOUNT_EXHAUSTED: "That code has reached its usage limit.",
  DISCOUNT_MIN_SUBTOTAL: "Your order doesn’t reach the minimum for that code yet.",
  DISCOUNT_NEEDS_EMAIL: "To use that code, enter your email.",
  DISCOUNT_FIRST_ORDER: "That code is for first orders only, or you’ve already used it with this email.",
  DISCOUNT_NOT_APPLICABLE: "That code doesn’t apply to the pieces in your bag.",
  TAX_NOT_READY: "The shop is finishing its tax setup. Please try again later.",
  ADDON_UNAVAILABLE: "The gift bag isn’t available right now. Remove it to continue.",
  ADDON_TOO_MANY: "You can add one gift bag per piece. Adjust the quantity.",
  ADDON_SHORT: "We have fewer gift bags left than you chose. Adjust the quantity.",
  SHIPPING_QUOTE_REQUIRED: "Enter your ZIP code to calculate shipping before you pay.",
  LOCAL_ZIP_OUTSIDE: "That ZIP code is outside our local delivery area. Choose USPS shipping.",
  TOO_MANY: "Too many attempts in a row. Wait a minute and try again.", BAD_BODY: "We couldn’t read your bag. Reload the page.",
  INVALID: "Check your bag and email and try again.", START_FAILED: "We couldn’t open checkout. Try again in a moment.",
  STRIPE_FAILED: "The payment system didn’t respond. You weren’t charged; try again in a moment.",
};
const MESSAGES_ES_EXTRA: Record<string, string> = {
  TOO_MANY: "Demasiados intentos seguidos. Espera un minuto e inténtalo de nuevo.", BAD_BODY: "No pudimos leer tu carrito. Recarga la página.",
  INVALID: "Revisa tu carrito y el correo e inténtalo de nuevo.", START_FAILED: "No pudimos abrir el pago. Inténtalo en un momento.",
  STRIPE_FAILED: "El sistema de pago no respondió. No se cobró nada; inténtalo de nuevo en un momento.",
};
/** El idioma llega en el cuerpo; si no se puede leer, el de la página desde la que se pagó. */
const refLocale = (req: Request): "es" | "en" => { try { return /^\/en(\/|$)/.test(new URL(req.headers.get("referer") ?? "").pathname) ? "en" : "es"; } catch { return "es"; } };

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  let L: "es" | "en" = refLocale(req);
  const msg = (k: string) => (L === "en" ? MESSAGES_EN[k] : MESSAGES[k] ?? MESSAGES_ES_EXTRA[k]);
  if (!(await allowRequest("checkout", req))) return json(429, { message: msg("TOO_MANY") });
  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { message: msg("BAD_BODY") }); }
  if (!parsed.success) return json(400, { message: msg("INVALID") });
  L = parsed.data.locale ?? L;

  const access = await checkoutAccess();
  if (!access.allowed) return json(409, { message: msg("STORE_NOT_SELLING") });
  const tax = await taxMode();
  if (tax === "manual_rates" || (tax === "undecided" && !access.preview)) return json(409, { message: msg("TAX_NOT_READY") });

  const d = parsed.data;
  const delivery = d.delivery ?? { mode: "ship" as const };
  // USPS solo a los 48 estados continentales: el carrito exige el ZIP y aquí se vuelve a comprobar.
  if (!d.delivery) return json(409, { message: msg("NO_SHIPPING") });
  if (delivery.mode === "ship") {
    if (!delivery.zip) return json(422, { message: msg("SHIP_ZIP_REQUIRED") });
    if (!isContiguousZip(delivery.zip)) return json(422, { message: msg("SHIP_NOT_CONTIGUOUS") });
  }
  // Envío USPS: se asegura una cotización vigente (caché o EasyPost) antes de que la base calcule el total.
  if (delivery.mode === "ship" && delivery.zip) {
    await cartShipping(delivery.zip, d.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })), L).catch(() => null);
  }
  let started: StartedCheckout;
  try {
    started = await callSecretRpc<StartedCheckout>("checkout_start", { p: {
      items: d.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
      discount_code: d.discountCode || null, email: d.email || null, cart_id: d.cartId ?? null,
      addons: (d.addons ?? []).filter((a) => a.quantity > 0),
      preview: access.preview, locale: L, delivery, ip_hash: await hashKey("checkout", clientIp(req)),
    } });
  } catch (e) {
    const code = e instanceof RpcError ? e.code : "UNKNOWN";
    if (!MESSAGES[code]) console.error("checkout_start_failed", code);
    return json(MESSAGES[code] ? 409 : 503, { code, message: MESSAGES[code] ? msg(code) : msg("START_FAILED") });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? new URL(req.url).origin;
  try {
    const pickupTaxLocation = delivery.mode === "pickup" && tax === "stripe_tax"
      ? await callSecretRpc<TaxLocation | null>("checkout_pickup_tax_location", {}) : null;
    const s = await createCheckoutSession(started, { site, locale: L, taxMode: tax, pickupTaxLocation });
    await callSecretRpc("checkout_attach_session", { p_checkout: started.checkout_id, p_session: s.id });
    return json(200, { url: s.url });
  } catch (e) {
    console.error("stripe_session_failed", e instanceof Error ? e.message.slice(0, 200) : "unknown");
    // No quedó página de pago: se libera el stock reservado de inmediato.
    await callSecretRpc("checkout_abandon", { p_checkout: started.checkout_id, p_status: "failed" }).catch(() => {});
    return json(502, { message: msg("STRIPE_FAILED") });
  }
}
