import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { CheckCircle2, MailX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { callPublicRpcCoded } from "@/server/supabase/rpc";
import { unsubscribe } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dejar de recibir correos", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ t?: string; listo?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { t, listo } = await searchParams;
  type Sub = { status: "subscribed" | "unsubscribed"; email: string } | null;
  let sub: Sub = null;
  let failed = false;
  if (t && UUID.test(t)) {
    try { sub = await callPublicRpcCoded<Sub>("public_marketing_status", { p_token: t }); } catch { failed = true; }
  }
  const out = listo === "1" || sub?.status === "unsubscribed";

  return (
    <div className="bg-surface px-4 pb-16 pt-12">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <span className="rise grid size-20 place-items-center rounded-full bg-cream text-gold-deep">
          {out ? <CheckCircle2 aria-hidden="true" size={34} strokeWidth={1.5} /> : <MailX aria-hidden="true" size={34} strokeWidth={1.5} />}
        </span>
        {failed ? (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-[28px] leading-[1.15]">No pudimos cargar tu suscripción</h1>
            <p className="mt-3 text-[15px] text-ink-2">Inténtalo de nuevo en unos minutos desde el enlace del correo.</p>
          </>
        ) : !sub ? (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-[28px] leading-[1.15]">Enlace no válido</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">Usa el enlace «Dejar de recibir» que aparece al final de cualquier correo de novedades de Maxlo.</p>
          </>
        ) : out ? (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-[28px] leading-[1.15]">Listo, ya no recibirás novedades</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">{sub.email} quedó fuera de la lista. Seguirás recibiendo solo los correos de tus pedidos (confirmación, envío y garantía).</p>
          </>
        ) : (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-[28px] leading-[1.15]">¿Dejar de recibir novedades?</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">Dejaremos de enviar lanzamientos y ofertas a <strong className="text-ink">{sub.email}</strong>. Los correos de tus pedidos seguirán llegando.</p>
            <form action={unsubscribe} className="mt-8 w-full">
              <input type="hidden" name="t" value={t} />
              <button type="submit" className="press h-12 w-full rounded-full bg-ink text-[15px] font-semibold text-on-ink">Sí, dejar de recibir</button>
            </form>
          </>
        )}
        <Link href="/" className="press mt-4 inline-flex min-h-11 items-center text-[14px] text-ink-2 underline underline-offset-2">Volver a Maxlo</Link>
      </div>
    </div>
  );
}
