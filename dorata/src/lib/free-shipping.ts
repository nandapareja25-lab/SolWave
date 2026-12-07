/**
 * Envío gratis en el carrito: mismo criterio que checkout_start en el servidor (que es la autoridad final):
 * el mínimo se mide DESPUÉS del descuento, o el código incluye envío gratis.
 */
export function qualifiesFreeShipping(jewelryCents: number, discountCents: number, freeOverCents: number | null, couponFreeShip = false): boolean {
  if (couponFreeShip) return true;
  if (freeOverCents == null) return false;
  return Math.max(0, jewelryCents - discountCents) >= freeOverCents;
}
