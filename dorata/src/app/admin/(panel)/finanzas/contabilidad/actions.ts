"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import type { ActionResult } from "@/components/admin/forms";
import { ENTRY_KINDS, PAID_FROM } from "@/lib/accounting";

const fail = (message: string, field?: string): ActionResult => ({ ok: false, message, field });
const refresh = () => revalidatePath("/admin/finanzas", "layout");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** "45.50" / "45,50" / "1,250.00" → centavos; inválido → NaN. */
function cents(raw: FormDataEntryValue | null): number {
  const t = String(raw ?? "").trim().replace(/[$\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  return /^-?\d{1,7}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}
const DB_ERR: Record<string, string> = {
  UNBALANCED: "El asiento no cuadra: el debe y el haber deben sumar lo mismo.",
  INVALID_DATE: "La fecha no puede ser futura.", DESCRIPTION_REQUIRED: "Escribe una descripción (mínimo 3 letras).",
  INVALID_ACCOUNT: "Elige las cuentas de la lista.", INVALID_LINE: "Las dos cuentas deben ser distintas y el monto mayor que cero.",
  NOT_FOUND: "Ese registro ya no existe. Recarga la página.",
};
const dbFail = (msg?: string) => fail(Object.entries(DB_ERR).find(([k]) => msg?.includes(k))?.[1] ?? "No se pudo guardar. Intenta de nuevo.");

/** Asiento manual de dos líneas (aporte, retiro, constitución de la LLC, depósito de Stripe, impuesto, apertura, ajuste). */
export async function postEntry(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({ entry_date: date, kind: z.enum(ENTRY_KINDS as [string, ...string[]]), description: z.string().trim().min(3).max(300),
    reference: z.string().trim().max(80), debit: z.string().regex(/^\d{4}$/), credit: z.string().regex(/^\d{4}$/) })
    .safeParse({ entry_date: form.get("entry_date"), kind: form.get("kind"), description: form.get("description"), reference: form.get("reference") ?? "",
      debit: form.get("debit"), credit: form.get("credit") });
  if (!s.success) {
    const f = s.error.issues[0]?.path[0] as string | undefined;
    return fail(f === "description" ? "Escribe una descripción (mínimo 3 letras)." : f === "entry_date" ? "Elige la fecha." : "Revisa los datos del asiento.", f);
  }
  if (s.data.debit === s.data.credit) return fail("La cuenta del debe y la del haber deben ser distintas.", "credit");
  const amt = cents(form.get("amount"));
  if (!Number.isFinite(amt) || amt <= 0) return fail("Escribe el monto en dólares, por ejemplo 125.00.", "amount");
  const { error } = await auth.sb.rpc("admin_post_journal_entry", { p: {
    entry_date: s.data.entry_date, kind: s.data.kind, description: s.data.description, reference: s.data.reference || null,
    lines: [{ account: s.data.debit, debit: amt }, { account: s.data.credit, credit: amt }] } });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: "Asiento registrado." };
}

export async function voidEntry(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = z.string().uuid().safeParse(form.get("id")); if (!id.success) return fail("Recarga la página.");
  const { error } = await auth.sb.rpc("admin_void_journal_entry", { p_id: id.data, p_reason: "Anulado por la administradora" });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: "Asiento anulado. Queda en el historial." };
}

/** Línea del estado de cuenta (banco, Stripe o tarjeta) para conciliar. */
export async function addBankLine(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({ posted_on: date, description: z.string().trim().min(2).max(200), account: z.enum(["1000", "1010", "2200"]), direction: z.enum(["in", "out"]) })
    .safeParse({ posted_on: form.get("posted_on"), description: form.get("description"), account: form.get("account"), direction: form.get("direction") });
  if (!s.success) return fail("Revisa la fecha, la cuenta y la descripción (mínimo 2 letras).", s.error.issues[0]?.path[0] as string);
  const amt = cents(form.get("amount"));
  if (!Number.isFinite(amt) || amt <= 0) return fail("Escribe el monto en dólares, por ejemplo 89.90.", "amount");
  const { error } = await auth.sb.rpc("admin_bank_add", { p: { posted_on: s.data.posted_on, description: s.data.description, account: s.data.account,
    amount_cents: s.data.direction === "in" ? amt : -amt } });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: "Movimiento agregado. Márcalo como conciliado cuando lo encuentres en el diario." };
}

export async function reconcileBankLine(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = z.string().uuid().safeParse(form.get("id")); if (!id.success) return fail("Recarga la página.");
  const on = form.get("on") === "1";
  const ref = String(form.get("ref") ?? "").trim().slice(0, 120) || null;
  const { error } = await auth.sb.rpc("admin_bank_reconcile", { p_id: id.data, p_ref: ref, p_reconciled: on });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: on ? "Conciliado." : "Marcado como pendiente." };
}

export async function deleteBankLine(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = z.string().uuid().safeParse(form.get("id")); if (!id.success) return fail("Recarga la página.");
  const { error } = await auth.sb.rpc("admin_bank_delete", { p_id: id.data });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: "Movimiento eliminado." };
}

/** Regalo personal (retiro de la propietaria) o promocional (gasto de promoción). Nunca es venta. */
export async function classifyGift(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = z.string().uuid().safeParse(form.get("id")); if (!id.success) return fail("Recarga la página.");
  const c = z.enum(["personal", "promotional"]).safeParse(form.get("classification"));
  if (!c.success) return fail("Elige si fue personal o promocional.", "classification");
  const { error } = await auth.sb.rpc("admin_classify_gift", { p_id: id.data, p_classification: c.data });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: c.data === "personal" ? "Clasificado como regalo personal." : "Clasificado como regalo promocional." };
}

/** Con qué se pagó una compra o un gasto: define la cuenta del haber en el diario. */
export async function setPaidFrom(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({ kind: z.enum(["purchase", "expense"]), id: z.string().uuid(), value: z.enum(Object.keys(PAID_FROM) as [string, ...string[]]) })
    .safeParse({ kind: form.get("kind"), id: form.get("id"), value: form.get("value") });
  if (!s.success) return fail("Elige una opción de la lista.");
  const { error } = await auth.sb.rpc("admin_set_paid_from", { p_kind: s.data.kind, p_id: s.data.id, p_value: s.data.value });
  if (error) return dbFail(error.message);
  refresh();
  return { ok: true, message: "Guardado." };
}
