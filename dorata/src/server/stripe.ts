import "server-only";
import { stripeForm } from "@/lib/stripe-signature";

/**
 * Cliente mínimo de Stripe con fetch (sin SDK): funciona en Cloudflare Workers y en Node.
 * Versión de API fija para que la forma de las respuestas no cambie sola.
 * La clave vive SOLO en variables del servidor (STRIPE_SECRET_KEY); nunca llega al navegador.
 */
const API = "https://api.stripe.com/v1";
const VERSION = "2024-06-20";

export const stripeConfigured = () => !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET;
export const stripeTestMode = () => (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_") || (process.env.STRIPE_SECRET_KEY ?? "").startsWith("rk_test_");

export class StripeError extends Error {
  constructor(message: string, public status: number, public code: string | null) { super(message); }
}

export async function stripe<T>(method: "GET" | "POST", path: string, params?: Record<string, unknown>, idempotencyKey?: string): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new StripeError("STRIPE_NOT_CONFIGURED", 503, null);
  const body = params ? stripeForm(params) : undefined;
  const url = method === "GET" && body ? `${API}${path}?${body}` : `${API}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Stripe-Version": VERSION,
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" ? body?.toString() : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
  if (!res.ok) throw new StripeError(data.error?.message ?? `STRIPE_${res.status}`, res.status, data.error?.code ?? null);
  return data as T;
}

export type StartedCheckout = {
  checkout_id: string; expires_at: string; subtotal_cents: number; discount_cents: number; discount_code: string | null;
  email: string | null;
  lines: { variant_id: string; quantity: number; unit_price_cents: number; name: string; variant_title: string | null; sku: string }[];
  shipping: { id: string; name: string; price_cents: number; eta_min_days: number | null; eta_max_days: number | null }[];
  addons?: { addon_id: string; code: string; sku: string; name: string; quantity: number; unit_price_cents: number }[];
  addons_cents?: number;
  delivery_mode?: "ship" | "pickup" | "local";
};

export type TaxMode = "undecided" | "stripe_tax" | "manual_rates" | "not_collected";

/** Crea la página de pago de Stripe con lo que calculó la base (precios, descuento, envíos). */
export type TaxLocation = { city: string; state: string; postal_code: string; country: "US" };

export async function createCheckoutSession(c: StartedCheckout, o: { site: string; locale: "es" | "en"; taxMode: TaxMode; pickupTaxLocation?: TaxLocation | null }): Promise<{ id: string; url: string }> {
  const stax = o.taxMode === "stripe_tax";
  // Recogida en Dover: el impuesto corresponde al lugar de entrega (NJ), no a la dirección de facturación de la clienta.
  // Se crea una clienta en Stripe cuya dirección de entrega es SOLO ciudad, estado y código postal del punto de recogida
  // (nunca la calle): Stripe Tax la usa para calcular, y no se muestra en la página de pago.
  let customer: string | undefined;
  if (stax && c.delivery_mode === "pickup" && o.pickupTaxLocation) {
    const cu = await stripe<{ id: string }>("POST", "/customers", {
      email: c.email ?? undefined,
      shipping: { name: o.locale === "en" ? "Local pickup" : "Recogida local", address: o.pickupTaxLocation },
      metadata: { checkout_id: c.checkout_id, purpose: "pickup_tax_location" },
    }, `pickup-customer-${c.checkout_id}`);
    customer = cu.id;
  }
  let coupon: string | undefined;
  if (c.discount_cents > 0) {
    const cp = await stripe<{ id: string }>("POST", "/coupons", {
      amount_off: c.discount_cents, currency: "usd", duration: "once", max_redemptions: 1,
      name: c.discount_code ? `${o.locale === "en" ? "Code" : "Código"} ${c.discount_code}`.slice(0, 40) : o.locale === "en" ? "Discount" : "Descuento",
      metadata: { checkout_id: c.checkout_id },
    }, `coupon-${c.checkout_id}`);
    coupon = cp.id;
  }
  const expiresSec = Math.max(Math.floor(Date.now() / 1000) + 30 * 60 + 15, Math.floor(new Date(c.expires_at).getTime() / 1000) - 120);
  const s = await stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
    mode: "payment",
    client_reference_id: c.checkout_id,
    customer,
    customer_email: customer ? undefined : c.email ?? undefined,
    // Con clienta creada, la dirección de facturación se guarda en su ficha; la de entrega (recogida) no cambia.
    customer_update: customer ? { address: "auto", name: "auto" } : undefined,
    locale: o.locale,
    line_items: [...c.lines.map((l) => ({
      quantity: l.quantity,
      price_data: {
        currency: "usd", unit_amount: l.unit_price_cents, tax_behavior: stax ? "exclusive" : undefined,
        product_data: { name: l.name, description: l.variant_title ?? undefined, metadata: { sku: l.sku, variant_id: l.variant_id },
          tax_code: stax ? "txcd_99999999" : undefined },
      },
    })), ...(c.addons ?? []).map((a) => ({
      // Extra opcional (bolsa de regalo): bien tangible gravable como cualquier artículo.
      quantity: a.quantity,
      price_data: {
        currency: "usd", unit_amount: a.unit_price_cents, tax_behavior: stax ? "exclusive" : undefined,
        product_data: { name: a.name, metadata: { sku: a.sku, addon: a.code }, tax_code: stax ? "txcd_99999999" : undefined },
      },
    }))],
    discounts: coupon ? [{ coupon }] : undefined,
    // Recogida local: no se pide dirección de envío; la de facturación sirve para impuestos y contacto.
    shipping_address_collection: c.delivery_mode === "pickup" ? undefined : { allowed_countries: ["US"] },
    billing_address_collection: c.delivery_mode === "pickup" ? "required" : undefined,
    phone_number_collection: { enabled: true },
    shipping_options: c.shipping.slice(0, 5).map((m) => ({
      shipping_rate_data: {
        type: "fixed_amount", display_name: m.name.slice(0, 100),
        fixed_amount: { amount: m.price_cents, currency: "usd" },
        tax_behavior: stax ? "exclusive" : undefined, tax_code: stax ? "txcd_92010001" : undefined,
        delivery_estimate: m.eta_min_days != null && m.eta_max_days != null ? {
          minimum: { unit: "business_day", value: Math.max(1, m.eta_min_days) },
          maximum: { unit: "business_day", value: Math.max(1, m.eta_max_days) } } : undefined,
        metadata: { method_id: m.id },
      },
    })),
    automatic_tax: stax ? { enabled: true } : undefined,
    metadata: { checkout_id: c.checkout_id },
    payment_intent_data: { metadata: { checkout_id: c.checkout_id } },
    expires_at: expiresSec,
    success_url: `${o.site}${o.locale === "en" ? "/en" : ""}/pedido/gracias?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${o.site}/api/checkout/cancel?c=${c.checkout_id}${o.locale === "en" ? "&l=en" : ""}`,
  }, `session-${c.checkout_id}`);
  return { id: s.id, url: s.url };
}

type Session = {
  id: string; payment_status: "paid" | "unpaid" | "no_payment_required"; status: string; amount_total: number | null;
  customer_details: { email: string | null; name: string | null; phone: string | null } | null;
  shipping_details: { name: string | null; address: Record<string, string | null> | null } | null;
  total_details: { amount_tax: number; amount_shipping: number; amount_discount: number } | null;
  shipping_cost: { amount_total: number; shipping_rate: { metadata?: Record<string, string> } | string | null } | null;
  payment_intent: {
    id: string;
    latest_charge: { payment_method_details?: { type?: string; card?: { wallet?: { type?: string } | null } };
                     balance_transaction?: { fee?: number } | string | null } | string | null;
  } | string | null;
};

const WALLET: Record<string, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link" };

/** Lee una sesión pagada con todo lo que el pedido necesita (envío elegido, impuestos, comisión real). */
export async function sessionForOrder(id: string) {
  const s = await stripe<Session>("GET", `/checkout/sessions/${encodeURIComponent(id)}`, {
    expand: ["shipping_cost.shipping_rate", "payment_intent.latest_charge.balance_transaction"],
  });
  const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
  const charge = pi && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const bt = charge && typeof charge.balance_transaction === "object" ? charge.balance_transaction : null;
  const rate = s.shipping_cost && typeof s.shipping_cost.shipping_rate === "object" ? s.shipping_cost.shipping_rate : null;
  const pm = charge?.payment_method_details;
  const wallet = pm?.card?.wallet?.type;
  const label = wallet ? WALLET[wallet] ?? "Tarjeta" : pm?.type === "card" || !pm?.type ? "Tarjeta" : pm.type;
  return {
    paid: s.payment_status === "paid",
    rpc: {
      session_id: s.id,
      payment_intent: pi?.id ?? (typeof s.payment_intent === "string" ? s.payment_intent : null),
      email: s.customer_details?.email ?? null,
      name: s.shipping_details?.name ?? s.customer_details?.name ?? null,
      phone: s.customer_details?.phone ?? null,
      shipping_address: s.shipping_details?.address ? { name: s.shipping_details.name, ...s.shipping_details.address } : null,
      amount_total: s.amount_total ?? 0,
      amount_tax: s.total_details?.amount_tax ?? 0,
      amount_shipping: s.shipping_cost?.amount_total ?? s.total_details?.amount_shipping ?? 0,
      shipping_method_id: rate?.metadata?.method_id ?? null,
      method_label: label,
      fee_cents: typeof bt?.fee === "number" ? bt.fee : null,
    },
  };
}

/** Cierra una sesión sin pagar (la clienta volvió atrás): Stripe ya no la acepta. */
export async function expireSession(id: string): Promise<void> {
  try { await stripe("POST", `/checkout/sessions/${encodeURIComponent(id)}/expire`); }
  catch (e) { if (!(e instanceof StripeError && e.status === 400)) throw e; } // ya pagada o ya vencida
}

/** Comprueba que la clave funciona (sin mover dinero). */
export async function stripePing(): Promise<{ livemode: boolean }> {
  const b = await stripe<{ livemode: boolean }>("GET", "/balance");
  return { livemode: b.livemode };
}

/** Devuelve dinero de un pago de la web. La clave de idempotencia evita reembolsar dos veces por doble clic. */
export async function refundPayment(paymentIntent: string, amountCents: number, key: string): Promise<{ id: string; status: string }> {
  return stripe<{ id: string; status: string }>("POST", "/refunds", {
    payment_intent: paymentIntent, amount: amountCents, reason: "requested_by_customer",
  }, key);
}
