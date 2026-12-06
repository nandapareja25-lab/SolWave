import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Plus, ShoppingBag, Truck } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { PageHeader, btnPrimary, btnSecondary } from "@/components/admin/ui";
import { formatUSD } from "@/lib/money";
import { CHANNEL_LABEL, STATUS_LABEL, statusTone, type Channel, type OrderStatus } from "@/lib/orders";

export const metadata = { title: "Pedidos" };

const PAGE = 25;
const VIEWS: { key: string; label: string; statuses: OrderStatus[] | null }[] = [
  { key: "atender", label: "Por atender", statuses: ["pending", "paid", "preparing"] },
  { key: "enviados", label: "Enviados", statuses: ["shipped"] },
  { key: "entregados", label: "Entregados", statuses: ["delivered"] },
  { key: "cerrados", label: "Cancelados", statuses: ["cancelled", "refunded"] },
  { key: "todos", label: "Todos", statuses: null },
];
const TONE = {
  urgent: "bg-gold/20 text-gold-deep", progress: "bg-cream text-ink", done: "bg-success/10 text-success", off: "bg-line/60 text-ink-2",
} as const;

type Row = { id: string; order_number: number; placed_at: string; customer_name: string | null; email: string | null; channel: Channel;
  status: OrderStatus; total_cents: number; needs_attention: boolean };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ v?: string; c?: string; p?: string }> }) {
  const { sb, role } = await requireAdmin("staff");
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.v) ?? VIEWS[0]!;
  const channel = (Object.keys(CHANNEL_LABEL) as Channel[]).find((c) => c === sp.c);
  const page = Math.max(1, Number(sp.p) || 1);

  let q = sb.from("orders").select("id,order_number,placed_at,customer_name,email,channel,status,total_cents,needs_attention", { count: "exact" })
    .order("placed_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (view.statuses) q = q.in("status", view.statuses);
  if (channel) q = q.eq("channel", channel);
  const [{ data, count }, { count: attention }] = await Promise.all([
    q, sb.from("orders").select("id", { count: "exact", head: true }).eq("needs_attention", true).not("status", "in", "(cancelled,refunded)"),
  ]);
  const rows = (data ?? []) as Row[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const href = (o: { v?: string; c?: string | null; p?: number }) => {
    const p = new URLSearchParams();
    const v = o.v ?? view.key; if (v !== "atender") p.set("v", v);
    const c = o.c === undefined ? channel : o.c; if (c) p.set("c", c);
    if (o.p && o.p > 1) p.set("p", String(o.p));
    const s = p.toString(); return `/admin/pedidos${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean) => `press inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-[13px] ${active ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface text-ink"}`;
  const date = (s: string) => new Date(s).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: "America/New_York" });

  return (
    <>
      <PageHeader title="Pedidos" description="Ventas de la tienda web y las que registras de Instagram, WhatsApp, TikTok o en persona."
        actions={role !== "staff" ? <>
          <Link href="/admin/pedidos/etiquetas" className={btnSecondary}><Truck aria-hidden="true" size={16} /> Etiquetas USPS</Link>
          <Link href="/admin/pedidos/nueva" className={btnPrimary}><Plus aria-hidden="true" size={16} /> Registrar venta manual</Link>
        </> : undefined} />

      {(attention ?? 0) > 0 && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger">
          <AlertTriangle aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
          {attention === 1 ? "1 pedido necesita revisión" : `${attention} pedidos necesitan revisión`} (pago que no cuadra o pieza sin stock). Están marcados abajo.
        </p>
      )}

      <nav aria-label="Filtrar por estado" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {VIEWS.map((v) => <Link key={v.key} href={href({ v: v.key, p: 1 })} aria-current={v.key === view.key ? "page" : undefined} className={chip(v.key === view.key)}>{v.label}</Link>)}
      </nav>
      <nav aria-label="Filtrar por canal" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1">
        <Link href={href({ c: null, p: 1 })} className={chip(!channel)}>Todos los canales</Link>
        {(Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => <Link key={c} href={href({ c, p: 1 })} aria-current={c === channel ? "page" : undefined} className={chip(c === channel)}>{CHANNEL_LABEL[c]}</Link>)}
      </nav>

      {rows.length === 0 ? (
        <div className="grid place-items-center rounded-[4px] border border-line bg-surface px-6 py-14 text-center">
          <ShoppingBag aria-hidden="true" size={32} strokeWidth={1.5} className="text-gold-deep" />
          <p className="mt-4 text-[17px] font-semibold">{view.key === "atender" && !channel ? "Nada pendiente por ahora" : "No hay pedidos con estos filtros"}</p>
          <p className="mt-1 max-w-sm text-[14px] text-ink-2">Los pedidos de la web aparecen solos cuando Stripe confirma el pago. Las ventas por redes o en persona las registras tú.</p>
          {role !== "staff" && <Link href="/admin/pedidos/nueva" className={`${btnPrimary} mt-5`}><Plus aria-hidden="true" size={16} /> Registrar venta manual</Link>}
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-[4px] border border-line bg-surface">
          {rows.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/pedidos/${o.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-cream/60 sm:grid-cols-[88px_1fr_120px_auto_100px]">
                <span className="tabular text-[15px] font-semibold">#{o.order_number}</span>
                <span className="tabular text-right text-[15px] font-semibold sm:order-last">{formatUSD(o.total_cents)}</span>
                <span className="min-w-0 truncate text-[14px]">
                  {o.needs_attention && <AlertTriangle aria-label="Necesita revisión" size={14} className="mr-1 inline text-danger" />}
                  {o.customer_name ?? o.email ?? "Sin nombre"}
                  <span className="text-ink-2"> · {date(o.placed_at)}</span>
                </span>
                <span className="text-right text-[13px] text-ink-2 sm:text-left">{CHANNEL_LABEL[o.channel]}</span>
                <span className={`col-span-2 w-fit rounded-full px-2.5 py-1 text-[12px] font-semibold sm:col-span-1 ${TONE[statusTone(o.status)]}`}>{STATUS_LABEL[o.status]}</span>
              </Link>
            </li>
          ))}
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
