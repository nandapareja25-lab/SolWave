import { getLocale, getTranslations } from "next-intl/server";
import { CircleHelp, Clock, Gem, Mail, MapPin, MessageCircle, Package, Store, Truck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatUSD } from "@/lib/money";
import { whatsappLink } from "@/lib/whatsapp";
import { callSecretRpc } from "@/server/supabase/rpc";
import { publicStorageUrl } from "@/server/supabase/store-repo";
import { getStoreSettings } from "@/server/catalog";
import { HeartRule } from "@/components/brand/HeartRule";
import { InstagramIcon } from "@/components/brand/SocialIcons";
import { AdsPurchase } from "@/components/tienda/AdsEvents";
import { ClearCartOnPaid, CopyText, PendingStatus } from "@/components/tienda/CheckoutReturn";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getTranslations("order");
  // Sin indexar y sin enviar la URL (que lleva la sesión de Stripe) a otros sitios.
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" as const };
}

type Item = { name: string; variant: string | null; quantity: number; total_cents: number; image: string | null };
type Receipt = {
  status: string; expired?: boolean; order_number?: number; total_cents?: number; email?: string; first_name?: string | null;
  subtotal_cents?: number; addons_cents?: number; discount_cents?: number; discount_code?: string | null; shipping_cents?: number; tax_cents?: number;
  delivery_mode?: "ship" | "local" | "pickup"; city?: string | null; eta?: { min: number | null; max: number | null } | null;
  local_days?: number[] | null; items?: Item[]; addons?: { name: string; quantity: number; total_cents: number }[];
} | null;

const FULL = { es: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] };
const DAYS = { es: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };

export default async function ThanksPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const [t, locale, settings] = await Promise.all([getTranslations("order"), getLocale(), getStoreSettings()]);
  const { session_id } = await searchParams;
  let r: Receipt = null;
  // Solo se acepta el identificador aleatorio de Stripe (no números de pedido que se puedan adivinar).
  if (session_id && /^cs_(test|live)_[A-Za-z0-9]{20,200}$/.test(session_id)) {
    try { r = await callSecretRpc<Receipt>("checkout_receipt", { p_session: session_id }); } catch { r = null; }
  }
  // Éxito SOLO si la base tiene el pedido con pago confirmado por el aviso firmado de Stripe.
  const paid = r?.status === "paid" && !!r.order_number;
  const pending = !paid && r?.status === "open";
  const instagram = settings.social.instagram;
  const wa = whatsappLink(settings.whatsappE164, t("helpWaMessage", { ref: session_id?.slice(-8) ?? "" }));
  const help = wa ?? (settings.contactEmail ? `mailto:${settings.contactEmail}` : null);

  if (paid && !r!.expired) return <Paid r={r!} t={t} locale={locale} wa={settings.whatsappE164} contact={settings.contactEmail} instagram={instagram} handle={settings.socialHandle} />;

  return (
    <div className="relative overflow-hidden">
      <Backdrop />
      <div className="relative mx-auto flex max-w-md flex-col items-center px-4 pb-24 pt-12 text-center md:pb-16">
        <div className="grid size-20 place-items-center rounded-full border border-line bg-surface shadow-[0_8px_24px_-12px_rgb(217_155_18/.45)]">
          {paid ? <Seal /> : pending ? <Clock aria-hidden="true" size={34} strokeWidth={1.5} className="text-gold-deep" /> : <CircleHelp aria-hidden="true" size={34} strokeWidth={1.5} className="text-gold-deep" />}
        </div>
        {paid ? (
          <>
            <ClearCartOnPaid />
            <h1 className="rise mt-6 font-display text-[28px] leading-tight">{t("expiredTitle", { n: r!.order_number! })}</h1>
            <p className="rise rise-1 mt-2 text-[15px] text-ink-2">{t("expiredBody")}</p>
            <Link href={`/mi-pedido?n=${r!.order_number}`} className="press mt-8 flex h-12 w-full items-center justify-center rounded-[8px] btn-primary text-[15px] font-semibold">{t("viewOrder")}</Link>
          </>
        ) : pending ? (
          <>
            <h1 className="rise mt-6 font-display text-[28px] leading-tight">{t("pendingTitle")}</h1>
            <p className="rise rise-1 mt-2 text-[15px] text-ink-2">{t("pendingBody")}</p>
            <PendingStatus auto={t("pendingAuto")} slow={t("pendingSlow")} retry={t("retry")} note={t("pendingLate")} />
          </>
        ) : (
          <>
            <h1 className="rise mt-6 font-display text-[28px] leading-tight">{t("unknownTitle")}</h1>
            <p className="rise rise-1 mt-2 text-[15px] text-ink-2">{t("unknownBody")}</p>
          </>
        )}
        {!paid && help && (
          <a href={help} {...(wa ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="press mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-[8px] btn-primary text-[15px] font-semibold">
            {wa ? <MessageCircle aria-hidden="true" size={18} /> : <Mail aria-hidden="true" size={18} />}{wa ? t("helpWa") : t("helpEmail")}
          </a>
        )}
        <Link href="/tienda" className={`press ${!paid && help ? "mt-3" : "mt-8"} flex h-12 w-full items-center justify-center rounded-[8px] btn-secondary text-[15px] font-semibold`}>{t("keepShopping")}</Link>
      </div>
    </div>
  );
}

type TFn = Awaited<ReturnType<typeof getTranslations<"order">>>;

function Paid({ r, t, locale, wa, contact, instagram, handle }: { r: NonNullable<Receipt>; t: TFn; locale: string; wa: string | null; contact: string | null; instagram?: string; handle: string | null }) {
  const lang = locale === "en" ? "en" : "es";
  const mode = r.delivery_mode ?? "ship";
  const handed = mode === "local" || mode === "pickup";
  const waUrl = handed ? whatsappLink(wa, t("waMessage", { n: r.order_number! })) : null;
  const fixWa = whatsappLink(wa, t("fixMessage", { n: r.order_number! }));
  const helpUrl = fixWa ?? (contact ? `mailto:${contact}?subject=${encodeURIComponent(t("fixMessage", { n: r.order_number! }))}` : null);
  const ld = [...(r.local_days ?? [])].sort();
  const consecutive = ld.length > 2 && ld.every((d, i) => i === 0 || d === ld[i - 1]! + 1);
  const days = consecutive ? (lang === "en" ? `${FULL.en[ld[0]!]} to ${FULL.en[ld[ld.length - 1]!]}` : `de ${FULL.es[ld[0]!]} a ${FULL.es[ld[ld.length - 1]!]}`) : ld.map((d) => DAYS[lang][d]).filter(Boolean).join(", ");
  const eta = r.eta && r.eta.min != null && r.eta.max != null
    ? (r.eta.min === r.eta.max ? t("etaShipOne", { n: r.eta.min }) : t("etaShip", { min: r.eta.min, max: r.eta.max })) : null;
  const ModeIcon = mode === "pickup" ? Store : mode === "local" ? Package : Truck;
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? "mt-1 border-t border-line pt-3 text-[20px] font-semibold" : "text-[13px]"}`}>
      <dt className={strong ? "" : "text-ink-2"}>{label}</dt><dd className="tabular">{value}</dd>
    </div>
  );

  return (
    <div className="relative overflow-hidden">
      <ClearCartOnPaid />
      <AdsPurchase orderNumber={r.order_number!} valueCents={(r.subtotal_cents ?? 0) + (r.addons_cents ?? 0) - (r.discount_cents ?? 0)} />
      <Backdrop />
      <div className="relative mx-auto max-w-5xl px-4 pb-24 pt-10 md:pb-16 md:pt-14">
        {/* Encabezado de marca + confirmación */}
        <header className="flex flex-col items-center text-center">
          <div className="grid size-20 place-items-center rounded-full border border-line bg-surface shadow-[0_8px_24px_-12px_rgb(217_155_18/.45)]"><Seal /></div>
          <h1 className="rise mt-5 font-display text-[30px] leading-tight md:text-[38px]">
            {r.first_name ? t("hello", { name: r.first_name }) : t("helloAnon")}
          </h1>
          <p className="rise rise-1 mt-2 max-w-md text-[15px] text-ink-2">{t("paidLead")}</p>
          <p className="rise rise-2 mt-4 inline-flex items-center gap-2 rounded-full py-1 pl-4 pr-2 border border-line bg-surface text-[13px]">
            <span className="text-ink-2">{t("orderLabel")}</span><span className="tabular font-semibold">#{r.order_number}</span>
            <CopyText text={String(r.order_number)} label={t("copy")} done={t("copied")} failed={t("copyFailed", { n: r.order_number! })} />
          </p>
          <HeartRule className="mt-6 w-40 text-gold" />
        </header>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-[1.4fr_1fr] md:items-start">
          {/* Piezas */}
          <section className="rise rise-2 min-w-0 rounded-[16px] border border-line bg-surface p-4 md:p-6" aria-labelledby="pieces">
            <h2 id="pieces" className="font-display text-[20px]">{t("yourPieces")}</h2>
            <ul className="mt-4 flex flex-col gap-4">
              {(r.items ?? []).map((i, k) => {
                const src = publicStorageUrl("product-media", i.image);
                return (
                  <li key={k} className="flex items-center gap-3">
                    <div className="size-[72px] shrink-0 overflow-hidden rounded-[8px] border border-line bg-cream">
                      {/* eslint-disable-next-line @next/next/no-img-element -- miniaturas ya optimizadas en Storage */}
                      {src ? <img src={src} alt={i.name} width={72} height={72} loading="lazy" className="size-full object-cover" />
                        : <span className="grid size-full place-items-center text-gold-deep"><Gem aria-hidden="true" size={24} strokeWidth={1.4} /></span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[15px] font-medium">{i.name}</p>
                      <p className="text-[13px] text-ink-2">{[i.variant, t("qty", { n: i.quantity })].filter(Boolean).join(" · ")}</p>
                    </div>
                    <p className="tabular text-[15px]">{formatUSD(i.total_cents)}</p>
                  </li>
                );
              })}
              {(r.addons ?? []).map((a, k) => (
                <li key={`a${k}`} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-ink-2">{a.name} × {a.quantity}</span><span className="tabular">{formatUSD(a.total_cents)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-5 flex flex-col gap-2 rounded-[8px] bg-pink-soft/60 p-4">
              {row(t("subtotal"), formatUSD((r.subtotal_cents ?? 0) + (r.addons_cents ?? 0)))}
              {(r.discount_cents ?? 0) > 0 && row(r.discount_code ? t("discountCode", { code: r.discount_code }) : t("discount"), `−${formatUSD(r.discount_cents!)}`)}
              {row(t("shipping"), (r.shipping_cents ?? 0) > 0 ? formatUSD(r.shipping_cents!) : t("free"))}
              {(r.tax_cents ?? 0) > 0 && row(t("tax"), formatUSD(r.tax_cents!))}
              {row(t("total"), formatUSD(r.total_cents ?? 0), true)}
            </dl>
          </section>

          <div className="flex min-w-0 flex-col gap-4">
            {/* Entrega */}
            <section className="rise rise-3 rounded-[16px] border border-line bg-surface p-4 md:p-6" aria-labelledby="delivery">
              <h2 id="delivery" className="font-display text-[20px]">{t("deliveryTitle")}</h2>
              <div className="mt-3 flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-pink-soft text-gold-deep"><ModeIcon aria-hidden="true" size={20} strokeWidth={1.6} /></span>
                <div className="text-[13px]">
                  <p className="text-[15px] font-semibold">{mode === "pickup" ? t("modePickup") : mode === "local" ? t("modeLocal") : t("modeShip")}</p>
                  {mode === "ship" && r.city && <p className="mt-0.5 inline-flex items-center gap-1 text-ink-2"><MapPin aria-hidden="true" size={14} />{t("shipTo", { city: r.city })}</p>}
                  <p className="mt-1 text-ink-2">{handed ? t("etaLocal", { days: days || "—" }) : eta}</p>
                </div>
              </div>
              {!handed && helpUrl && (
                <a href={helpUrl} {...(fixWa ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="mt-2 inline-flex min-h-11 items-center text-[13px] font-medium underline underline-offset-4">{t("somethingWrong")}</a>
              )}
              {waUrl && (
                <a href={waUrl} target="_blank" rel="noopener noreferrer" className="press mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[8px] btn-secondary text-[15px] font-semibold">
                  <MessageCircle aria-hidden="true" size={18} />{t("waCoordinate")}
                </a>
              )}
            </section>

            {/* Correo */}
            <p className="rise rise-4 flex gap-3 rounded-[16px] bg-pink-soft p-4 text-[13px]">
              <Mail aria-hidden="true" size={20} strokeWidth={1.6} className="mt-0.5 shrink-0 text-gold-deep" />
              <span className="min-w-0 break-words">{t("emailNotice", { email: r.email ?? "" })}</span>
            </p>

            {/* Acciones */}
            <div className="rise rise-4 flex flex-col gap-3">
              <Link href={`/mi-pedido?n=${r.order_number}`} className="press flex h-12 items-center justify-center rounded-[8px] btn-primary text-[15px] font-semibold">{t("viewOrder")}</Link>
              <Link href="/tienda" className="press flex h-12 items-center justify-center rounded-[8px] btn-secondary text-[15px] font-semibold">{t("keepShopping")}</Link>
              {instagram && (
                <a href={instagram} target="_blank" rel="noopener noreferrer" className="press inline-flex h-11 items-center justify-center gap-2 text-[13px] font-medium underline-offset-4 hover:underline">
                  <InstagramIcon size={18} />{t("instagram")}{handle ? ` · ${handle}` : ""}
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Sello dorado que se dibuja (respeta "reducir movimiento"). */
function Seal() {
  return (
    <svg className="seal text-gold-deep" width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
      <circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16 27l7 7 13-15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Fondo con ondas rosa/dorado de las tarjetas MAXLO. */
function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="absolute -left-6 -top-6 h-40 w-52 bg-no-repeat opacity-80 md:h-56 md:w-72" style={{ backgroundImage: "var(--wave-tl)", backgroundSize: "contain" }} />
      <div className="absolute -bottom-6 -right-6 h-40 w-52 bg-no-repeat opacity-80 md:h-56 md:w-72" style={{ backgroundImage: "var(--wave-br)", backgroundSize: "contain" }} />
    </div>
  );
}
