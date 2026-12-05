import Link from "next/link";
import { Archive, Check, Mail, RotateCcw } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { setContactStatus } from "./actions";

export const metadata = { title: "Mensajes" };

const TOPIC: Record<string, string> = { pedido: "Pedido o envío", garantia: "Garantía", cambio: "Cambios y devoluciones", producto: "Pieza o disponibilidad", privacidad: "Datos personales", otro: "Otro tema" };
const VIEWS = [{ key: "new", label: "Por responder" }, { key: "answered", label: "Respondidos" }, { key: "archived", label: "Archivados" }] as const;
type Row = { id: string; message_number: number; name: string; email: string; topic: string; order_number: number | null; message: string; status: string; created_at: string };
const fmt = (d: string) => new Intl.DateTimeFormat("es-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(d));

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { sb } = await requireAdmin("staff");
  const sp = await searchParams;
  const v = VIEWS.find((x) => x.key === sp.v)?.key ?? "new";
  const [{ data, error }, { count: fresh }] = await Promise.all([
    sb.from("contact_messages").select("id,message_number,name,email,topic,order_number,message,status,created_at").eq("status", v)
      .order("created_at", { ascending: v === "new" }).limit(100),
    sb.from("contact_messages").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  const rows = (data ?? []) as Row[];
  const chip = (a: boolean) => `press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13px] ${a ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface text-ink"}`;
  const btn = "press inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-[13px] font-semibold text-ink";

  return (
    <>
      <PageHeader title="Mensajes" description="Lo que las clientas envían desde el formulario de Contacto. Respóndeles por correo y márcalo como respondido." />
      <nav aria-label="Filtrar mensajes" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {VIEWS.map((x) => (
          <Link key={x.key} href={x.key === "new" ? "/admin/mensajes" : `/admin/mensajes?v=${x.key}`} aria-current={x.key === v ? "page" : undefined} className={chip(x.key === v)}>
            {x.label}{x.key === "new" && (fresh ?? 0) > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-surface px-1 text-[11px] text-ink">{fresh}</span>}
          </Link>
        ))}
      </nav>
      {error && <p role="alert" className="mb-4 text-[14px] text-danger">No pudimos cargar los mensajes. Recarga la página.</p>}
      {!error && rows.length === 0 ? (
        <div className="grid place-items-center rounded-[16px] bg-cream px-6 py-12 text-center">
          <Mail aria-hidden="true" size={28} strokeWidth={1.5} className="text-gold" />
          <p className="mt-3 text-[16px] font-semibold">{v === "new" ? "Estás al día" : "Nada por aquí todavía"}</p>
          <p className="mt-1 max-w-xs text-[14px] text-ink-2">{v === "new" ? "Cuando una clienta te escriba desde Contacto, su mensaje aparecerá aquí." : "Los mensajes que marques aparecerán en esta lista."}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-[16px] border border-line bg-surface p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[15px] font-semibold">{r.name} <span className="font-normal text-ink-3">· #{r.message_number}</span></p>
                <p className="text-[13px] text-ink-3 tabular">{fmt(r.created_at)}</p>
              </div>
              <p className="mt-1 text-[13px] text-ink-2">{TOPIC[r.topic] ?? r.topic}{r.order_number ? <> · <Link href={`/admin/pedidos?q=${r.order_number}`} className="underline underline-offset-2">pedido #{r.order_number}</Link></> : null}</p>
              <p className="mt-3 whitespace-pre-line break-words text-[14px] leading-[1.55]">{r.message}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a href={`mailto:${r.email}?subject=${encodeURIComponent(`Tu mensaje a Maxlo #${r.message_number}`)}`} className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-on-ink">
                  <Mail aria-hidden="true" size={16} /> Responder a {r.email}
                </a>
                {(r.status === "new" ? [["answered", "Marcar respondido", Check], ["archived", "Archivar", Archive]] : [["new", "Volver a por responder", RotateCcw]] as const).map(([s, label, Icon]) => (
                  <form key={s as string} action={setContactStatus}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value={s as string} />
                    <button type="submit" className={btn}><Icon aria-hidden="true" size={16} /> {label as string}</button>
                  </form>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
