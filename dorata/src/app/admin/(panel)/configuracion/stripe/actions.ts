"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import type { ActionResult } from "@/components/admin/forms";
import { catalogSyncEnabled, loadCatalog, syncAll, syncItem } from "@/server/stripe-catalog";

const fail = (message: string): ActionResult => ({ ok: false, message });
const DISABLED = "La sincronización solo funciona en la tienda publicada (base de producción con Stripe configurado).";

/** Sincroniza todo lo pendiente. Con “forzar”, vuelve a enviar todo aunque parezca al día. */
export async function syncAllAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!catalogSyncEnabled()) return fail(DISABLED);
  const out = await syncAll(auth.sb, form.get("force") === "on");
  revalidatePath("/admin/configuracion/stripe");
  const n = (r: string) => out.filter((o) => o.result === r).length;
  const errors = n("error");
  const summary = `${n("synced")} actualizados · ${n("skipped")} ya estaban al día · ${n("archived")} archivados`;
  return errors ? fail(`${summary} · ${errors} con error (revisa la lista y usa “Reintentar”).`) : { ok: true, message: `Listo: ${summary}.` };
}

export async function retryAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!catalogSyncEnabled()) return fail(DISABLED);
  const id = z.string().uuid().safeParse(form.get("id"));
  const kind = z.enum(["product", "addon"]).safeParse(form.get("kind"));
  if (!id.success || !kind.success) return fail("Pieza no válida.");
  const item = (await loadCatalog(auth.sb)).find((i) => i.id === id.data && i.kind === kind.data);
  if (!item) return fail("Esta pieza ya no está publicada. Recarga la página.");
  const r = await syncItem(auth.sb, item, true);
  revalidatePath("/admin/configuracion/stripe");
  return r.result === "error" ? fail(r.message ?? "No se pudo sincronizar.") : { ok: true, message: r.result === "archived" ? "Archivada en Stripe." : "Sincronizada." };
}
