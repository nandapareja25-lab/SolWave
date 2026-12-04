"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { financeError } from "@/server/admin/finance";
import { FX_MAX, FX_MIN, parseFxRate } from "@/lib/cop";
import { PAYMENT_METHODS, RECEIPT_PATH } from "@/lib/expenses";

export type ExpenseResult = { ok: boolean; message: string; duplicate?: boolean } | null;
const fail = (message: string): ExpenseResult => ({ ok: false, message });
const refresh = () => revalidatePath("/admin/finanzas", "layout");
const uuid = z.string().uuid();

/** "68.000" (pesos) o "45,50" / "45.50" (dólares) → número; "" → null. */
function amount(raw: string, cop: boolean): number | null {
  let t = raw.trim().replace(/[$\s]/g, "");
  if (!t) return null;
  t = cop ? t.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".") : t.replace(",", ".");
  return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}
const text = (v: FormDataEntryValue | null) => { const t = String(v ?? "").trim(); return t ? t : null; };
const shortDate = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

/** Registrar un gasto operativo. Avisa si parece ya registrado en Compras o como otro gasto. */
export async function saveExpense(_p: ExpenseResult, form: FormData): Promise<ExpenseResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({
    incurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    category_id: uuid,
    description: z.string().trim().min(2).max(200),
    currency: z.enum(["USD", "COP"]),
  }).safeParse({ incurred_on: form.get("incurred_on"), category_id: form.get("category_id"), description: form.get("description"), currency: form.get("currency") });
  if (!s.success) return fail("Revisa la fecha, la categoría y la descripción (mínimo 2 letras).");
  const today = new Date().toISOString().slice(0, 10);
  if (s.data.incurred_on > today) return fail("La fecha no puede ser futura.");
  const cop = s.data.currency === "COP";
  const amt = amount(String(form.get("amount") ?? ""), cop);
  if (amt === null || Number.isNaN(amt) || amt <= 0) return fail(cop ? "Escribe el valor en pesos, por ejemplo 68.000." : "Escribe el valor en dólares, por ejemplo 45.50.");
  let fx: number | null = null;
  if (cop) {
    fx = parseFxRate(String(form.get("fx") ?? ""));
    if (fx === null) return fail("Escribe la tasa del día de este gasto (pesos por dólar), por ejemplo 3.400.");
    if (Number.isNaN(fx) || fx < FX_MIN || fx > FX_MAX) return fail(`La tasa debe estar entre ${FX_MIN.toLocaleString("es-CO")} y ${FX_MAX.toLocaleString("es-CO")} pesos por dólar.`);
  }
  const method = text(form.get("payment_method"));
  if (method && !(PAYMENT_METHODS as readonly string[]).includes(method)) return fail("Elige un método de pago de la lista.");
  const receipt = text(form.get("receipt_path"));
  if (receipt && !RECEIPT_PATH.test(receipt)) return fail("No se pudo adjuntar el comprobante. Vuelve a elegir el archivo.");
  const campaign = text(form.get("campaign_id"));
  if (campaign && !uuid.safeParse(campaign).success) return fail("Elige una campaña de la lista.");
  const reference = text(form.get("reference"))?.slice(0, 60) ?? null;

  const { data: cat } = await auth.sb.from("expense_categories").select("code").eq("id", s.data.category_id).maybeSingle();
  if (!cat) return fail("Elige una categoría de la lista.");
  const usd = cop ? Math.round((amt / (fx as number)) * 100) / 100 : amt;

  // Anti doble conteo.
  if (form.get("not_duplicate") !== "1") {
    const { data: dups, error: dErr } = await auth.sb.rpc("admin_expense_duplicates", { p_date: s.data.incurred_on, p_amount_usd: usd, p_reference: reference });
    if (dErr) return fail(financeError(dErr.message));
    const list = (dups ?? []) as { source: string; label: string; on_date: string; amount_usd: number; same_reference: boolean }[];
    const exact = list.find((d) => d.same_reference && d.source === "purchase");
    if (exact) return fail(`La factura ${exact.label} ya está en Compras (${shortDate(exact.on_date)}, US$${Number(exact.amount_usd).toFixed(2)}). No la registres otra vez como gasto.`);
    const d = list[0];
    if (d) {
      const where = d.source === "purchase" ? `la compra ${d.label}` : `el gasto “${d.label}”`;
      return { ok: false, duplicate: true, message: `Parece repetido: ${where} del ${shortDate(d.on_date)} también es de US$${Number(d.amount_usd).toFixed(2)}. Si es otro gasto, marca “Es un gasto distinto” y guarda de nuevo.` };
    }
  }

  const { error } = await auth.sb.from("expenses").insert({
    incurred_on: s.data.incurred_on, category_id: s.data.category_id, description: s.data.description,
    original_currency: s.data.currency, original_amount: amt, fx_cop_per_usd: fx,
    supplier: text(form.get("supplier"))?.slice(0, 120) ?? null, reference, payment_method: method,
    notes: text(form.get("notes"))?.slice(0, 500) ?? null, receipt_path: receipt,
    campaign_id: cat.code === "ads" ? campaign : null, created_by: auth.user.id,
  });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: `Gasto guardado: US$${usd.toFixed(2)}${cop ? ` (tasa ${fx!.toLocaleString("es-CO")})` : ""}.` };
}

/** Anular (nunca borrar). Queda en el historial y se puede deshacer. */
export async function voidExpense(id: string, reason: string): Promise<{ ok: boolean; message: string }> {
  const auth = await adminAction("admin"); if (!auth.ok) return { ok: false, message: auth.error };
  if (!uuid.safeParse(id).success) return { ok: false, message: "Gasto no válido." };
  const r = reason.trim();
  if (r.length < 3) return { ok: false, message: "Escribe por qué lo anulas (ej: repetido)." };
  const { error } = await auth.sb.from("expenses").update({ voided_at: new Date().toISOString(), voided_by: auth.user.id, void_reason: r.slice(0, 300) }).eq("id", id).is("voided_at", null);
  if (error) return { ok: false, message: financeError(error.message) };
  refresh();
  return { ok: true, message: "Gasto anulado. Ya no suma en tus cuentas." };
}

/** Deshacer una anulación. */
export async function restoreExpense(id: string): Promise<{ ok: boolean; message: string }> {
  const auth = await adminAction("admin"); if (!auth.ok) return { ok: false, message: auth.error };
  if (!uuid.safeParse(id).success) return { ok: false, message: "Gasto no válido." };
  const { error } = await auth.sb.from("expenses").update({ voided_at: null, voided_by: null, void_reason: null }).eq("id", id);
  if (error) return { ok: false, message: financeError(error.message) };
  refresh();
  return { ok: true, message: "Gasto restaurado." };
}
