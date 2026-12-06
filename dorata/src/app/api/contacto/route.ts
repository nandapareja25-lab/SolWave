import { z } from "zod";
import { json, sameOrigin, verifyTurnstile } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { sendStaffNotice, storeContact } from "@/server/email-flows";

const bodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  topic: z.enum(["pedido", "garantia", "cambio", "producto", "privacidad", "otro"]),
  orderNumber: z.string().trim().regex(/^#?\d{1,10}$/).optional().or(z.literal("")),
  message: z.string().trim().min(10).max(2000),
  website: z.string().max(0).optional().or(z.literal("")), // trampa para bots
  turnstileToken: z.string().max(2048).optional(),
});

/** Formulario de contacto: el mensaje queda en la bandeja del panel (Mensajes). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (!(await allowRequest("contact", req))) return json(429, { error: "too_many" });
  let parsed;
  try { parsed = bodySchema.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  if (parsed.data.website) return json(200, { ok: true });
  if (!(await verifyTurnstile(parsed.data.turnstileToken, req.headers.get("cf-connecting-ip")))) return json(400, { error: "challenge" });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json(503, { error: "not_configured" });
  const d = parsed.data;
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/public_submit_contact`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_name: d.name, p_email: d.email, p_topic: d.topic,
      p_order_number: d.orderNumber ? Number(d.orderNumber.replace("#", "")) : null, p_message: d.message }),
    cache: "no-store",
  });
  if (!res.ok) {
    const txt = await res.text();
    if (txt.includes("TOO_MANY")) return json(429, { error: "too_many" });
    console.error("contact_failed", res.status); // sin datos personales en el log
    return json(502, { error: "unavailable" });
  }
  const store = await storeContact();
  if (store) await sendStaffNotice({ kind: "contact", name: d.name, email: d.email, topic: d.topic,
    order_number: d.orderNumber ? Number(d.orderNumber.replace("#", "")) : null, message: d.message }, store);
  return json(200, { ok: true });
}
