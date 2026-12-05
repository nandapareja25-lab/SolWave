import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { orderConfirmationEmail, orderShippedEmail } from "@/server/email";

const o = {
  order_number: 1042, email: "ana@test.com", name: "Ana <b>Ruiz</b>", subtotal_cents: 9000, discount_cents: 900, shipping_cents: 0, tax_cents: 50, total_cents: 8150,
  shipping_address: { name: "Ana", line1: "1 Main St", line2: null, city: "Miami", state: "FL", postal_code: "33101" },
  items: [{ name: "Topos", variant: null, quantity: 2, total_cents: 5000, warranty_months: 48 }],
  shipment: { carrier: "USPS", tracking_number: "9400", tracking_url: "https://tools.usps.com/x" },
  store: { contact_email: "hola@maxlo.test", whatsapp: "+13055550100", legal_name: "Maxlo LLC" },
};

describe("correos de pedido", () => {
  it("confirmación: número, total, garantía y nombre escapado", () => {
    const m = orderConfirmationEmail(o);
    expect(m.subject).toBe("Recibimos tu pedido #1042");
    expect(m.html).toContain("$81.50");
    expect(m.html).toContain("4 años");
    expect(m.html).not.toContain("<b>Ruiz</b>");
    expect(m.html).toContain("Gratis");
  });
  it("envío: botón de seguimiento", () => {
    const m = orderShippedEmail(o);
    expect(m.html).toContain('href="https://tools.usps.com/x"');
    expect(m.html).toContain("guía 9400");
  });
  it("en inglés si compró en /en, con la bolsa de regalo", () => {
    const m = orderConfirmationEmail({ ...o, locale: "en" as const, addons: [{ name: "Gift bag", quantity: 2, total_cents: 598 }], total_cents: 8748 });
    expect(m.subject).toBe("We received your order #1042");
    expect(m.html).toContain('lang="en"');
    expect(m.html).toContain("Gift bag × 2");
    expect(m.html).toContain("4 years");
    expect(m.html).toContain("$95.98"); // subtotal joyas + bolsas
  });
});
