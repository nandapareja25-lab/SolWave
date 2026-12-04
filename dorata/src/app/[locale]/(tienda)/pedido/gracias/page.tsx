import { getTranslations } from "next-intl/server";
import { CheckCircle2, Clock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatUSD } from "@/lib/money";
import { callSecretRpc } from "@/server/supabase/rpc";
import { ClearCartOnPaid, RefreshWhilePending } from "@/components/tienda/CheckoutReturn";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gracias por tu compra", robots: { index: false } };

type Receipt = { status: string; order_number?: number; total_cents?: number; email?: string } | null;

export default async function ThanksPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const t = await getTranslations("order");
  const { session_id } = await searchParams;
  let r: Receipt = null;
  if (session_id && /^cs_[A-Za-z0-9_]{10,200}$/.test(session_id)) {
    try { r = await callSecretRpc<Receipt>("checkout_receipt", { p_session: session_id }); } catch { r = null; }
  }
  const paid = r?.status === "paid";
  const pending = r?.status === "open";

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <div className="filete-doble grid size-24 place-items-center rounded-full bg-surface">
        {paid ? <CheckCircle2 aria-hidden="true" size={40} strokeWidth={1.5} className="text-gold-deep" />
              : <Clock aria-hidden="true" size={40} strokeWidth={1.5} className="text-gold-deep" />}
      </div>
      {paid ? (
        <>
          <ClearCartOnPaid />
          <h1 className="mt-6 font-display text-[28px]">{t("paidTitle")}</h1>
          <p className="mt-2 text-[15px] text-ink-2">{t("paidBody", { email: r!.email ?? "" })}</p>
          <dl className="mt-6 grid w-full grid-cols-2 gap-3 rounded-[4px] border border-line bg-surface p-4 text-left">
            <div><dt className="text-[13px] text-ink-2">{t("number")}</dt><dd className="tabular text-[20px] font-semibold">#{r!.order_number}</dd></div>
            <div><dt className="text-[13px] text-ink-2">{t("total")}</dt><dd className="tabular text-[20px] font-semibold">{formatUSD(r!.total_cents ?? 0)}</dd></div>
          </dl>
          <p className="mt-4 text-[13px] text-ink-2">{t("nextStep")}</p>
        </>
      ) : pending ? (
        <>
          <RefreshWhilePending />
          <h1 className="mt-6 font-display text-[28px]">{t("pendingTitle")}</h1>
          <p className="mt-2 text-[15px] text-ink-2">{t("pendingBody")}</p>
        </>
      ) : (
        <>
          <h1 className="mt-6 font-display text-[28px]">{t("unknownTitle")}</h1>
          <p className="mt-2 text-[15px] text-ink-2">{t("unknownBody")}</p>
        </>
      )}
      <Link href="/tienda" className="press mt-8 flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink">{t("keepShopping")}</Link>
    </div>
  );
}
