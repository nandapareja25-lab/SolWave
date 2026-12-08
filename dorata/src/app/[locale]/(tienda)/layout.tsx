import { getLocale, getTranslations } from "next-intl/server";
import { AnnouncementBar } from "@/components/tienda/AnnouncementBar";
import { Header } from "@/components/tienda/Header";
import { Footer } from "@/components/tienda/Footer";
import { CartProvider } from "@/components/tienda/CartProvider";
import { CartDrawer } from "@/components/tienda/CartDrawer";
import { CookieConsent } from "@/components/tienda/CookieConsent";
import { AnalyticsTracker } from "@/components/tienda/AnalyticsTracker";
import { WhatsAppFab } from "@/components/tienda/WhatsAppFab";
import { LocaleMemory } from "@/components/tienda/LocaleMemory";
import { OfflineNotice } from "@/components/tienda/OfflineNotice";
import { cartRecoveryEnabled, getAnnouncement, getCookiePolicyVersion, getLegalPages, getStoreAddons, getStoreModeInfo, getStoreOffer, getStoreSettings, getTrackingConfig } from "@/server/catalog";
import { cookieLabels, cartLabels } from "@/components/tienda/labels";
import { checkoutAccess } from "@/server/checkout";
import { deliveryConfig } from "@/server/shipping";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const tPg = await getTranslations("pages");
  const [announcement, settings, tAnn, tSys, policyVersion, integrations, mode, legal] = await Promise.all([
    getAnnouncement(locale), getStoreSettings(), getTranslations("announcement"), getTranslations("system"),
    getCookiePolicyVersion(), getTrackingConfig(), getStoreModeInfo(), getLegalPages(),
  ]);
  // Venta activa, o vista previa del dueño con Stripe en modo prueba (compras de prueba sin abrir la tienda).
  const access = await checkoutAccess();
  const showCart = mode.canSell || access.allowed;
  return (
    <CartProvider>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2">{tPg("skip")}</a>
      <AnnouncementBar announcement={announcement} serverNow={Date.now()} labels={{ region: tAnn("region"), pause: tAnn("pause"), play: tAnn("play") }} />
      <Header canSell={showCart} />
      <AnalyticsTracker />
      <main id="contenido" className="min-h-[60dvh]">{children}</main>
      <Footer />
      {showCart && <CartDrawer labels={await cartLabels()} checkoutEnabled={access.allowed} preview={access.preview} certificatesReady={mode.certificatesReady} packagingNote={settings.packagingNote ? (locale === "en" ? settings.packagingNote.en ?? settings.packagingNote.es : settings.packagingNote.es) : null} giftBag={(await getStoreAddons()).find((a) => a.code === "gift_bag") ?? null}
        delivery={access.allowed ? await deliveryConfig(locale === "en" ? "en" : "es") : null} offer={access.allowed ? await getStoreOffer() : null} recovery={access.allowed ? await cartRecoveryEnabled() : false} />}
      <CookieConsent labels={await cookieLabels()} policyVersion={policyVersion} integrations={integrations} policyHref={legal.some((p) => p.slug === "cookies") ? "/cookies" : null} />
      <WhatsAppFab e164={settings.whatsappE164} message={tPg("waHello")} label={tPg("waLabel")} />
      <OfflineNotice label={tSys("offline")} />
      <LocaleMemory />
    </CartProvider>
  );
}
