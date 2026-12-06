import "server-only";
import { callSecretRpc } from "@/server/supabase/rpc";
import { formatUSD } from "@/lib/money";
import { EMAIL_FONTS as F } from "@/lib/brand";
import { configuredSiteUrl } from "@/lib/site";
import { C, emailConfigured, esc, layout, sendEmail, type EmailCtx, type OrderEmail } from "@/server/email";

/**
 * Correos de posventa con el MISMO diseño MAXLO que la confirmación (logo, barra rosa, tarjeta blanca, Shantell/Nunito).
 * Cada plantilla es una función pura (datos → asunto + HTML) para poder previsualizarla en el panel con datos ficticios.
 * El envío solo ocurre con Resend configurado; un correo que falla nunca deshace la acción del panel ni de la clienta.
 */

type Store = OrderEmail["store"];
export type ReturnEmail = {
  number: number; kind: "exchange" | "return"; cause: "change_of_mind" | "store_error" | "defective"; status: string; reason: string;
  decision_notes: string | null; ship_by: string | null; inspection_result: "accepted" | "rejected" | null; inspection_notes: string | null;
  refund_due_on: string | null; customer_pays_return: boolean; order_number: number; locale: "es" | "en" | null;
  email: string | null; name: string | null; item: string | null; refund_cents: number | null; return_address: string | null; store: Store;
};
export type ClaimEmail = {
  number: number; status: string; reason: string; description: string; decision_notes: string | null; resolution: string | null;
  order_number: number; locale: "es" | "en" | null; email: string | null; name: string | null; item: string | null; store: Store;
};

const L = (c: EmailCtx) => (c.locale === "en" ? "en" : "es");
const first = (n: string | null) => (n ? n.trim().split(/\s+/)[0] ?? "" : "");
const day = (iso: string | null, lang: "es" | "en") =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-US" : "es-US", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) : "";

/* ---------- piezas del diseño ---------- */
const p = (html: string) => `<tr><td style="padding:0 24px 12px;font-family:${F.text};font-size:15px;line-height:1.55;color:${C.ink}">${html}</td></tr>`;
const box = (html: string) =>
  `<tr><td style="padding:4px 24px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};border-radius:16px"><tr><td style="padding:16px;font-family:${F.text};font-size:14px;line-height:1.55;color:${C.ink}">${html}</td></tr></table></td></tr>`;
const steps = (items: string[]) =>
  `<tr><td style="padding:0 24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-family:${F.text};font-size:14px;line-height:1.5;color:${C.ink}">${items
    .map((s, i) => `<tr><td valign="top" width="28" style="padding:4px 0"><span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:999px;background:${C.pink};text-align:center;font-size:12px;font-weight:bold">${i + 1}</span></td><td style="padding:4px 0">${s}</td></tr>`)
    .join("")}</table></td></tr>`;
const button = (href: string, label: string) =>
  `<tr><td style="padding:4px 24px 12px"><a href="${esc(href)}" style="display:inline-block;background:${C.pink};color:${C.ink};text-decoration:none;font-family:${F.text};font-size:15px;font-weight:bold;padding:14px 24px;border-radius:8px">${label}</a></td></tr>`;
const myOrder = (c: EmailCtx, n: number) => {
  const site = configuredSiteUrl();
  return site ? `${site}${L(c) === "en" ? "/en" : ""}/mi-pedido?n=${n}` : null;
};

/* ---------- Cambios y devoluciones ---------- */
const RT = {
  es: {
    kind: (k: ReturnEmail["kind"]) => (k === "exchange" ? "cambio" : "devolución"),
    receivedSubject: (n: number) => `Recibimos tu solicitud #${n}`, receivedTitle: (name: string) => `Hola${name ? `, ${name}` : ""}`,
    receivedIntro: (k: string, item: string) => `Recibimos tu solicitud de ${k}${item ? ` de <b>${esc(item)}</b>` : ""}. La revisamos y te respondemos por este medio.`,
    receivedNext: ["Revisamos que esté dentro de los 14 días desde la entrega.", "Te escribimos con la aprobación y los pasos para enviarla.", "Si es un defecto o un error nuestro, MAXLO organiza y paga el envío."],
    approvedSubject: (n: number) => `Tu solicitud #${n} fue aprobada`, approvedTitle: "Solicitud aprobada",
    approvedIntro: (k: string, steps: boolean) => `Aprobamos tu ${k}.${steps ? " Estos son los pasos:" : ""}`,
    payStepsDate: (d: string) => `Envíala a más tardar el <b>${d}</b> (7 días desde hoy).`,
    paySteps: ["Empácala sin usar, con su empaque original y, si es un set, completo.", "Envíala con número de seguimiento. El envío de una devolución voluntaria corre por tu cuenta.", "Escribe el número de seguimiento en Mi pedido para que sepamos que va en camino."],
    address: "Dirección para el envío", addressLater: "Te enviaremos la dirección de envío en un correo aparte.",
    ourCost: "Como es un defecto o un error nuestro, <b>nosotras organizamos y pagamos el envío</b>. Te escribiremos con la etiqueta o las instrucciones.",
    inspect: "Al recibirla la revisamos en un máximo de 3 días hábiles y te contamos el resultado.",
    rejectedSubject: (n: number) => `Sobre tu solicitud #${n}`, rejectedTitle: "No pudimos aprobar tu solicitud",
    rejectedIntro: (k: string) => `Revisamos tu solicitud de ${k} y esta vez no podemos aprobarla.`, reason: "Motivo",
    inspOkSubject: (n: number) => `Revisamos tu pieza · solicitud #${n}`, inspOkTitle: "Tu pieza llegó bien",
    inspOkReturn: (d: string) => `La revisamos y todo está en orden. Procesaremos tu reembolso a más tardar el <b>${d}</b>.`,
    inspOkExchange: "La revisamos y todo está en orden. Preparamos tu cambio y te avisamos cuando salga.",
    inspNoTitle: "Resultado de la revisión", inspNo: "Revisamos la pieza que nos enviaste y no cumple las condiciones de la política de cambios y devoluciones.",
    inspNoNext: "Respóndenos este correo y acordamos el siguiente paso.",
    view: "Ver mi pedido",
  },
  en: {
    kind: (k: ReturnEmail["kind"]) => (k === "exchange" ? "exchange" : "return"),
    receivedSubject: (n: number) => `We received your request #${n}`, receivedTitle: (name: string) => `Hi${name ? ` ${name}` : ""}`,
    receivedIntro: (k: string, item: string) => `We received your ${k} request${item ? ` for <b>${esc(item)}</b>` : ""}. We’ll review it and reply by email.`,
    receivedNext: ["We check that it’s within 14 days of delivery.", "We email you the approval and how to send it.", "If it’s a defect or our mistake, MAXLO arranges and pays for shipping."],
    approvedSubject: (n: number) => `Your request #${n} was approved`, approvedTitle: "Request approved",
    approvedIntro: (k: string, steps: boolean) => `We approved your ${k}.${steps ? " Here’s what to do:" : ""}`,
    payStepsDate: (d: string) => `Ship it by <b>${d}</b> (7 days from today).`,
    paySteps: ["Pack it unworn, in its original packaging and, for sets, complete.", "Ship it with tracking. Return shipping for voluntary returns is on you.", "Add the tracking number in My order so we know it’s on its way."],
    address: "Ship to", addressLater: "We’ll email you the shipping address separately.",
    ourCost: "Since it’s a defect or our mistake, <b>we arrange and pay for shipping</b>. We’ll email you the label or instructions.",
    inspect: "Once it arrives, we inspect it within 3 business days and let you know.",
    rejectedSubject: (n: number) => `About your request #${n}`, rejectedTitle: "We couldn’t approve your request",
    rejectedIntro: (k: string) => `We reviewed your ${k} request and can’t approve it this time.`, reason: "Reason",
    inspOkSubject: (n: number) => `We inspected your piece · request #${n}`, inspOkTitle: "Your piece arrived safely",
    inspOkReturn: (d: string) => `We inspected it and everything checks out. We’ll process your refund by <b>${d}</b>.`,
    inspOkExchange: "We inspected it and everything checks out. We’re preparing your exchange and will let you know when it ships.",
    inspNoTitle: "Inspection result", inspNo: "We inspected the piece you sent and it doesn’t meet the conditions of our exchange and return policy.",
    inspNoNext: "Reply to this email and we’ll agree on the next step.",
    view: "View my order",
  },
};

export type ReturnTemplate = "received" | "approved" | "rejected" | "inspection";
export function returnEmail(kind: ReturnTemplate, d: ReturnEmail) {
  const lang = L(d); const t = RT[lang]; const k = t.kind(d.kind);
  const link = myOrder(d, d.order_number);
  const cta = link ? button(link, t.view) : "";
  if (kind === "received") {
    return { subject: t.receivedSubject(d.number), html: layout(t.receivedTitle(first(d.name)), t.receivedIntro(k, d.item ?? ""), steps(t.receivedNext) + cta, d) };
  }
  if (kind === "approved") {
    const body = d.customer_pays_return
      ? steps([t.payStepsDate(day(d.ship_by, lang)), ...t.paySteps])
        + (d.return_address ? box(`<b>${t.address}</b><br>${esc(d.return_address).replace(/\n/g, "<br>")}`) : box(t.addressLater))
      : p(t.ourCost);
    return { subject: t.approvedSubject(d.number), html: layout(t.approvedTitle, t.approvedIntro(k, !!d.customer_pays_return), body + p(t.inspect) + cta, d) };
  }
  if (kind === "rejected") {
    return { subject: t.rejectedSubject(d.number), html: layout(t.rejectedTitle, t.rejectedIntro(k), box(`<b>${t.reason}:</b> ${esc(d.decision_notes)}`) + cta, d) };
  }
  if (d.inspection_result === "accepted") {
    return { subject: t.inspOkSubject(d.number), html: layout(t.inspOkTitle, d.kind === "return" ? t.inspOkReturn(day(d.refund_due_on, lang)) : t.inspOkExchange, cta, d) };
  }
  return { subject: t.inspOkSubject(d.number), html: layout(t.inspNoTitle, t.inspNo, (d.inspection_notes ? box(esc(d.inspection_notes)) : "") + p(t.inspNoNext), d) };
}

/* ---------- Reembolso ---------- */
const RF = {
  es: { subject: (n: number) => `Reembolso de tu pedido #${n}`, title: "Tu reembolso está en camino",
    intro: (a: string, n: number) => `Procesamos un reembolso de <b>${a}</b> de tu pedido <b>#${n}</b>.`,
    note: "Vuelve al mismo medio con el que pagaste. Según tu banco, puede tardar unos días en verse en tu estado de cuenta." },
  en: { subject: (n: number) => `Refund for your order #${n}`, title: "Your refund is on its way",
    intro: (a: string, n: number) => `We processed a refund of <b>${a}</b> for your order <b>#${n}</b>.`,
    note: "It goes back to the payment method you used. Depending on your bank, it may take a few days to show on your statement." },
};
export function refundEmail(o: OrderEmail, amountCents: number) {
  const t = RF[L(o)];
  return { subject: t.subject(o.order_number), html: layout(t.title, t.intro(formatUSD(amountCents), o.order_number), p(t.note), o) };
}

/* ---------- Recogida local: recordatorio (se guarda 14 días) ---------- */
const PK = {
  es: { subject: (n: number) => `Tu pedido #${n} te espera`, title: (name: string) => `${name ? `${name}, tu` : "Tu"} pedido te espera`,
    intro: (n: number) => `Tu pedido <b>#${n}</b> está listo para recoger.`,
    hold: (d: string) => `Lo guardamos hasta el <b>${d}</b>. Si no lo recoges para esa fecha, cancelaremos el pedido y te reembolsaremos.`,
    coord: "Respóndenos este correo o escríbenos por WhatsApp para acordar el día y la hora." },
  en: { subject: (n: number) => `Your order #${n} is waiting for you`, title: (name: string) => `${name ? `${name}, your` : "Your"} order is waiting`,
    intro: (n: number) => `Your order <b>#${n}</b> is ready for pickup.`,
    hold: (d: string) => `We’ll hold it until <b>${d}</b>. If it isn’t picked up by then, we’ll cancel the order and refund you.`,
    coord: "Reply to this email or message us on WhatsApp to set a day and time." },
};
export function pickupReminderEmail(o: OrderEmail, holdUntil: string) {
  const lang = L(o); const t = PK[lang];
  return { subject: t.subject(o.order_number), html: layout(t.title(first(o.name)), t.intro(o.order_number), box(t.hold(day(holdUntil, lang))) + p(t.coord), o) };
}

/* ---------- Garantía ---------- */
const WT = {
  es: {
    receivedSubject: (n: number) => `Recibimos tu reclamo de garantía #${n}`, receivedTitle: (name: string) => `Hola${name ? `, ${name}` : ""}`,
    receivedIntro: (item: string) => `Recibimos tu reclamo${item ? ` sobre <b>${esc(item)}</b>` : ""}. Lo revisamos con cuidado.`,
    next: ["Te respondemos en un máximo de 2 días hábiles.", "Si necesitamos la pieza, te diremos cómo enviarla.", "Una vez la recibimos, lo resolvemos en un máximo de 15 días hábiles."],
    approvedSubject: (n: number) => `Aprobamos tu reclamo #${n}`, approvedTitle: "Tu reclamo fue aprobado",
    approvedIntro: "Revisamos tu reclamo y está cubierto por la garantía MAXLO. Te escribiremos con los siguientes pasos.",
    rejectedSubject: (n: number) => `Sobre tu reclamo #${n}`, rejectedTitle: "Resultado de tu reclamo",
    rejectedIntro: "Revisamos tu reclamo con cuidado y esta vez no está cubierto por la garantía.",
    resolvedSubject: (n: number) => `Tu reclamo #${n} quedó resuelto`, resolvedTitle: "Reclamo resuelto",
    resolvedIntro: (r: string) => `Tu reclamo quedó resuelto: <b>${r}</b>.`,
    resolution: { replacement: "reposición de la pieza", repair: "reparación", refund: "reembolso", none: "sin cambio" } as Record<string, string>,
    notes: "Detalle", view: "Ver mi pedido",
  },
  en: {
    receivedSubject: (n: number) => `We received your warranty claim #${n}`, receivedTitle: (name: string) => `Hi${name ? ` ${name}` : ""}`,
    receivedIntro: (item: string) => `We received your claim${item ? ` about <b>${esc(item)}</b>` : ""}. We’re reviewing it carefully.`,
    next: ["We reply within 2 business days.", "If we need the piece, we’ll tell you how to send it.", "Once it arrives, we resolve it within 15 business days."],
    approvedSubject: (n: number) => `Your claim #${n} was approved`, approvedTitle: "Your claim was approved",
    approvedIntro: "We reviewed your claim and it’s covered by the MAXLO warranty. We’ll email you the next steps.",
    rejectedSubject: (n: number) => `About your claim #${n}`, rejectedTitle: "Your claim result",
    rejectedIntro: "We reviewed your claim carefully and this time it isn’t covered by the warranty.",
    resolvedSubject: (n: number) => `Your claim #${n} is resolved`, resolvedTitle: "Claim resolved",
    resolvedIntro: (r: string) => `Your claim is resolved: <b>${r}</b>.`,
    resolution: { replacement: "replacement piece", repair: "repair", refund: "refund", none: "no change" } as Record<string, string>,
    notes: "Details", view: "View my order",
  },
};
export type ClaimTemplate = "received" | "approved" | "rejected" | "resolved";
export function claimEmail(kind: ClaimTemplate, d: ClaimEmail) {
  const t = WT[L(d)];
  const link = myOrder(d, d.order_number);
  const cta = link ? button(link, t.view) : "";
  const notes = d.decision_notes ? box(`<b>${t.notes}:</b> ${esc(d.decision_notes)}`) : "";
  if (kind === "received") return { subject: t.receivedSubject(d.number), html: layout(t.receivedTitle(first(d.name)), t.receivedIntro(d.item ?? ""), steps(t.next) + cta, d) };
  if (kind === "approved") return { subject: t.approvedSubject(d.number), html: layout(t.approvedTitle, t.approvedIntro, notes + cta, d) };
  if (kind === "rejected") return { subject: t.rejectedSubject(d.number), html: layout(t.rejectedTitle, t.rejectedIntro, notes + cta, d) };
  return { subject: t.resolvedSubject(d.number), html: layout(t.resolvedTitle, t.resolvedIntro(t.resolution[d.resolution ?? "none"] ?? ""), notes + cta, d) };
}

/* ---------- Avisos internos al equipo (siempre en español) ---------- */
export type StaffNotice =
  | { kind: "return"; number: number; order_number: number; detail: string }
  | { kind: "claim"; number: number; order_number: number; detail: string }
  | { kind: "contact"; name: string; email: string; topic: string; order_number: number | null; message: string };

/** Buzones del equipo, en el mismo dominio que el correo de contacto (hola@ → pedidos@ / garantias@). */
export function staffInbox(store: Store, kind: StaffNotice["kind"]): string | null {
  const domain = store.contact_email?.split("@")[1];
  if (!domain) return null;
  return kind === "return" ? `pedidos@${domain}` : kind === "claim" ? `garantias@${domain}` : store.contact_email;
}

export function staffNoticeEmail(n: StaffNotice, store: Store) {
  const ctx: EmailCtx = { locale: "es", store };
  const site = configuredSiteUrl();
  const admin = (path: string) => (site ? button(`${site}${path}`, "Abrir en el panel") : "");
  if (n.kind === "return") {
    return { subject: `Nueva solicitud de cambio/devolución #${n.number} · pedido #${n.order_number}`,
      html: layout("Nueva solicitud desde Mi pedido", `La clienta pidió un cambio o devolución del pedido <b>#${n.order_number}</b>.`, box(esc(n.detail)) + admin("/admin/pedidos"), ctx) };
  }
  if (n.kind === "claim") {
    return { subject: `Nuevo reclamo de garantía #${n.number} · pedido #${n.order_number}`,
      html: layout("Nuevo reclamo de garantía", `Plazo para responder: 2 días hábiles. Pedido <b>#${n.order_number}</b>.`, box(esc(n.detail)) + admin("/admin/garantias"), ctx) };
  }
  return { subject: `Mensaje de contacto · ${n.topic}${n.order_number ? ` · pedido #${n.order_number}` : ""}`,
    html: layout("Nuevo mensaje de contacto", `De <b>${esc(n.name)}</b> (${esc(n.email)}). Respóndele desde tu correo.`, box(esc(n.message).replace(/\n/g, "<br>")) + admin("/admin/mensajes"), ctx) };
}

/* ---------- Envío (nunca lanza error) ---------- */
async function safe(label: string, fn: () => Promise<void>) {
  if (!emailConfigured()) return;
  try { await fn(); } catch (e) { console.error("email_failed", label, e instanceof Error ? e.message.slice(0, 120) : "unknown"); }
}

export const sendReturnEmail = (id: string, kind: ReturnTemplate) => safe(`return-${kind}`, async () => {
  const d = await callSecretRpc<ReturnEmail | null>("return_email_data", { p_id: id });
  if (!d?.email) return;
  const m = returnEmail(kind, d);
  await sendEmail(d.email, m.subject, m.html, `return-${kind}-${id}-${d.status}`);
});

export const sendClaimEmail = (id: string, kind: ClaimTemplate) => safe(`claim-${kind}`, async () => {
  const d = await callSecretRpc<ClaimEmail | null>("claim_email_data", { p_id: id });
  if (!d?.email) return;
  const m = claimEmail(kind, d);
  await sendEmail(d.email, m.subject, m.html, `claim-${kind}-${id}`);
});

export const sendRefundEmail = (orderId: string, amountCents: number, key: string) => safe("refund", async () => {
  const o = await callSecretRpc<OrderEmail | null>("order_email_data", { p_order: orderId });
  if (!o?.email) return;
  const m = refundEmail(o, amountCents);
  await sendEmail(o.email, m.subject, m.html, `refund-${key}`);
});

export const sendPickupReminder = (orderId: string, holdUntil: string) => safe("pickup", async () => {
  const o = await callSecretRpc<OrderEmail | null>("order_email_data", { p_order: orderId });
  if (!o?.email) return;
  const m = pickupReminderEmail(o, holdUntil);
  await sendEmail(o.email, m.subject, m.html, `pickup-${orderId}-${new Date().toISOString().slice(0, 10)}`);
});

export const sendStaffNotice = (n: StaffNotice, store: Store) => safe(`staff-${n.kind}`, async () => {
  const to = staffInbox(store, n.kind);
  if (!to) return;
  const m = staffNoticeEmail(n, store);
  await sendEmail(to, m.subject, m.html);
});

/** Contacto de la tienda para avisos internos (sin datos de la clienta). */
export async function storeContact(): Promise<Store | null> {
  try { return (await callSecretRpc<{ store: Store } | null>("store_email_contact", {}))?.store ?? null; } catch { return null; }
}
