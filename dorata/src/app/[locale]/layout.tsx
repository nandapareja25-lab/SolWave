import { configuredSiteUrl } from "@/lib/site";
import { ogLocale } from "@/lib/seo";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { fontVariables } from "@/lib/fonts";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { SvgDefs } from "@/components/brand/SvgDefs";
import "../globals.css";

/**
 * Etiqueta de Google en modo de consentimiento AVANZADO: se carga en todas las páginas con TODO denegado
 * (sin cookies de publicidad ni de estadísticas). Cuando la clienta acepta «Marketing», CookieConsent
 * actualiza el permiso y recién ahí se guardan cookies. Va en el HTML para que Google pueda detectarla.
 */
const GOOGLE_TAG = "AW-18618187485";
const GOOGLE_TAG_INIT = `(function(){var n=navigator;if(n.globalPrivacyControl||n.doNotTrack==='1'||window.doNotTrack==='1')return;try{if(localStorage.getItem('maxlo_no_stats'))return;}catch(e){}window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',wait_for_update:500});gtag('set','ads_data_redaction',true);window.__maxloConsent=true;gtag('js',new Date());gtag('config','${GOOGLE_TAG}');var s=document.createElement('script');s.id='trk-google-ads';s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${GOOGLE_TAG}';document.head.appendChild(s);})();`;


export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const site = configuredSiteUrl(); // sin dominio definitivo no se inventa uno
  return {
    ...(site ? { metadataBase: new URL(site) } : {}),
    title: { default: t("title"), template: "%s · Maxlo" },
    description: t("description"),
    openGraph: { siteName: "Maxlo", locale: ogLocale(locale), type: "website", title: t("title"), description: t("description") },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: "#FFFFFF", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <html lang={locale} className={`${fontVariables} tienda`}>
      <head>
        <script id="google-tag-init" dangerouslySetInnerHTML={{ __html: GOOGLE_TAG_INIT }} />
      </head>
      <body className="min-h-dvh bg-ivory text-ink antialiased">
        <SvgDefs />
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
