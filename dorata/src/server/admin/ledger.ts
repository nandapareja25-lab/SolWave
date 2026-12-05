import type { SupabaseClient } from "@supabase/supabase-js";
import type { LedgerRow } from "@/lib/ledger";

const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));
const CHANNEL: Record<string, string> = { web: "Tienda web", instagram: "Instagram", whatsapp: "WhatsApp", tiktok: "TikTok", in_person: "En persona" };

/** Movimientos de caja del mes [from, to) (fechas AAAA-MM-DD, hora de New York). Lee con la sesión de la administradora (RLS). */
export async function loadLedger(sb: SupabaseClient, from: string, to: string): Promise<{ rows: LedgerRow[]; error: boolean }> {
  const tsFrom = `${from}T00:00:00-05:00`, tsTo = `${to}T00:00:00-05:00`;
  const [o, p, r, e, c] = await Promise.all([
    sb.from("orders").select("order_number,channel,total_cents,tax_cents,shipping_cents,discount_code,paid_at,payment_method_label")
      .not("paid_at", "is", null).gte("paid_at", tsFrom).lt("paid_at", tsTo).order("paid_at"),
    sb.from("payments").select("fee_cents,created_at,orders(order_number)").gt("fee_cents", 0).gte("created_at", tsFrom).lt("created_at", tsTo),
    sb.from("refunds").select("amount_cents,reason,created_at,orders(order_number)").gte("created_at", tsFrom).lt("created_at", tsTo),
    sb.from("expenses").select("incurred_on,description,amount_usd_cents,supplier,reference,expense_categories(name)").is("voided_at", null)
      .gte("incurred_on", from).lt("incurred_on", to),
    sb.from("purchases").select("reference,purchased_at,currency,fx_cop_per_usd,invoice_total,suppliers(name)").eq("status", "confirmed")
      .gte("purchased_at", from).lt("purchased_at", to),
  ]);
  const error = !!(o.error || p.error || r.error || e.error || c.error);
  if (error) console.error("ledger_failed", o.error?.code, p.error?.code, r.error?.code, e.error?.code, c.error?.code);
  type One<T> = T | T[] | null; const one = <T,>(x: One<T>) => (Array.isArray(x) ? x[0] : x) ?? null;
  const rows: LedgerRow[] = [];
  for (const x of o.data ?? []) rows.push({ date: day(x.paid_at as string), kind: "venta", reference: `#${x.order_number}`,
    description: `${CHANNEL[x.channel as string] ?? x.channel}${x.payment_method_label ? ` · ${x.payment_method_label}` : ""}${x.discount_code ? ` · código ${x.discount_code}` : ""}`,
    amountCents: x.total_cents as number, taxCents: (x.tax_cents as number) || 0, shippingCents: (x.shipping_cents as number) || 0 });
  for (const x of p.data ?? []) rows.push({ date: day(x.created_at as string), kind: "comision", reference: `#${one(x.orders as One<{ order_number: number }>)?.order_number ?? "—"}`,
    description: "Comisión del procesador de pago", amountCents: -(x.fee_cents as number) });
  for (const x of r.data ?? []) rows.push({ date: day(x.created_at as string), kind: "reembolso", reference: `#${one(x.orders as One<{ order_number: number }>)?.order_number ?? "—"}`,
    description: (x.reason as string) ?? "Reembolso", amountCents: -(x.amount_cents as number) });
  for (const x of e.data ?? []) rows.push({ date: x.incurred_on as string, kind: "gasto", reference: (x.reference as string) ?? "",
    description: [one(x.expense_categories as One<{ name: string }>)?.name, x.description, x.supplier].filter(Boolean).join(" · "), amountCents: -(x.amount_usd_cents as number) });
  for (const x of c.data ?? []) {
    const total = Number(x.invoice_total ?? 0), fx = Number(x.fx_cop_per_usd ?? 0);
    const cents = x.currency === "USD" ? Math.round(total * 100) : fx > 0 ? Math.round((total / fx) * 100) : null;
    rows.push({ date: x.purchased_at as string, kind: "compra", reference: (x.reference as string) ?? "",
      description: `${one(x.suppliers as One<{ name: string }>)?.name ?? "Proveedor"} · ${total.toLocaleString("en-US")} ${x.currency}`,
      amountCents: cents === null ? 0 : -cents, note: cents === null ? "sin_tasa" : undefined });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  return { rows, error };
}
