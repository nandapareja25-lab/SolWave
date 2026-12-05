"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";

const schema = z.object({ id: z.string().uuid(), status: z.enum(["new", "answered", "archived"]) });

/** Cambia el estado de un mensaje del formulario de contacto. */
export async function setContactStatus(form: FormData): Promise<void> {
  const auth = await adminAction("staff"); if (!auth.ok) return;
  const d = schema.safeParse(Object.fromEntries(form)); if (!d.success) return;
  const { error } = await auth.sb.rpc("admin_contact_set_status", { p_id: d.data.id, p_status: d.data.status });
  if (error) console.error("contact_status_failed", error.code);
  revalidatePath("/admin/mensajes");
}
