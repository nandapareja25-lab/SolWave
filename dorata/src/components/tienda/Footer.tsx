import { getTranslations } from "next-intl/server";
import { InstagramIcon, TikTokIcon } from "@/components/brand/SocialIcons";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/brand/Logo";
import { PrivacyPreferencesButton } from "./CookieConsent";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Suspense } from "react";
import { getLegalPages, getNavCategories, getStoreSettings } from "@/server/catalog";

type Item = { href: string; label: string };
const linkCls = "flex min-h-11 items-center text-[14px] text-ink-2 hover:text-ink hover:underline hover:decoration-pink hover:decoration-2 hover:underline-offset-4";
const headCls = "text-[12px] font-semibold uppercase tracking-[.14em] text-ink";

/** Pie: Tienda · Ayuda · Legal · Redes. Las páginas de ayuda y legales solo aparecen cuando la dueña publica su versión (nunca enlaces vacíos). */
export async function Footer() {
  const [t, settings, legal, categories, tPg] = await Promise.all([getTranslations("footer"), getStoreSettings(), getLegalPages(), getNavCategories(), getTranslations("pages")]);
  const year = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "America/New_York" }).format(new Date());
  const page = (kind: string, label: string): Item | null => { const p = legal.find((x) => x.kind === kind); return p ? { href: `/${p.slug}`, label } : null; };
  const keep = (xs: (Item | null)[]) => xs.filter((x): x is Item => !!x);

  const shop: Item[] = [{ href: "/tienda", label: t("allJewelry") }, ...categories.map((c) => ({ href: `/${c.slug}`, label: c.name }))];
  const help = keep([{ href: "/mi-pedido", label: t("myOrder") }, { href: "/contacto", label: t("contact") }, page("faq", t("faq")),
    page("warranty", t("warranty")), page("shipping", t("shipping")), page("returns", t("returns")), page("care", t("care"))]);
  const legalLinks = keep([page("terms", t("terms")), page("privacy", t("privacy")), page("cookies", t("cookies"))]);
  const social = [
    { href: settings.social.instagram, label: "Instagram", Icon: InstagramIcon },
    { href: settings.social.tiktok, label: "TikTok", Icon: TikTokIcon },
  ].filter((s): s is { href: string; label: string; Icon: typeof InstagramIcon } => !!s.href);

  const col = (title: string, items: Item[]) => (
    <nav aria-label={title}>
      <p className={headCls}>{title}</p>
      <ul className="mt-2">{items.map((i) => <li key={i.href}><Link href={i.href} className={linkCls}>{i.label}</Link></li>)}</ul>
    </nav>
  );

  return (
    <footer className="border-t border-line bg-surface bg-no-repeat px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-8 [background-image:var(--wave-br)] [background-position:right_bottom] [background-size:min(28%,160px)_auto]">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Logo logoUrl={settings.logoUrl} tone="dark" size="sm" />
          <Suspense fallback={null}><LanguageSwitcher label={tPg("language")} /></Suspense>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
          {col(t("shop"), shop)}
          {col(t("help"), help)}
          <nav aria-label={t("legal")}>
            <p className={headCls}>{t("legal")}</p>
            <ul className="mt-2">
              {legalLinks.map((i) => <li key={i.href}><Link href={i.href} className={linkCls}>{i.label}</Link></li>)}
              <li className="text-[14px] text-ink-2"><PrivacyPreferencesButton label={t("privacyPrefs")} plain /></li>
            </ul>
          </nav>
          {social.length > 0 && (
            <nav aria-label={t("social")}>
              <p className={headCls}>{t("social")}</p>
              <ul className="mt-2">
                {social.map(({ href, label, Icon }) => (
                  <li key={label}>
                    <a href={href} target="_blank" rel="noopener noreferrer" className={`${linkCls} gap-2`}>
                      <Icon aria-hidden="true" size={18} strokeWidth={1.5} /> {label}<span className="sr-only"> ({tPg("newTab")})</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        <div className="hairline-gold mt-6" />
        <p className="mt-4 text-[12px] leading-[1.5] text-ink-2">{t("operator")}</p>
        <p className="mt-1 text-[12px] text-ink-2">{t("rights", { year })}</p>
        {settings.isDemo && <p className="mt-1 text-[12px] text-ink-3">{t("demo")}</p>}
      </div>
    </footer>
  );
}
