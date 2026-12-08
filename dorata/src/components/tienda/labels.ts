import "server-only";
import { getTranslations } from "next-intl/server";
import type { CookieLabels } from "./CookieConsent";
import type { CartLabels } from "./CartDrawer";
import type { NewsletterLabels } from "./NewsletterForm";
import { getLegalPages } from "@/server/catalog";

export async function cookieLabels(): Promise<CookieLabels> {
  const t = await getTranslations("cookies");
  const keys = ["title", "body", "policy", "acceptAll", "rejectAll", "configure", "close", "current", "save", "saved", "essential", "essentialBody", "analytics", "analyticsBody", "marketing", "marketingBody", "personalization", "personalizationBody", "gpc"] as const;
  return Object.fromEntries(keys.map((k) => [k, t(k)])) as CookieLabels;
}

export async function cartLabels(): Promise<CartLabels> {
  const [t, p] = await Promise.all([getTranslations("cart"), getTranslations("product")]);
  return {
    title: t("title"), close: t("close"), emptyTitle: t("emptyTitle"), emptyBody: t("emptyBody"), emptyCta: t("emptyCta"),
    subtotal: t("subtotal"), shippingNote: t("shippingNote"), checkout: t("checkout"), checkoutSoon: t("checkoutSoon"),
    remove: t.raw("remove") as string, policies: t("policies"), decrease: p("decrease"), increase: p("increase"), quantity: p("quantity"),
    removed: t.raw("removed") as string, undo: t("undo"), trustCert: t("trustCert"), trustWarranty: t("trustWarranty"),
    discountLabel: t("discountLabel"), couponApply: t("couponApply"), couponApplying: t("couponApplying"), couponApplied: t.raw("couponApplied") as string, couponRemove: t("couponRemove"), couponLine: t.raw("couponLine") as string, couponFreeShip: t("couponFreeShip"), couponEmailHint: t("couponEmailHint"), inApp: { body: t.raw("inAppBody") as string, openChrome: t("inAppChrome"), copyLink: t("inAppCopy"), copied: t("inAppCopied"), iosSteps: t("inAppIos") }, offerEmail: t("offerEmail"), offerEmailLabel: t("offerEmailLabel"), offerFirst: t("offerFirst"), offerAny: t("offerAny"), offerBody: t.raw("offerBody") as string, offerMin: t.raw("offerMin") as string, offerUse: t.raw("offerUse") as string, offerLeft: t.raw("offerLeft") as string, recovery: { label: t("recoveryLabel"), help: t("recoveryHelp"), email: t("recoveryEmail"), saved: t("recoverySaved"), error: t("recoveryError"), invalid: t("recoveryInvalid") }, emailLabel: t("emailLabel"), emailHelp: t("emailHelp"), opening: t("opening"),
    error: t("error"), secureNote: t("secureNote"), previewNote: t("previewNote"),
    giftTitle: t("giftTitle"), giftBoxIncluded: t("giftBoxIncluded"), giftEach: t("giftEach"), giftSoldOut: t("giftSoldOut"),
    giftLine: t.raw("giftLine") as string, jewelrySubtotal: t("jewelrySubtotal"),
    taxNote: t("taxNote"), estimatedTotal: t("estimatedTotal"),
    delivery: {
      deliveryTitle: t("deliveryTitle"), shipOption: t("shipOption"), pickupOption: t("pickupOption"), zipLabel: t("zipLabel"),
      zipHelp: t("zipHelp"), calculating: t("calculating"), shippingLine: t("shippingLine"), shippingEta: t.raw("shippingEta") as string,
      free: t("free"), freeHint: t.raw("freeHint") as string, freeUnlocked: t("freeUnlocked"), zipInvalid: t("zipInvalid"), shipUnavailable: t("shipUnavailable"),
      zipNeeded: t("zipNeeded"), shipNotContiguous: t("shipNotContiguous"), shipZipHelp: t("shipZipHelp"), pickupLine: t.raw("pickupLine") as string, pickupDefault: t("pickupDefault"),
      localOption: t("localOption"), localArea: t.raw("localArea") as string, deliverChoice: t("deliverChoice"), pickupChoice: t("pickupChoice"),
      localZipLabel: t("localZipLabel"), localInside: t.raw("localInside") as string, localOutside: t.raw("localOutside") as string, localBlocked: t("localBlocked"),
      localMin: t.raw("localMin") as string, localMinShort: t.raw("localMinShort") as string, localShortNote: t("localShortNote"), localInsideShort: t("localInsideShort"), pickupFree: t("pickupFree"),
      nearDays: t.raw("nearDays") as string, dayNames: t("dayNames"),
    },
  };
}

export async function newsletterLabels(waitlist = false): Promise<NewsletterLabels> {
  const [t, legal] = await Promise.all([getTranslations("newsletter"), getLegalPages()]);
  const privacy = legal.find((p) => p.kind === "privacy");
  return {
    privacyHref: privacy ? `/${privacy.slug}` : null, privacyWord: t("privacyWord"),
    label: t("label"), placeholder: t("placeholder"), submit: waitlist ? t("waitlistSubmit") : t("submit"), submitting: t("submitting"),
    success: waitlist ? t("waitlistSuccess") : t("success"), invalid: t("invalid"), unavailable: t("unavailable"), legal: t("legal"), offline: t("offline"),
  };
}
