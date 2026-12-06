import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { hmacHex } from "@/lib/stripe-signature";
import { toCents, uspsTrackingUrl, verifyEasyPostSignature } from "@/server/easypost";
import { labelDiff } from "@/lib/shipping-labels";
import { orderActions } from "@/lib/orders";

const SECRET = "ep_webhook_secret";
const BODY = JSON.stringify({ id: "evt_1", description: "tracker.updated", result: { object: "Tracker", status: "in_transit" } });

describe("firma de avisos de EasyPost", () => {
  it("acepta la firma correcta", async () => {
    const sig = await hmacHex(SECRET, BODY);
    expect(await verifyEasyPostSignature(BODY, `hmac-sha256-hex=${sig}`, SECRET)).toBe(true);
  });
  it("rechaza cuerpo alterado, firma ausente o formato raro", async () => {
    const sig = await hmacHex(SECRET, BODY);
    expect(await verifyEasyPostSignature(BODY.replace("in_transit", "delivered"), `hmac-sha256-hex=${sig}`, SECRET)).toBe(false);
    expect(await verifyEasyPostSignature(BODY, null, SECRET)).toBe(false);
    expect(await verifyEasyPostSignature(BODY, sig, SECRET)).toBe(false);
    expect(await verifyEasyPostSignature(BODY, `hmac-sha256-hex=${sig}`, "")).toBe(false);
  });
});

describe("montos y enlaces de etiquetas", () => {
  it("convierte la tarifa de EasyPost (texto en dólares) a centavos sin errores de redondeo", () => {
    expect(toCents("5.40")).toBe(540);
    expect(toCents("4.75")).toBe(475);
    expect(toCents("10.1")).toBe(1010);
  });
  it("enlace de seguimiento de USPS", () => {
    expect(uspsTrackingUrl("9400 1")).toBe("https://tools.usps.com/go/TrackConfirmAction?tLabels=9400%201");
  });
  it("diferencia entre etiqueta y envío cobrado", () => {
    expect(labelDiff(540, 540)).toEqual({ cents: 0, text: "Sin diferencia" });
    expect(labelDiff(612, 540).cents).toBe(72);
    expect(labelDiff(612, 0).text).toMatch(/gratis/i);
    expect(labelDiff(500, 540).cents).toBe(-40);
  });
});

describe("recogida local", () => {
  it("se entrega en mano: no se envía", () => {
    const a = orderActions({ channel: "web", total_cents: 5000, refunded_cents: 0, packaged_at: null, status: "paid", payment_status: "paid", delivery_mode: "pickup" });
    expect(a).toMatchObject({ ship: false, deliver: true });
  });
  it("entrega local: también se entrega en mano, sin etiqueta", () => {
    const a = orderActions({ channel: "web", total_cents: 5000, refunded_cents: 0, packaged_at: null, status: "paid", payment_status: "paid", delivery_mode: "local" });
    expect(a).toMatchObject({ ship: false, deliver: true });
  });
});
