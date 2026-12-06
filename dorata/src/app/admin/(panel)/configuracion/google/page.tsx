import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, btnPrimary, btnSecondary } from "@/components/admin/ui";
import { CopyButton } from "@/components/admin/CopyButton";
import { CountUp } from "@/components/admin/CountUp";
import { fetchStoreMode } from "@/server/store-mode";
import { GOOGLE_FEED_PATH, getGoogleFeed } from "@/server/google-feed";
import type { FeedIssue } from "@/lib/google-feed";

export const metadata = { title: "Google Shopping" };
export const dynamic = "force-dynamic";

const when = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(iso));
const joyas = (n: number) => (n === 1 ? "joya" : "joyas");

export default async function GoogleFeedPage() {
  await requireAdmin("admin");
  const [feed, store] = await Promise.all([getGoogleFeed(), fetchStoreMode()]);
  const url = `${feed.site}${GOOGLE_FEED_PATH}`;
  const inStock = feed.items.filter((i) => i.availability === "in_stock").length;
  const soldOut = feed.items.length - inStock;
  const errors = feed.issues.filter((i) => i.level === "error");
  const warnings = feed.issues.filter((i) => i.level === "warning");
  const https = feed.site.startsWith("https://");
  const broken = feed.validation.length > 0 || feed.items.length === 0 || !https;
  // Estado honesto: la lista puede estar bien armada y aun así Google rechazaría las joyas si no se pueden comprar.
  const tone = broken ? "danger" : store.canSell ? "ok" : "wait";
  const pill = {
    ok: { cls: "bg-success/10 text-success", icon: CheckCircle2, text: "Lista para Google" },
    wait: { cls: "bg-gold-soft text-gold-deep", icon: AlertCircle, text: "Falta activar ventas" },
    danger: { cls: "bg-danger/10 text-danger", icon: XCircle, text: "Hay que corregir" },
  }[tone];

  return (
    <div className="grid gap-6">
      <Card step={1}>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${pill.cls}`}>
          <pill.icon aria-hidden="true" size={15} />{pill.text}
        </span>
        <p className="mt-3 grid gap-1 text-ink">
          <span className="font-display text-[48px] leading-none"><CountUp value={feed.items.length} format="int" /></span>
          <span className="text-[18px] font-semibold leading-tight">{joyas(feed.items.length)} {tone === "ok" ? "listas para Google" : tone === "wait" ? "preparadas para Google" : "en la lista de Google"}</span>
        </p>
        {(soldOut > 0 || feed.excludedProducts > 0) && (
          <p className="mt-2 text-[15px] text-ink-2">
            {inStock} disponibles{soldOut ? ` · ${soldOut} agotadas (Google las muestra «sin stock»)` : ""}
            {feed.excludedProducts ? ` · ${feed.excludedProducts} sin enviar` : ""}
          </p>
        )}
        {tone === "ok" && errors.length === 0 && <p className="mt-2 flex items-center gap-2 text-[14px] text-success"><CheckCircle2 aria-hidden="true" size={16} />Todas las joyas publicadas se envían.</p>}
        {tone === "wait" && (
          <div className="mt-4 grid gap-3 border-t border-pink pt-4">
            <p className="text-[14px] text-ink">
              La tienda está en modo catálogo. Google rechaza joyas que no se pueden comprar, así que registra el enlace cuando
              actives las ventas.
            </p>
            <Link href="/admin/configuracion#estado" className={`${btnPrimary} w-full sm:w-fit`}>Ir a activar ventas<ArrowRight aria-hidden="true" size={16} /></Link>
          </div>
        )}
        {!https && <p role="alert" className="mt-4 text-[14px] text-danger">Esta copia del panel no usa la dirección segura (https) de la tienda: Google no aceptaría los enlaces. En maxlojewelry.com funciona bien.</p>}
        {feed.validation.length > 0 && (
          <ul role="alert" className="mt-4 grid gap-1 text-[14px] text-danger">{feed.validation.map((v) => <li key={v}>{v}</li>)}</ul>
        )}
        <p className="mt-4 text-[13px] text-ink-2">Revisado: {when(feed.generatedAt)} · se actualiza sola con tus precios, fotos e inventario.</p>
      </Card>

      <Card title="Enlace para Google" step={2}>
        <p className="text-[14px] text-ink-2">
          Pégalo en Merchant Center (tu cuenta gratis de Google para tiendas), en Productos › Fuentes de datos. No activa publicidad.
        </p>
        <p className="mt-3 rounded-[8px] border border-line bg-ivory px-3 py-2 font-mono text-[13px] [overflow-wrap:anywhere]">
          {feed.site}/feeds/<wbr />google-products.xml
        </p>
        {tone === "ok" ? (
          <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
            <CopyButton text={url} label="Copiar enlace" className={`${btnSecondary} w-full sm:w-auto`} />
            <a href="https://merchants.google.com" target="_blank" rel="noopener noreferrer" className={`${btnSecondary} w-full sm:w-auto`}>
              <ExternalLink aria-hidden="true" size={16} />Abrir Merchant Center
            </a>
          </div>
        ) : (
          <div className="mt-3 grid gap-2">
            <p className="text-[14px] font-semibold text-gold-deep">Guárdalo para cuando actives las ventas.</p>
            <CopyButton text={url} label="Copiar enlace" className={`${btnSecondary} w-full sm:w-fit`} />
          </div>
        )}
      </Card>

      {errors.length > 0 && (
        <Card title={`Joyas sin enviar (${errors.length})`} step={3}>
          <IssueList items={errors} danger />
        </Card>
      )}

      <Card title={`Sugerencias (${warnings.length})`} step={4} collapsible
        summary={warnings.length ? "No impiden aparecer en Google: mejoran cómo se ven tus joyas." : "Sin sugerencias."}>
        {warnings.length ? <IssueList items={warnings} /> : <p className="text-[14px] text-ink-2">Sin sugerencias.</p>}
      </Card>

      <Card title="Qué recibe Google" step={5} collapsible summary="Precio en dólares, fotos, disponibilidad real, marca MAXLO y tipo de joya.">
        <ul className="grid gap-2 text-[14px] text-ink">
          <li>Nombre, descripción en español, enlace y fotos de cada joya publicada.</li>
          <li>El mismo precio de la tienda; si tiene precio anterior, Google muestra la oferta igual que la tienda.</li>
          <li>Disponibilidad según tu inventario. Los borradores y joyas sin publicar no se envían.</li>
          <li>Marca MAXLO, estado «nueva» y tipo de joya (collares, aretes, pulseras).</li>
          <li>Sin código de barras: las joyas no tienen uno, así que se declara «sin código» (no se inventa).</li>
          <li>El envío y los impuestos se configuran una vez en Merchant Center (gratis).</li>
        </ul>
        <a href={GOOGLE_FEED_PATH} target="_blank" rel="noopener" className="mt-3 inline-flex min-h-11 items-center text-[14px] text-ink-2 underline underline-offset-4">Ver el archivo técnico (para soporte)</a>
      </Card>
    </div>
  );
}

function IssueList({ items, danger = false }: { items: FeedIssue[]; danger?: boolean }) {
  return (
    <ul className="divide-y divide-line rounded-[16px] border border-line">
      {items.map((i, n) => (
        <li key={n} className="flex items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">{i.productName}{i.sku ? <span className="font-normal text-ink-2"> · {i.sku}</span> : null}</p>
            <p className={`text-[13px] ${danger ? "text-danger" : "text-ink-2"}`}>{i.message}</p>
          </div>
          <Link href={`/admin/productos/${i.productId}`} className="press inline-flex h-11 shrink-0 items-center rounded-[8px] px-3 text-[14px] font-semibold text-ink underline underline-offset-4">Arreglar</Link>
        </li>
      ))}
    </ul>
  );
}
