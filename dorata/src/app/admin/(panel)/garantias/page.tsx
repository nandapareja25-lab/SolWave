import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Search, ShieldCheck } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { PageHeader, btnQuiet, inputCls } from "@/components/admin/ui";
import { CLAIM_REASON_LABEL, type ClaimReason, type ClaimStatus } from "@/lib/customer-service";
import { ADMIN_CLAIM_STATUS, claimDeadline, fmtDay, type DeadlineTone } from "@/lib/after-sale";

export const metadata = { title: "Garantías" };

const PAGE = 25;
const VIEWS: { key: string; label: string; statuses: ClaimStatus[] | null }[] = [
  { key: "nuevos", label: "Nuevos", statuses: ["submitted"] },
  { key: "curso", label: "En curso", statuses: ["in_review", "approved"] },
  { key: "cerrados", label: "Cerrados", statuses: ["resolved", "rejected"] },
  { key: "todos", label: "Todos", statuses: null },
];
const TONE: Record<DeadlineTone, string> = { ok: "bg-cream text-ink", soon: "bg-gold/20 text-gold-deep", late: "bg-danger/10 text-danger", done: "bg-success/10 text-success" };

type Row = { id: string; claim_number: number; status: ClaimStatus; reason_category: string; created_at: string; piece_received_on: string | null;
  source: string; piece_is_complete: boolean; orders: { order_number: number; customer_name: string | null } | null; order_items: { product_name: string } | null };

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<{ v?: string; p?: string; q?: string }> }) {
  const { sb } = await requireAdmin("staff");
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.v) ?? VIEWS[0]!;
  const page = Math.max(1, Number(sp.p) || 1);
  const term = (sp.q ?? "").trim().replace(/^#/, "");
  const num = /^\d{1,10}$/.test(term) ? Number(term) : null;
  const orderHit = num ? (await sb.from("orders").select("id").eq("order_number", num).maybeSingle()).data : null;
  let q = sb.from("warranty_claims")
    .select("id,claim_number,status,reason_category,created_at,piece_received_on,source,piece_is_complete,orders(order_number,customer_name),order_items(product_name)", { count: "exact" })
    .order("created_at", { ascending: view.key === "nuevos" }).range((page - 1) * PAGE, page * PAGE - 1);
  if (term) q = q.or(num ? `claim_number.eq.${num}${orderHit ? `,order_id.eq.${orderHit.id}` : ""}` : "claim_number.eq.-1");
  else if (view.statuses) q = q.in("status", view.statuses);
  const [{ data, count, error }, { count: fresh }] = await Promise.all([
    q, sb.from("warranty_claims").select("id", { count: "exact", head: true }).eq("status", "submitted"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const late = rows.filter((r) => claimDeadline(r)?.tone === "late").length;
  const href = (o: { v?: string; p?: number }) => { const u = new URLSearchParams(); if (term && o.v === undefined) u.set("q", term); const v = o.v ?? view.key; if (v !== "nuevos") u.set("v", v); if (o.p && o.p > 1) u.set("p", String(o.p)); const s = u.toString(); return `/admin/garantias${s ? `?${s}` : ""}`; };
  const chip = (a: boolean) => `press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13px] ${a ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface text-ink"}`;

  return (
    <>
      <PageHeader title="Garantías" description="Reclamos que las clientas envían desde «Mi pedido». Respuesta inicial en 2 días hábiles; resolución en 15 días hábiles desde que llega la pieza." />

      {late > 0 && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger">
          <AlertTriangle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> {late === 1 ? "1 reclamo pasó su plazo" : `${late} reclamos pasaron su plazo`}. Atiéndelos primero.
        </p>
      )}

      <form role="search" action="/admin/garantias" className="mb-3 flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar por número de reclamo o de pedido</span>
          <Search aria-hidden="true" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
          <input name="q" defaultValue={term} inputMode="numeric" maxLength={11} placeholder="N.º de reclamo o de pedido" className={`${inputCls} pl-10`} />
        </label>
        <button type="submit" className="press inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink">Buscar</button>
      </form>

      {!term && <nav aria-label="Filtrar por estado" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1">
        {VIEWS.map((v) => (
          <Link key={v.key} href={href({ v: v.key, p: 1 })} aria-current={v.key === view.key ? "page" : undefined} className={chip(v.key === view.key)}>
            {v.label}{v.key === "nuevos" && (fresh ?? 0) > 0 && <span className={`tabular rounded-full px-1.5 text-[12px] ${v.key === view.key ? "bg-on-ink/20" : "bg-gold/25 text-gold-deep"}`}>{fresh}</span>}
          </Link>
        ))}
      </nav>}
      {term && <p className="mb-4 text-[14px]">Resultados para «{term}» · <Link href="/admin/garantias" className="underline underline-offset-4">ver la bandeja</Link></p>}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger">No pudimos cargar los reclamos. <Link href={href({})} className={btnQuiet}>Reintentar</Link></div>
      ) : rows.length === 0 ? (
        <div className="filete-doble rise rise-1 grid place-items-center rounded-[4px] bg-cream px-6 py-14 text-center">
          <ShieldCheck aria-hidden="true" size={32} strokeWidth={1.5} className="text-gold-deep" />
          <p className="mt-4 text-[17px] font-semibold">{term ? `Ningún reclamo con el número ${term}` : view.key === "nuevos" ? "Ningún reclamo por responder" : "No hay reclamos en esta vista"}</p>
          <p className="mt-1 max-w-sm text-[14px] text-ink-2">Cuando una clienta reporte un problema desde «Mi pedido», llegará aquí con sus fotos.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-[4px] border border-line bg-surface shadow-[0_1px_2px_rgb(89_74_54/.06),0_6px_16px_-10px_rgb(89_74_54/.14)]">
          {rows.map((r, i) => {
            const dl = claimDeadline(r);
            return (
              <li key={r.id} className="rise" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                <Link href={`/admin/garantias/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-cream/60">
                  <span className="min-w-0 truncate text-[15px] font-semibold">#{r.claim_number} · {r.order_items?.product_name ?? "Pieza"}</span>
                  <span className="text-right text-[13px] text-ink-2">{ADMIN_CLAIM_STATUS[r.status]}</span>
                  <span className="min-w-0 truncate text-[13px] text-ink-2">
                    {CLAIM_REASON_LABEL[r.reason_category as ClaimReason] ?? r.reason_category} · {r.orders?.customer_name ?? "Sin nombre"} · pedido #{r.orders?.order_number}
                    {!r.piece_is_complete && <span className="text-danger"> · incompleta</span>}
                  </span>
                  {dl ? (
                    <span className={`w-fit justify-self-end rounded-full px-2.5 py-1 text-[12px] font-semibold ${TONE[dl.tone]}`}>{dl.due ? `${dl.tone === "late" ? "Venció" : "Antes del"} ${fmtDay(dl.due)}` : dl.label}</span>
                  ) : <span className="justify-self-end text-[12px] text-ink-2">{fmtDay(r.created_at)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-center gap-3 text-[14px]">
          {page > 1 ? <Link href={href({ p: page - 1 })} aria-label="Página anterior" className="press grid size-11 place-items-center rounded-full border border-line"><ChevronLeft aria-hidden="true" size={18} /></Link> : <span className="size-11" />}
          <span className="tabular">Página {page} de {pages}</span>
          {page < pages ? <Link href={href({ p: page + 1 })} aria-label="Página siguiente" className="press grid size-11 place-items-center rounded-full border border-line"><ChevronRight aria-hidden="true" size={18} /></Link> : <span className="size-11" />}
        </nav>
      )}
    </>
  );
}
