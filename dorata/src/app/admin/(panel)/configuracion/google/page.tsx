import { AlertCircle, CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card } from "@/components/admin/ui";
import { CopyButton } from "@/components/admin/CopyButton";
import { fetchStoreMode } from "@/server/store-mode";
import { GOOGLE_FEED_PATH, getGoogleFeed } from "@/server/google-feed";

export const metadata = { title: "Google Shopping" };
export const dynamic = "force-dynamic";

const when = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }).format(new Date(iso));

export default async function GoogleFeedPage() {
  await requireAdmin("admin");
  const [feed, store] = await Promise.all([getGoogleFeed(), fetchStoreMode()]);
  const url = `${feed.site}${GOOGLE_FEED_PATH}`;
  const inStock = feed.items.filter((i) => i.availability === "in_stock").length;
  const errors = feed.issues.filter((i) => i.level === "error");
  const warnings = feed.issues.filter((i) => i.level === "warning");
  const ok = feed.validation.length === 0 && feed.items.length > 0;
  const https = feed.site.startsWith("https://");

  return (
    <div className="grid gap-6">
      <p className="max-w-2xl text-[14px] text-ink-2">
        Google Merchant Center lee esta lista de productos para mostrarlos en Google Shopping. Se arma sola, en cada consulta, con
        los mismos precios, fotos y disponibilidad que ve la clienta en la tienda. No cobra nada y no activa publicidad.
      </p>

      {!store.canSell && (
        <p role="status" className="flex max-w-2xl gap-3 rounded-[12px] border border-gold/40 bg-gold/10 p-4 text-[14px] text-ink">
          <AlertCircle aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-gold-deep" />
          <span>La tienda está en modo catálogo (sin compras). Registra este enlace en Merchant Center cuando actives las ventas:
            Google rechaza productos que no se pueden comprar.</span>
        </p>
      )}

      <Card title="Estado del feed" step={1}
        aside={<span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
          {ok ? <CheckCircle2 aria-hidden="true" size={14} /> : <XCircle aria-hidden="true" size={14} />}{ok ? "XML válido" : "Con errores"}</span>}>
        <ul className="grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-4">
          <li className="rounded-[12px] bg-panel p-3"><b className="block text-[28px] leading-tight">{feed.items.length}</b>en el feed</li>
          <li className="rounded-[12px] bg-panel p-3"><b className="block text-[28px] leading-tight">{inStock}</b>disponibles</li>
          <li className="rounded-[12px] bg-panel p-3"><b className="block text-[28px] leading-tight">{feed.items.length - inStock}</b>agotados</li>
          <li className="rounded-[12px] bg-panel p-3"><b className={`block text-[28px] leading-tight ${feed.excludedProducts ? "text-danger" : ""}`}>{feed.excludedProducts}</b>excluidos</li>
        </ul>
        <p className="mt-4 text-[13px] text-ink-2">Revisado {when(feed.generatedAt)} · solo productos publicados · los agotados se envían como «sin stock».</p>
        <div className="mt-4 grid gap-2">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Enlace para Merchant Center</p>
          <p className="break-all rounded-[8px] border border-line bg-ivory px-3 py-2 font-mono text-[13px]">{url}</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={url} label="Copiar enlace" />
            <a href={GOOGLE_FEED_PATH} target="_blank" rel="noopener" className="press inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px]">
              <ExternalLink aria-hidden="true" size={15} />Ver el XML
            </a>
          </div>
        </div>
        {!https && <p role="alert" className="mt-4 text-[14px] text-danger">Esta copia del panel no usa la dirección https de la tienda: Google no aceptaría los enlaces. En maxlojewelry.com se ve correcto.</p>}
        {feed.validation.length > 0 && (
          <ul role="alert" className="mt-4 grid gap-1 text-[14px] text-danger">{feed.validation.map((v) => <li key={v}>{v}</li>)}</ul>
        )}
      </Card>

      <Card title={`Errores (${errors.length})`} step={2} heading="label">
        {errors.length === 0
          ? <p className="flex items-center gap-2 text-[14px] text-success"><CheckCircle2 aria-hidden="true" size={16} />Ningún producto quedó por fuera.</p>
          : <IssueList items={errors} tone="danger" />}
      </Card>

      <Card title={`Sugerencias (${warnings.length})`} step={3} collapsible
        summary={warnings.length ? "No impiden publicar: mejoran cómo se ven en Google." : "Sin sugerencias."}>
        {warnings.length ? <IssueList items={warnings} tone="gold" /> : <p className="text-[14px] text-ink-2">Sin sugerencias.</p>}
      </Card>

      <Card title="Qué se envía" step={4} collapsible summary="Precio en dólares, foto, disponibilidad real, marca MAXLO, categoría de Google.">
        <ul className="grid gap-2 text-[14px] text-ink">
          <li>Nombre, descripción en español, enlace y fotos de cada producto publicado.</li>
          <li>Precio en dólares; si tiene precio anterior, Google muestra la oferta igual que la tienda.</li>
          <li>Disponibilidad según el inventario real. Los borradores y productos no publicados no se envían.</li>
          <li>Marca MAXLO, estado «nuevo» y categoría de Google (collares, aretes, pulseras).</li>
          <li>Sin código de barras: las joyas no tienen GTIN, por eso se declara «sin identificador» (no se inventa).</li>
          <li>El envío y los impuestos se configuran una vez en la cuenta de Merchant Center (gratis).</li>
        </ul>
      </Card>
    </div>
  );
}

function IssueList({ items, tone }: { items: { productName: string; sku: string | null; message: string }[]; tone: "danger" | "gold" }) {
  return (
    <ul className="divide-y divide-line rounded-[12px] border border-line">
      {items.map((i, n) => (
        <li key={n} className="grid gap-0.5 p-3">
          <p className="text-[14px] font-semibold">{i.productName}{i.sku ? <span className="font-normal text-ink-2"> · {i.sku}</span> : null}</p>
          <p className={`text-[13px] ${tone === "danger" ? "text-danger" : "text-ink-2"}`}>{i.message}</p>
        </li>
      ))}
    </ul>
  );
}
