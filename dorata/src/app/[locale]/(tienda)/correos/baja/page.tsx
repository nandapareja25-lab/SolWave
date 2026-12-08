import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2, MailX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { callPublicRpcCoded } from "@/server/supabase/rpc";
import { unsubscribe, unsubscribeAutomation } from "./actions";
import { SubmitButton } from "./SubmitButton";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("unsubTitle"), robots: { index: false } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ t?: string; a?: string; listo?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { t, a, listo } = await searchParams;
  // `a` = avisos automáticos (carrito / reseña); `t` = novedades. Son listas distintas.
  const auto = !t && !!a;
  const tr = await getTranslations("pages");
  type Sub = { status: "subscribed" | "unsubscribed"; email: string } | null;
  let sub: Sub = null;
  let failed = false;
  if (t && UUID.test(t)) {
    try { sub = await callPublicRpcCoded<Sub>("public_marketing_status", { p_token: t }); } catch { failed = true; }
  } else if (auto && UUID.test(a)) {
    try { sub = await callPublicRpcCoded<Sub>("public_automation_status", { p_token: a }); } catch { failed = true; }
  }
  const out = listo === "1" || sub?.status === "unsubscribed";

  return (
    <div className="bg-surface px-4 pb-16 pt-12">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <span className="rise grid size-20 place-items-center rounded-full bg-cream text-gold">
          {out ? <CheckCircle2 aria-hidden="true" size={34} strokeWidth={1.5} /> : <MailX aria-hidden="true" size={34} strokeWidth={1.5} />}
        </span>
        {failed ? (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-h2">{tr("unsubFailT")}</h1>
            <p className="mt-3 text-[15px] text-ink-2">{tr("unsubFailB")}</p>
          </>
        ) : !sub ? (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-h2">{tr("unsubBadT")}</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">{tr(auto ? "unsubAutoBadB" : "unsubBadB")}</p>
          </>
        ) : out ? (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-h2">{tr(auto ? "unsubAutoDoneT" : "unsubDoneT")}</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">{tr(auto ? "unsubAutoDoneB" : "unsubDoneB", { email: sub.email })}</p>
          </>
        ) : (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-h2">{tr(auto ? "unsubAutoAskT" : "unsubAskT")}</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">{tr.rich(auto ? "unsubAutoAskB" : "unsubAskB", { email: sub.email, b: (c) => <strong className="text-ink">{c}</strong> })}</p>
            <form action={auto ? unsubscribeAutomation : unsubscribe} className="mt-8 w-full">
              {auto ? <><input type="hidden" name="a" value={a} /><input type="hidden" name="locale" value={locale} /></> : <input type="hidden" name="t" value={t} />}
              <SubmitButton label={tr("unsubYes")} />
            </form>
          </>
        )}
        <Link href="/" className="press mt-4 inline-flex min-h-11 items-center text-[14px] text-ink-2 underline underline-offset-2">{tr("backHome")}</Link>
      </div>
    </div>
  );
}
