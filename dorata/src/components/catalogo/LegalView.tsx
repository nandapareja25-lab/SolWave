import { getLocale, getTranslations } from "next-intl/server";
import { FileClock, ShieldCheck } from "lucide-react";
import { renderMarkdown } from "@/lib/markdown";
import { getWarrantyPolicies } from "@/server/catalog";
import type { LegalPage } from "@/server/types";
import { formatPolicy, hasDuration } from "@/lib/warranty";


export async function LegalView({ page }: { page: LegalPage }) {
  const t = await getTranslations("legal");
  const all = page.kind === "warranty" ? await getWarrantyPolicies() : [];
  const warranties = all.filter(hasDuration);
  const lang = (await getLocale()) === "en" ? "en" : "es";
  const date = page.effectiveAt
    ? new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-US", { dateStyle: "long", timeZone: "America/New_York" }).format(new Date(page.effectiveAt))
    : null;

  return (
    <article className="mx-auto max-w-2xl px-4 pb-16 pt-8">
      <h1 className="font-display text-h1">{page.title}</h1>
      <p className="mt-2 text-[13px] text-ink-3">
        {page.versionLabel && <>{t("version", { version: page.versionLabel })} · </>}
        {date && t("updated", { date })}
      </p>
      {page.fallback && <p className="mt-4 rounded-[16px] bg-pink-soft px-4 py-3 text-[14px] text-ink-2">{t("fallback")}</p>}
      {page.inReview && (
        <p className="mt-4 flex items-start gap-2 rounded-[16px] border border-pink bg-pink-soft px-4 py-3 text-[14px] text-ink-2">
          <FileClock aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-gold" /> {t("inReview")}
        </p>
      )}

      {page.kind === "warranty" && warranties.length > 0 && (
        <section aria-labelledby="warranty-terms" className="mt-6">
          <h2 id="warranty-terms" className="text-[15px] text-ink-2">{t("warrantyIntro")}</h2>
          <ul className="mt-4 grid gap-2">
            {warranties.map((w) => (
              <li key={w.code} className="bg-pink-soft flex items-start gap-4 rounded-[16px] p-4">
                <ShieldCheck aria-hidden="true" size={20} className="mt-1 shrink-0 text-gold" strokeWidth={1.5} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-semibold text-ink">{w.name}</span>
                    <span className="shrink-0 font-display text-[22px] leading-none text-ink">{formatPolicy(w, lang)}</span>
                  </p>
                  <p className="mt-1 text-[13px] leading-[1.45] text-ink-2">{w.summary}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {page.bodyMd && <div lang={page.fallback ? "es" : undefined} className="prose-legal mt-6" dangerouslySetInnerHTML={{ __html: renderMarkdown(page.bodyMd) }} />}
    </article>
  );
}
