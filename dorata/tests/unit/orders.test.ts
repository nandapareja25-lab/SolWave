import { describe, expect, it } from "vitest";
import { orderActions } from "@/lib/orders";

const base = { channel: "web" as const, total_cents: 5000, refunded_cents: 0, packaged_at: null };

describe("acciones de un pedido", () => {
  it("pagado: preparar, empacar, enviar y reembolsar; no cancelar sin reembolso", () => {
    const a = orderActions({ ...base, status: "paid", payment_status: "paid" });
    expect(a).toMatchObject({ prepare: true, pack: true, ship: true, deliver: false, cancel: false, refund: true, refundableCents: 5000 });
  });
  it("sin pagar: cobrar o cancelar, nunca reembolsar", () => {
    const a = orderActions({ ...base, channel: "instagram", status: "pending", payment_status: "unpaid" });
    expect(a).toMatchObject({ markPaid: true, cancel: true, refund: false, ship: false });
  });
  it("en persona se entrega sin envío; ya empacado no se empaca otra vez", () => {
    const a = orderActions({ ...base, channel: "in_person", status: "preparing", payment_status: "paid", packaged_at: "2026-12-04" });
    expect(a).toMatchObject({ ship: false, deliver: true, pack: false });
  });
  it("reembolso parcial: solo queda lo no devuelto", () => {
    const a = orderActions({ ...base, refunded_cents: 1200, status: "delivered", payment_status: "partially_refunded" });
    expect(a.refundableCents).toBe(3800);
  });
});
