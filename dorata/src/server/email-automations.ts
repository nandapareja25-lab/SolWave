import "server-only";
import { callSecretRpc } from "@/server/supabase/rpc";
import { publicStorageUrl } from "@/server/supabase/store-repo";
import { formatUSD } from "@/lib/money";
import { EMAIL_FONTS as F } from "@/lib/brand";
import { configuredSiteUrl } from "@/lib/site";
import { C, emailConfigured, esc, layout, sendEmail } from "@/server/email";

/**
 * Correos automáticos (marketing): recordatorio de carrito (2 como máximo) y solicitud de reseña.
 * Salen SOLO si la dueña los enciende en el panel y hay dirección postal comercial; si no, la base los deja
 * "retenidos" y nunca salen después. Sin descuentos, sin urgencia inventada, con baja en un clic.
 */
export type AutoKind = "cart_reminder_1" | "cart_reminder_2" | "review_request";
export type AutoItem = { name: string; variant: string | null; quantity: number; price_cents?: number; image_path: string | null; /** Solo vistas previas del panel: foto ya resuelta. */ image_url?: string | null };
export type AutoAddress = { line1: string; line2?: string | null; city: string; state: string; postal_code: string };
export type AutoMessage = {
  id: string; kind: AutoKind; email: string; locale: "es" | "en"; token: string; items: AutoItem[];
  order: { order_number: number; name: string } | null; review_url: string | null;
  store: { contact_email: string | null; whatsapp: string | null; legal_name: string | null; address: AutoAddress | null };
};

const T = {
  es: {
    c1Subject: "Tus joyas siguen en tu carrito", c1Title: "Las guardamos para ti",
    c1Intro: "Dejaste estas piezas en tu carrito de MAXLO. Si todavía las quieres, puedes retomar tu compra cuando gustes.",
    c2Subject: "¿Te ayudamos con tu pedido?", c2Title: "¿Alguna duda con tus piezas?",
    c2Intro: "Tu carrito sigue guardado. Si tienes preguntas sobre medidas, el oro laminado o el envío, responde este correo y te ayudamos.",
    back: "Volver a mi carrito", priceNote: "Precio actual. El total y la disponibilidad se confirman al pagar.", secure: "Pago seguro con Stripe: tarjeta, Apple Pay o Google Pay.",
    rSubject: "¿Cómo te fue con tus joyas MAXLO?", rTitle: (n: string) => `Hola${n ? `, ${n}` : ""}`,
    rIntro: (o: number) => `Tu pedido <b>#${o}</b> ya llegó. Nos encantaría saber qué te parecieron tus piezas: tu opinión ayuda a otras clientas a elegir.`,
    rCta: "Dejar mi reseña", rHelp: "¿Algo no salió como esperabas? Responde este correo y lo resolvemos.",
    qty: (n: number) => `Cantidad: ${n}`,
    whyCart: "Recibes este correo porque pediste que te recordáramos tu carrito en maxlojewelry.com.",
    whyReview: "Recibes este correo porque compraste en maxlojewelry.com.",
    stop: "Dejar de recibir estos correos",
  },
  en: {
    c1Subject: "Your jewelry is still in your cart", c1Title: "We saved them for you",
    c1Intro: "You left these pieces in your MAXLO cart. If you still want them, you can pick up where you left off anytime.",
    c2Subject: "Can we help with your order?", c2Title: "Any questions about your pieces?",
    c2Intro: "Your cart is still saved. If you have questions about sizing, gold-layered jewelry or shipping, just reply to this email and we’ll help.",
    back: "Back to my cart", priceNote: "Current price. The total and availability are confirmed at checkout.", secure: "Secure checkout with Stripe: card, Apple Pay or Google Pay.",
    rSubject: "How are you enjoying your MAXLO jewelry?", rTitle: (n: string) => `Hi${n ? ` ${n}` : ""}`,
    rIntro: (o: number) => `Your order <b>#${o}</b> has arrived. We’d love to hear what you think of your pieces — your review helps other customers choose.`,
    rCta: "Leave my review", rHelp: "Something not quite right? Reply to this email and we’ll make it right.",
    qty: (n: number) => `Quantity: ${n}`,
    whyCart: "You’re receiving this email because you asked us to remind you about your cart at maxlojewelry.com.",
    whyReview: "You’re receiving this email because you shopped at maxlojewelry.com.",
    stop: "Stop receiving these emails",
  },
};

const site = () => configuredSiteUrl() ?? "https://maxlojewelry.com";
const prefix = (l: "es" | "en") => (l === "en" ? "/en" : "");
export const unsubscribeUrl = (m: Pick<AutoMessage, "token" | "locale">) => `${site()}${prefix(m.locale)}/correos/baja?a=${m.token}`;
export const oneClickUrl = (m: Pick<AutoMessage, "token">) => `${site()}/api/automations/unsubscribe?t=${m.token}`;

function itemRows(m: AutoMessage): string {
  const t = T[m.locale];
  return `<tr><td style="padding:0 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line}">${m.items.map((i) => {
    const img = i.image_url ?? (i.image_path ? publicStorageUrl("product-media", i.image_path) : null);
    return `<tr><td width="84" valign="top" style="padding:12px 12px 12px 0">${img
      ? `<img src="${esc(img)}" width="72" height="72" alt="${esc(i.name)}" style="display:block;width:72px;height:72px;object-fit:cover;border-radius:8px;border:1px solid ${C.line}">`
      : `<div style="width:72px;height:72px;border-radius:8px;background:${C.bg}"></div>`}</td>
<td valign="top" style="padding:12px 0;font-family:${F.text};font-size:14px;line-height:1.45;color:${C.ink};border-bottom:1px solid ${C.line}">
<b>${esc(i.name)}</b>${i.variant ? `<br><span style="color:${C.soft}">${esc(i.variant)}</span>` : ""}<br><span style="color:${C.soft}">${t.qty(i.quantity)}</span></td>
${i.price_cents != null ? `<td valign="top" align="right" style="padding:12px 0;font-family:${F.text};font-size:14px;color:${C.ink};border-bottom:1px solid ${C.line};white-space:nowrap">${formatUSD(i.price_cents * i.quantity)}</td>` : ""}</tr>`;
  }).join("")}</table></td></tr>`;
}
const button = (href: string, label: string) =>
  `<tr><td style="padding:8px 24px 12px"><a href="${esc(href)}" style="display:block;background:${C.ink};color:${C.onInk};text-align:center;text-decoration:none;font-family:${F.text};font-size:15px;font-weight:bold;padding:14px 24px;border-radius:8px">${label}</a></td></tr>`;
const note = (html: string) => `<tr><td style="padding:0 24px 8px;font-family:${F.text};font-size:13px;line-height:1.5;color:${C.soft}">${html}</td></tr>`;

function footer(m: AutoMessage, why: string): string {
  const a = m.store.address;
  const addr = a ? [a.line1, a.line2, `${a.city}, ${a.state} ${a.postal_code}`].filter(Boolean).map((x) => esc(x!)).join(", ") : "";
  return `<br><br>${why}<br><a href="${esc(unsubscribeUrl(m))}" style="color:${C.soft};text-decoration:underline">${T[m.locale].stop}</a>${addr ? `<br>${addr}` : ""}`;
}

/** Arma el correo (función pura: el panel la usa también para la vista previa). */
export function automationEmail(m: AutoMessage): { subject: string; html: string } {
  const t = T[m.locale];
  const ctx = { locale: m.locale, store: { contact_email: m.store.contact_email, whatsapp: m.store.whatsapp, legal_name: m.store.legal_name } };
  if (m.kind === "review_request") {
    const href = `${site()}/api/automations/review?t=${m.token}`;
    return { subject: t.rSubject, html: layout(t.rTitle(m.order?.name ?? ""), t.rIntro(m.order?.order_number ?? 0),
      itemRows(m) + button(href, t.rCta) + note(t.rHelp), ctx, footer(m, t.whyReview)) };
  }
  const first = m.kind === "cart_reminder_1";
  const href = `${site()}${prefix(m.locale)}/carrito/recuperar?t=${m.token}`;
  return { subject: first ? t.c1Subject : t.c2Subject,
    html: layout(first ? t.c1Title : t.c2Title, first ? t.c1Intro : t.c2Intro,
      itemRows(m) + button(href, t.back) + note(`${t.priceNote}<br>${t.secure}`), ctx, footer(m, t.whyCart)) };
}

/**
 * Procesa la cola: programa, toma lo que toca y envía. Lo llama /api/automations/run (cada pocos minutos).
 * Sin Resend configurado, lo que toca queda retenido (no se acumula para enviarse después).
 */
export async function runAutomations(): Promise<{ sent: number; failed: number; held: boolean }> {
  if (!process.env.SUPABASE_SECRET_KEY) return { sent: 0, failed: 0, held: true };
  await callSecretRpc<number>("automations_schedule", {});
  const canSend = emailConfigured();
  const batch = await callSecretRpc<AutoMessage[]>("automations_claim", { p_can_send: canSend, p_limit: 20 });
  let sent = 0, failed = 0;
  for (const m of batch ?? []) {
    const e = automationEmail(m);
    let ok = false, err: string | null = null;
    try {
      ok = await sendEmail(m.email, e.subject, e.html, `auto-${m.id}`, {
        "List-Unsubscribe": `<${oneClickUrl(m)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      });
      if (!ok) err = "send_failed";
    } catch (x) { err = x instanceof Error ? x.message.slice(0, 120) : "unknown"; }
    try { await callSecretRpc("automations_mark", { p_id: m.id, p_ok: ok, p_error: err }); } catch { /* lo recoge el reintento */ }
    if (ok) sent++; else failed++;
  }
  return { sent, failed, held: !canSend };
}
