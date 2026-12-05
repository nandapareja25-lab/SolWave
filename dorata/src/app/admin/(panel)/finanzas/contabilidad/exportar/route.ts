import { adminAction } from "@/server/admin/auth";
import { loadLedger } from "@/server/admin/ledger";
import { monthRange, toCsv } from "@/lib/ledger";

/** Descarga el libro de caja del mes en CSV (Excel/Sheets). Solo administradoras con verificación en dos pasos. */
export async function GET(req: Request) {
  const auth = await adminAction("admin");
  if (!auth.ok) return new Response("No autorizado", { status: 403 });
  const { month, from, to } = monthRange(new URL(req.url).searchParams.get("mes") ?? undefined);
  const { rows, error } = await loadLedger(auth.sb, from, to);
  if (error) return new Response("No se pudo generar el archivo. Inténtalo de nuevo.", { status: 502 });
  return new Response(toCsv(rows), { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="mafer-studio-libro-de-caja-${month}.csv"`,
    "Cache-Control": "no-store",
  } });
}
