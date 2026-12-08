"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { stripe, stripeConfigured, StripeError } from "@/server/stripe";
import { parseDollarsToCents } from "@/lib/pricing";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string): ActionResult => ({ ok: false, message });
const done = (message: string): ActionResult => ({ ok: true, message });
const refresh = () => revalidatePath("/admin/finanzas", "layout");
const ERR: Record<string, string> = {
  ALREADY_FILED: "Ese trimestre ya tiene una declaración anotada.",
  ALREADY_PAID: "Esa declaración ya tiene un pago anotado.",
  INVALID_DATE: "La fecha no puede ser futura.",
  INVALID_PERIOD: "Elige un trimestre válido.",
  INVALID_AMOUNT: "Revisa el monto.",
  INVALID_SOURCE: "Elige de dónde salió el dinero.",
  FORBIDDEN: "Tu rol no permite esta acción.",
};
const msg = (e: { message: string }) => { const k = Object.keys(ERR).find((c) => e.message.includes(c)); return k ? ERR[k]! : "No se pudo guardar. Inténtalo de nuevo."; };
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escribe la fecha.");

/** Anota que la dueña YA presentó la declaración en el portal de NJ (la app nunca la presenta sola). */
export async function recordFiling(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = z.object({ year: z.coerce.number().int(), quarter: z.coerce.number().int().min(1).max(4), filed_on: date,
    confirmation: z.string().trim().max(80), notes: z.string().trim().max(500) }).safeParse(Object.fromEntries(form));
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.");
  const { error } = await auth.sb.rpc("admin_sales_tax_record_filing", { p_year: d.data.year, p_quarter: d.data.quarter,
    p_filed_on: d.data.filed_on, p_confirmation: d.data.confirmation, p_notes: d.data.notes });
  if (error) return fail(msg(error));
  refresh(); return done("Declaración anotada. Las ventas del trimestre quedaron como declaradas.");
}

/** Anota el pago al estado: baja la deuda de impuesto en la contabilidad (una sola vez). */
export async function recordPayment(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = z.object({ filing_id: z.string().uuid(), paid_on: date, paid_from: z.enum(["bank", "owner", "card"]) }).safeParse(Object.fromEntries(form));
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.");
  const amount = parseDollarsToCents(String(form.get("amount") ?? ""));
  if (amount == null || amount < 0) return fail("Escribe el monto pagado, por ejemplo 12.50.");
  const { error } = await auth.sb.rpc("admin_sales_tax_record_payment", { p_filing: d.data.filing_id, p_amount_cents: amount, p_paid_on: d.data.paid_on, p_paid_from: d.data.paid_from });
  if (error) return fail(msg(error));
  refresh(); return done("Pago anotado en la contabilidad.");
}

/** Porcentajes de reserva y de estimación. Vacío = sin definir (no se inventa ninguno). */
export async function saveIncomeTaxSettings(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const pct = (k: string, max: number) => {
    const t = String(form.get(k) ?? "").trim().replace(",", ".").replace("%", "");
    if (t === "") return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : Number.NaN;
  };
  const reserve = pct("reserve", 60), federal = pct("federal", 40), state = pct("state", 15);
  if ([reserve, federal, state].some((n) => Number.isNaN(n))) return fail("Usa porcentajes entre 0 y 60 (federal hasta 40, estatal hasta 15).");
  const { error } = await auth.sb.rpc("admin_set_income_tax_settings", { p_reserve: reserve, p_federal: federal, p_state: state });
  if (error) return fail(msg(error));
  refresh(); return done("Guardado.");
}

type BalanceTxn = { id: string; amount: number; created: number; description: string | null; type: string };

/** Trae de Stripe las comisiones reales de Stripe Tax y las registra una sola vez cada una. */
export async function importStripeTaxFees(): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!stripeConfigured()) return fail("Stripe no está conectado.");
  let list: BalanceTxn[];
  try {
    const r = await stripe<{ data: BalanceTxn[] }>("GET", "/balance_transactions", { type: "tax_fee", limit: 100 });
    list = r.data;
  } catch (e) {
    return fail(e instanceof StripeError && e.status === 403 ? "La clave de Stripe no tiene permiso para leer el saldo." : "Stripe no respondió. Inténtalo en un momento.");
  }
  let added = 0;
  for (const t of list) {
    if (t.amount === 0) continue;
    const day = new Date(t.created * 1000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    // En Stripe la comisión resta del saldo (monto negativo); aquí se registra como gasto positivo.
    const { data, error } = await auth.sb.rpc("admin_import_stripe_fee", { p_txn: t.id, p_amount: -t.amount, p_date: day, p_description: t.description ?? "Comisión de Stripe Tax" });
    if (error) return fail(msg(error));
    if (data) added++;
  }
  refresh();
  return done(list.length === 0 ? "Stripe todavía no tiene comisiones por calcular impuestos (empiezan cuando se cobre el impuesto)." :
    added === 0 ? "No hay comisiones nuevas: todas ya estaban registradas." : `Se registraron ${added} ${added === 1 ? "comisión" : "comisiones"} de Stripe por calcular impuestos.`);
}
