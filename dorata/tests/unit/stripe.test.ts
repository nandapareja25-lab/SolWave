import { describe, expect, it } from "vitest";
import { hmacHex, stripeForm, verifyStripeSignature } from "@/lib/stripe-signature";

const SECRET = "whsec_test_secret";
const BODY = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });

describe("firma de avisos de Stripe", () => {
  it("acepta una firma correcta y reciente", async () => {
    const t = 1_700_000_000;
    const sig = await hmacHex(SECRET, `${t}.${BODY}`);
    expect(await verifyStripeSignature(BODY, `t=${t},v1=${sig}`, SECRET, t + 10)).toBe(true);
  });
  it("rechaza cuerpo alterado, secreto distinto, firma vieja o encabezado vacío", async () => {
    const t = 1_700_000_000;
    const sig = await hmacHex(SECRET, `${t}.${BODY}`);
    expect(await verifyStripeSignature(BODY.replace("evt_1", "evt_2"), `t=${t},v1=${sig}`, SECRET, t)).toBe(false);
    expect(await verifyStripeSignature(BODY, `t=${t},v1=${sig}`, "otro", t)).toBe(false);
    expect(await verifyStripeSignature(BODY, `t=${t},v1=${sig}`, SECRET, t + 301)).toBe(false);
    expect(await verifyStripeSignature(BODY, null, SECRET, t)).toBe(false);
    expect(await verifyStripeSignature(BODY, `t=${t}`, SECRET, t)).toBe(false);
  });
  it("acepta si una de varias firmas v1 coincide (rotación de secreto)", async () => {
    const t = 1_700_000_000;
    const sig = await hmacHex(SECRET, `${t}.${BODY}`);
    expect(await verifyStripeSignature(BODY, `t=${t},v1=${"0".repeat(64)},v1=${sig}`, SECRET, t)).toBe(true);
  });
});

describe("formulario de Stripe", () => {
  it("codifica objetos y listas anidadas y omite vacíos", () => {
    const f = stripeForm({ mode: "payment", line_items: [{ quantity: 2, price_data: { unit_amount: 2500 } }], discounts: undefined, expand: ["a", "b"] });
    expect(f.get("mode")).toBe("payment");
    expect(f.get("line_items[0][quantity]")).toBe("2");
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe("2500");
    expect(f.get("expand[1]")).toBe("b");
    expect(f.has("discounts")).toBe(false);
  });
});
