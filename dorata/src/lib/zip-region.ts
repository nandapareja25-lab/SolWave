/**
 * Envíos USPS solo a los 48 estados continentales (decisión de la dueña, dic-2026).
 * Bloquea por los 3 primeros dígitos del ZIP: Puerto Rico e Islas Vírgenes (006-009), militares AE (090-098),
 * AA (340) y AP (962-966), Hawái/Samoa (967-968), Guam y Pacífico (969) y Alaska (995-999).
 */
const BLOCKED_PREFIX: [number, number][] = [[6, 9], [90, 98], [340, 340], [962, 969], [995, 999]];
export const NON_CONTIGUOUS_STATES = new Set(["AK", "HI", "PR", "VI", "GU", "AS", "MP", "AA", "AE", "AP", "FM", "MH", "PW", "UM"]);

export function isContiguousZip(zip: string): boolean {
  if (!/^\d{5}$/.test(zip)) return false;
  const p = Number(zip.slice(0, 3));
  return !BLOCKED_PREFIX.some(([a, b]) => p >= a && p <= b);
}

/** ¿El estado de la dirección de envío está fuera de los 48 continentales? (US + código de 2 letras). */
export function isOutsideContiguous(country: string | null | undefined, state: string | null | undefined): boolean {
  if (country && country.toUpperCase() !== "US") return true;
  return !!state && NON_CONTIGUOUS_STATES.has(state.toUpperCase());
}
