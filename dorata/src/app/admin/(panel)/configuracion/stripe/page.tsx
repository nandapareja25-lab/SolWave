import { requireAdmin } from "@/server/admin/auth";
import { Card } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { catalogSyncEnabled, imageUrlFor, loadCatalog } from "@/server/stripe-catalog";
import { isUpToDate, shouldSell, type CatalogItem } from "@/lib/stripe-catalog-plan";
import { retryAction, syncAllAction } from "./actions";

export const metadata = { title: "Stripe" };
export const dynamic = "force-dynamic";

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const when = (iso: string | null) => iso
  ? new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }).format(new Date(iso))
  : "—";

type Label = "Sincronizado" | "Archivado" | "Por archivar" | "Sin sincronizar" | "Con cambios" | "Error";
const TONE: Record<Label, string> = {
  Sincronizado: "bg-success/10 text-success", Archivado: "bg-line/60 text-ink-2", Error: "bg-danger/10 text-danger",
  "Por archivar": "bg-gold/15 text-gold-deep", "Sin sincronizar": "bg-gold/15 text-gold-deep", "Con cambios": "bg-gold/15 text-gold-deep",
};

function state(i: CatalogItem): Label {
  if (i.sync?.status === "error") return "Error";
  if (!shouldSell(i)) return i.sync?.status === "archived" ? "Archivado" : "Por archivar";
  if (!i.sync || i.sync.status === "pending") return "Sin sincronizar";
  return isUpToDate(i, imageUrlFor(i)) ? "Sincronizado" : "Con cambios";
}

export default async function StripeSyncPage() {
  const { sb } = await requireAdmin("admin");
  const items = await loadCatalog(sb);
  const enabled = catalogSyncEnabled();
  const modes = new Set(items.map((i) => i.sync?.livemode).filter((m) => m != null));
  const rows = items.map((i) => ({ i, s: state(i) }));
  const count = (...l: Label[]) => rows.filter((x) => l.includes(x.s)).length;
  return (
    <div className="grid gap-6">
      <p className="max-w-2xl text-[14px] text-ink-2">
        Cada pieza publicada (y la bolsa de regalo) se copia sola a tu cuenta de Stripe con su nombre, descripción, foto y precio.
        Los precios y el inventario se siguen controlando aquí: si cambias un precio, Stripe recibe un precio nuevo y el anterior queda desactivado.
        Nunca se envían costos ni márgenes. Sincronizar no cobra nada.
      </p>
      <Card title="Resumen">
        <ul className="grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-4">
          <li><b className="block text-[24px]">{count("Sincronizado")}</b>sincronizados</li>
          <li><b className="block text-[24px]">{count("Sin sincronizar", "Con cambios", "Por archivar")}</b>pendientes</li>
          <li><b className="block text-[24px]">{count("Error")}</b>con error</li>
          <li><b className="block text-[16px] leading-[36px]">{modes.size === 0 ? "—" : modes.has(false) ? "Modo prueba" : "Producción"}</b>cuenta de Stripe</li>
        </ul>
        {!enabled && <p role="status" className="mt-4 text-[14px] text-gold-deep">Esta copia del panel no está conectada al Stripe de producción: aquí solo puedes ver el estado.</p>}
        <div className="mt-4">
          <ActionForm action={syncAllAction} submitLabel="Sincronizar todo" primary>
            <label className="flex items-center gap-3 text-[14px]">
              <input type="checkbox" name="force" className="size-5 accent-[var(--ink)]" />Volver a enviar todo aunque ya esté al día
            </label>
          </ActionForm>
        </div>
      </Card>
      <ul className="grid gap-3">
        {rows.map(({ i, s }) => (
          <li key={`${i.kind}-${i.id}`} className="rounded-[8px] border border-line bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{i.name}</p>
                <p className="text-[13px] text-ink-2">
                  {i.variants.map((v) => `${v.sku} · ${usd(v.price_cents)}`).join("  ·  ") || "Sin precio"}{i.category ? ` · ${i.category}` : ""}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-[12px] font-semibold ${TONE[s]}`}>{s}</span>
            </div>
            <dl className="mt-3 grid gap-1 text-[12px] text-ink-2 sm:grid-cols-3">
              <div className="min-w-0"><dt className="inline">Producto: </dt><dd className="inline break-all font-mono">{i.sync?.stripe_product_id ?? "—"}</dd></div>
              <div className="min-w-0"><dt className="inline">Precio vigente: </dt>
                <dd className="inline break-all font-mono">{i.variants.map((v) => v.stripe_price_id ? `${v.stripe_price_id} (${usd(v.stripe_amount ?? 0)})` : "—").join(", ") || "—"}</dd></div>
              <div><dt className="inline">Última sincronización: </dt><dd className="inline">{when(i.sync?.last_synced_at ?? null)}</dd></div>
            </dl>
            {i.sync?.last_error && <p role="alert" className="mt-2 text-[13px] text-danger">{i.sync.last_error}</p>}
            {s !== "Sincronizado" && s !== "Archivado" && (
              <div className="mt-3">
                <ActionForm action={retryAction} submitLabel={s === "Error" ? "Reintentar" : "Sincronizar esta pieza"}>
                  <input type="hidden" name="id" value={i.id} /><input type="hidden" name="kind" value={i.kind} />
                </ActionForm>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
