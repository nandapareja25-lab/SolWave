import "server-only";
import { callSecretRpc } from "@/server/supabase/rpc";
import { formatUSD } from "@/lib/money";
import { BRAND, EMAIL_FONTS as F } from "@/lib/brand";
import { configuredSiteUrl } from "@/lib/site";

/**
 * Correos de pedido con Resend (API por fetch: funciona en Cloudflare y en Node).
 * Se activan solo con RESEND_API_KEY + EMAIL_FROM (p. ej. "Maxlo <pedidos@tu-dominio.com>") en el servidor.
 * Sin eso, no se envía nada y la venta sigue normal. Un correo que falla NUNCA tumba un pedido.
 */
export const emailConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;

export type OrderEmail = {
  order_number: number; locale?: "es" | "en" | null;
  addons?: { name: string; quantity: number; total_cents: number }[]; email: string | null; name: string | null; subtotal_cents: number; discount_cents: number;
  shipping_cents: number; tax_cents: number; total_cents: number;
  shipping_address: Record<string, string | null> | null;
  items: { name: string; variant: string | null; quantity: number; total_cents: number; warranty_months: number }[];
  shipment: { carrier: string | null; tracking_number: string | null; tracking_url: string | null } | null;
  store: { contact_email: string | null; whatsapp: string | null; legal_name: string | null };
};

/** Textos del correo en el idioma en que se compró (español por defecto). */
const T = {
  es: {
    help: "¿Alguna pregunta? Responde este correo", helpOr: " o escríbenos: ", warranty: "Garantía de color", year: "año", years: "años", months: "meses",
    subtotal: "Subtotal", discount: "Descuento", shipping: "Envío", free: "Gratis", tax: "Impuesto sobre ventas", total: "Total", shipTo: "Enviamos a:",
    confSubject: (n: number) => `Recibimos tu pedido #${n}`, thanks: (name: string) => `¡Gracias${name ? `, ${name}` : ""}!`,
    confIntro: (n: number) => `Tu pago quedó confirmado. Ya estamos preparando tu pedido <b>#${n}</b> y te escribiremos cuando salga, con su número de seguimiento.`,
    track: "Seguir mi pedido", via: (x: string) => `Va con ${x}.`, guide: "guía",
    shipSubject: (n: number) => `Tu pedido #${n} va en camino`, shipTitle: "Tu pedido va en camino", shipIntro: (n: number, info: string) => `Tu pedido <b>#${n}</b> ya salió. ${info}`,
    logoAlt: "Maxlo · Oro laminado 18K", tagline: "Oro laminado 18K",
  },
  en: {
    help: "Questions? Just reply to this email", helpOr: " or reach us: ", warranty: "Color warranty", year: "year", years: "years", months: "months",
    subtotal: "Subtotal", discount: "Discount", shipping: "Shipping", free: "Free", tax: "Sales tax", total: "Total", shipTo: "Shipping to:",
    confSubject: (n: number) => `We received your order #${n}`, thanks: (name: string) => `Thank you${name ? `, ${name}` : ""}!`,
    confIntro: (n: number) => `Your payment is confirmed. We’re already preparing your order <b>#${n}</b> and we’ll email you when it ships, with its tracking number.`,
    track: "Track my order", via: (x: string) => `It’s traveling with ${x}.`, guide: "tracking",
    shipSubject: (n: number) => `Your order #${n} is on its way`, shipTitle: "Your order is on its way", shipIntro: (n: number, info: string) => `Your order <b>#${n}</b> has shipped. ${info}`,
    logoAlt: "Maxlo · 18K gold-layered jewelry", tagline: "18K gold-layered",
  },
};
/** Lo mínimo que necesita el diseño común: idioma y datos de contacto de la tienda. */
export type EmailCtx = { locale?: "es" | "en" | null; store: OrderEmail["store"] };
const tr = (o: EmailCtx) => T[o.locale === "en" ? "en" : "es"];

export const esc = (s: string | null | undefined) => (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const C = { ink: BRAND.black, soft: BRAND.ink3, gold: BRAND.goldText, line: BRAND.line, bg: BRAND.pinkSoft, card: BRAND.white, pink: BRAND.pink, onInk: BRAND.white };

/** Logo oficial (PNG, compatible con todos los lectores de correo). Sin dominio configurado, el nombre en texto. */
function logo(o: EmailCtx): string {
  const site = configuredSiteUrl();
  return site
    ? `<img src="${esc(site)}/brand/maxlo-logo-email.png" width="150" alt="${tr(o).logoAlt}" style="display:inline-block;width:150px;height:auto;border:0">`
    : `<span style="font-family:${F.display};font-weight:600;font-size:26px;color:${C.ink}">Maxlo</span><br><span style="font-family:${F.text};font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:${C.gold}">${tr(o).tagline}</span>`;
}

/** `footer` = líneas extra al pie (p. ej. dirección comercial y baja en los correos automáticos). */
export function layout(title: string, intro: string, body: string, o: EmailCtx, footer = ""): string {
  const help = [o.store.whatsapp && `WhatsApp ${esc(o.store.whatsapp)}`, o.store.contact_email && esc(o.store.contact_email)].filter(Boolean).join(" · ");
  const t = tr(o);
  return `<!doctype html><html lang="${o.locale === "en" ? "en" : "es"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><link href="${F.link}" rel="stylesheet"></head>
<body style="margin:0;background:${C.bg};font-family:${F.text};color:${C.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${C.card};border:1px solid ${C.line};border-radius:20px;overflow:hidden">
<tr><td style="height:6px;background:${C.pink};font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:24px 24px 4px;text-align:center">${logo(o)}</td></tr>
<tr><td style="padding:24px 24px 8px;font-family:${F.display};font-weight:600;font-size:24px;line-height:1.2">${esc(title)}</td></tr>
<tr><td style="padding:0 24px 16px;font-family:${F.text};font-size:15px;line-height:1.55;color:${C.ink}">${intro}</td></tr>
${body}
<tr><td style="padding:20px 24px 28px;font-family:${F.text};font-size:13px;line-height:1.5;color:${C.soft}">
${t.help}${help ? `${t.helpOr}${help}` : ""}.<br>${esc(o.store.legal_name ?? "MAXLO")}${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

export function itemsTable(o: OrderEmail): string {
  const t = tr(o);
  const row = (l: string, r: string, strong = false) =>
    `<tr><td style="padding:4px 0;${strong ? "font-weight:bold;font-size:16px" : ""}">${l}</td><td align="right" style="padding:4px 0;${strong ? "font-weight:bold;font-size:16px" : ""}">${r}</td></tr>`;
  const dur = (m: number) => (m % 12 === 0 ? `${m / 12} ${m === 12 ? t.year : t.years}` : `${m} ${t.months}`);
  const lines = o.items.map((i) => row(`${esc(i.name)}${i.variant ? ` · ${esc(i.variant)}` : ""} × ${i.quantity}`
    + (i.warranty_months > 0 ? `<br><span style="font-size:12px;color:${C.soft}">${t.warranty}: ${dur(i.warranty_months)}</span>` : ""),
    formatUSD(i.total_cents))).join("");
  const extras = (o.addons ?? []).filter((a) => a.quantity > 0).map((a) => row(`${esc(a.name)} × ${a.quantity}`, formatUSD(a.total_cents))).join("");
  return `<tr><td style="padding:0 24px"><table role="presentation" width="100%" style="font-family:${F.text};font-size:14px;color:${C.ink};border-top:1px solid ${C.line};border-bottom:1px solid ${C.line};padding:8px 0">
${lines}${extras}
${row(t.subtotal, formatUSD(o.subtotal_cents + (o.addons ?? []).reduce((s, a) => s + a.total_cents, 0)))}
${o.discount_cents > 0 ? row(t.discount, `−${formatUSD(o.discount_cents)}`) : ""}
${row(t.shipping, o.shipping_cents > 0 ? formatUSD(o.shipping_cents) : t.free)}
${o.tax_cents > 0 ? row(t.tax, formatUSD(o.tax_cents)) : ""}
${row(t.total, formatUSD(o.total_cents), true)}
</table></td></tr>`;
}

export function orderConfirmationEmail(o: OrderEmail) {
  const a = o.shipping_address;
  const addr = a ? [a.name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(", ")].filter(Boolean).map(esc).join("<br>") : "";
  const t = tr(o);
  const body = itemsTable(o) + (addr ? `<tr><td style="padding:16px 24px 0;font-family:${F.text};font-size:14px;line-height:1.5"><b>${t.shipTo}</b><br>${addr}</td></tr>` : "");
  return {
    subject: t.confSubject(o.order_number),
    html: layout(t.thanks(o.name ? o.name.split(" ")[0]! : ""), t.confIntro(o.order_number), body, o),
  };
}

export function orderShippedEmail(o: OrderEmail) {
  const s = o.shipment; const t = tr(o);
  const track = s?.tracking_url
    ? `<tr><td style="padding:0 24px 8px"><a href="${esc(s.tracking_url)}" style="display:inline-block;background:${C.pink};color:${C.ink};text-decoration:none;font-family:${F.text};font-size:15px;font-weight:bold;padding:14px 24px;border-radius:8px">${t.track}</a></td></tr>`
    : "";
  const info = s && (s.carrier || s.tracking_number) ? t.via(esc([s.carrier, s.tracking_number && `${t.guide} ${s.tracking_number}`].filter(Boolean).join(", "))) : "";
  return {
    subject: t.shipSubject(o.order_number),
    html: layout(t.shipTitle, t.shipIntro(o.order_number, info), track + itemsTable(o), o),
  };
}

/** Envía por Resend. Devuelve true si se aceptó. */
export async function sendEmail(to: string, subject: string, html: string, idempotencyKey?: string, headers?: Record<string, string>): Promise<boolean> {
  if (!emailConfigured()) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html,
      ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}), ...(headers ? { headers } : {}) }),
  });
  if (!res.ok) console.error("email_failed", res.status);
  return res.ok;
}

/** Correo de un pedido (confirmación o envío). Nunca lanza error: el pedido ya está guardado. */
export async function sendOrderEmail(orderId: string, kind: "confirmation" | "shipped"): Promise<void> {
  if (!emailConfigured()) return;
  try {
    const o = await callSecretRpc<OrderEmail | null>("order_email_data", { p_order: orderId });
    if (!o?.email) return;
    const m = kind === "confirmation" ? orderConfirmationEmail(o) : orderShippedEmail(o);
    await sendEmail(o.email, m.subject, m.html, `${kind}-${orderId}`);
  } catch (e) {
    console.error("order_email_failed", kind, e instanceof Error ? e.message.slice(0, 120) : "unknown");
  }
}
