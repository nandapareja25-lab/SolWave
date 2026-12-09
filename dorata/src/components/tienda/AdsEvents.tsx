"use client";

import { useEffect } from "react";
import { adsEvent, adsPurchaseConversion, cents, CONSENT_CHANGED_EVENT, type AdsItem } from "./analytics";

/** Repite el intento si la clienta acepta marketing estando ya en la página (el banner puede estar abierto). */
function whenAllowed(send: () => boolean) {
  if (send()) return () => {};
  const retry = () => { if (send()) window.removeEventListener(CONSENT_CHANGED_EVENT, retry); };
  window.addEventListener(CONSENT_CHANGED_EVENT, retry);
  return () => window.removeEventListener(CONSENT_CHANGED_EVENT, retry);
}

/** view_item: ficha de producto. item_id = id de la variante, igual que en el catálogo de Merchant Center. */
export function AdsViewItem({ item }: { item: AdsItem & { price: number } }) {
  useEffect(() => whenAllowed(() => adsEvent("view_item", { currency: "USD", value: item.price, items: [item] })),
    [item.item_id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * purchase: SOLO se monta cuando la base confirmó el pago con el aviso firmado de Stripe (página de gracias).
 * value = ingreso neto de productos (joyas + bolsas de regalo − descuento), sin envío ni impuestos, en USD.
 * transaction_id = número de pedido; además se recuerda en el navegador para no repetirlo al recargar.
 */
export function AdsPurchase({ orderNumber, valueCents }: { orderNumber: number; valueCents: number }) {
  useEffect(() => {
    const key = `maxlo_ads_tx_${orderNumber}`;
    try { if (localStorage.getItem(key)) return; } catch { /* sin almacenamiento: Google Ads igual descarta repetidos por transaction_id */ }
    return whenAllowed(() => {
      const sent = adsEvent("purchase", { currency: "USD", value: cents(Math.max(0, valueCents)), transaction_id: String(orderNumber), items: [] });
      if (sent) adsPurchaseConversion(cents(Math.max(0, valueCents)), String(orderNumber));
      if (sent) { try { localStorage.setItem(key, "1"); } catch { /* bloqueado */ } }
      return sent;
    });
  }, [orderNumber, valueCents]);
  return null;
}
