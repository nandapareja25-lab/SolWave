import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { AlertCircle, BadgeCheck, ShieldCheck, XCircle } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { formatWarranty } from "@/lib/warranty";
import { formatDay, normalizeCertCode, type CertificateCheck } from "@/lib/customer-service";
import { checkRate, clientIp } from "@/server/security/rate-limit";
import { callPublicRpcCoded } from "@/server/supabase/rpc";
import { getStoreSettings } from "@/server/catalog";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verificar certificado", description: "Comprueba que tu certificado de autenticidad Maxlo es real.", robots: { index: false } };

type Result = { kind: "none" } | { kind: "invalid" } | { kind: "busy" } | { kind: "error" } | { kind: "notfound"; code: string } | { kind: "found"; cert: CertificateCheck };

async function check(raw: string | undefined): Promise<Result> {
  if (!raw) return { kind: "none" };
  const code = normalizeCertCode(raw);
  if (!code) return { kind: "invalid" };
  if (!(await checkRate("verify", clientIp(await headers()))).allowed) return { kind: "busy" };
  try {
    const cert = await callPublicRpcCoded<CertificateCheck | null>("public_verify_certificate", { p_code: code });
    return cert ? { kind: "found", cert } : { kind: "notfound", code };
  } catch { return { kind: "error" }; }
}

export default async function VerifyPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ codigo?: string }> }) {
  // APLAZADO (5-dic): la dueña decidió certificados solo físicos, sin verificación pública. Código conservado.
  if (process.env.CERT_PUBLIC_VERIFY !== "on") notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const { codigo } = await searchParams;
  const [r, settings] = await Promise.all([check(codigo?.slice(0, 40)), getStoreSettings()]);

  return (
    <div className="bg-surface px-4 pb-16 pt-8">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <p className="rise text-[12px] font-semibold uppercase tracking-[.2em] text-gold-deep">Autenticidad</p>
        <h1 className="rise rise-1 mt-2 font-display text-[32px] leading-[1.1]">Verificar certificado</h1>
        <p className="rise rise-1 mt-3 text-[15px] leading-[1.55] text-ink-2">Escribe el código que aparece en tu tarjeta. Empieza por MX.</p>

        <form method="get" action="/verificar" className="rise rise-2 mt-6 flex w-full gap-2">
          <label htmlFor="codigo" className="sr-only">Código del certificado</label>
          <input id="codigo" name="codigo" defaultValue={r.kind === "found" ? r.cert.code : codigo ?? ""} placeholder="MX-0000-0000" autoComplete="off" autoCapitalize="characters"
            maxLength={14} required className="tabular h-12 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-[16px] uppercase tracking-[.08em] outline-none placeholder:text-ink-3 focus:border-gold-deep" />
          <button type="submit" className="press h-12 shrink-0 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink">Verificar</button>
        </form>

        {r.kind === "found" && (
          <section aria-labelledby="cert-title" className="rise rise-3 estuche mt-8 w-full rounded-[6px] p-6 text-left">
            <div className="flex items-center justify-between gap-3">
              <Logo logoUrl={settings.logoUrl} tone="dark" size="sm" />
              {r.cert.valid
                ? <span className="flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--gold-bright)_16%,transparent)] px-3 py-1 text-[13px] font-semibold text-gold-bright"><BadgeCheck aria-hidden="true" size={16} /> Auténtico</span>
                : <span className="flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--on-estuche)_12%,transparent)] px-3 py-1 text-[13px] font-semibold text-on-estuche"><XCircle aria-hidden="true" size={16} /> Anulado</span>}
            </div>
            <h2 id="cert-title" className="mt-6 font-display text-[22px] leading-[1.2] text-on-estuche">Certificado de autenticidad</h2>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
              <div><dt className="text-on-estuche-2">Código</dt><dd className="tabular mt-0.5 text-[15px] font-semibold text-on-estuche">{r.cert.code}</dd></div>
              <div><dt className="text-on-estuche-2">Emitido</dt><dd className="mt-0.5 text-[15px] text-on-estuche">{formatDay(r.cert.issued_on)}</dd></div>
              {r.cert.holder && <div><dt className="text-on-estuche-2">Titular</dt><dd className="mt-0.5 text-[15px] text-on-estuche">{r.cert.holder}</dd></div>}
              <div><dt className="text-on-estuche-2">Material</dt><dd className="mt-0.5 text-[15px] text-on-estuche">Oro laminado 18K</dd></div>
            </dl>
            <ul className="mt-6 grid gap-2 border-t border-estuche-line pt-4">
              {r.cert.items.map((it, i) => (
                <li key={i} className="flex items-start gap-3">
                  <ShieldCheck aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-gold-bright" />
                  <div className="min-w-0">
                    <p className="text-[15px] text-on-estuche">{it.piece}</p>
                    <p className="text-[13px] text-on-estuche-2">{it.warranty_months ? `Garantía ${formatWarranty(it.warranty_months)}${it.warranty_ends_on ? ` · hasta ${formatDay(it.warranty_ends_on)}` : ""}` : "Garantía según política vigente"}</p>
                  </div>
                </li>
              ))}
            </ul>
            {!r.cert.valid && <p className="mt-4 text-[13px] text-on-estuche-2">Este certificado pertenece a un pedido cancelado o reembolsado.</p>}
          </section>
        )}
        {(r.kind === "notfound" || r.kind === "invalid") && (
          <p role="alert" className="rise mt-6 flex w-full items-start gap-2 rounded-[4px] bg-danger/5 px-3 py-3 text-left text-[14px] leading-[1.45] text-danger">
            <AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
            {r.kind === "invalid" ? "El código tiene 8 letras y números después de MX (por ejemplo MX-7KQ2-H9TW)." : "No encontramos ese código. Revísalo letra por letra; si sigue sin aparecer, escríbenos: puede no ser una pieza Maxlo."}
          </p>
        )}
        {(r.kind === "busy" || r.kind === "error") && (
          <p role="alert" className="mt-6 text-[14px] text-danger">{r.kind === "busy" ? "Hiciste muchas consultas seguidas. Espera un minuto." : "No pudimos verificar ahora. Inténtalo de nuevo en unos minutos."}</p>
        )}
        {r.kind === "none" && (
          <div className="rise rise-3 mt-8 w-full rounded-[6px] border border-line bg-cream p-4 text-left">
            <p className="text-[15px] font-semibold">¿Para qué sirve?</p>
            <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">Cada pieza Maxlo trae un certificado con un código único. Aquí puedes comprobar que es original y hasta cuándo tiene garantía, también si la recibiste de regalo.</p>
          </div>
        )}
      </div>
    </div>
  );
}
