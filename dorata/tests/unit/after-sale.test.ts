import { describe, expect, it } from "vitest";
import { addBusinessDays, claimDeadline, returnNextSteps } from "@/lib/after-sale";

describe("addBusinessDays", () => {
  it("salta fines de semana", () => {
    expect(addBusinessDays("2026-12-04", 5)).toBe("2026-12-11"); // vie → vie
    expect(addBusinessDays("2026-12-05", 1)).toBe("2026-12-07"); // sáb → lun
    expect(addBusinessDays("2026-12-07", 2)).toBe("2026-12-09");
  });
});

describe("claimDeadline", () => {
  const base = { created_at: "2026-12-07T15:00:00Z", piece_received_on: null };
  it("nuevo: responder en 2 días hábiles", () => {
    expect(claimDeadline({ ...base, status: "submitted" }, "2026-12-07")).toEqual({ label: "Responder antes del", due: "2026-12-09", tone: "ok" });
    expect(claimDeadline({ ...base, status: "submitted" }, "2026-12-08")?.tone).toBe("soon");
    expect(claimDeadline({ ...base, status: "submitted" }, "2026-12-10")?.tone).toBe("late");
  });
  it("en revisión: 15 días hábiles desde que llega la pieza", () => {
    expect(claimDeadline({ ...base, status: "approved" }, "2026-12-08")?.label).toBe("Esperando la pieza");
    expect(claimDeadline({ ...base, status: "approved", piece_received_on: "2026-12-07" }, "2026-12-08")?.due).toBe("2026-12-28");
  });
  it("cerrado: sin plazo", () => {
    expect(claimDeadline({ ...base, status: "resolved" })).toBeNull();
    expect(claimDeadline({ ...base, status: "rejected" })).toBeNull();
  });
});

describe("returnNextSteps", () => {
  it("una devolución termina en reembolso; un cambio en cambio entregado", () => {
    expect(returnNextSteps({ kind: "return", status: "requested" })).toEqual(["approved", "rejected"]);
    expect(returnNextSteps({ kind: "return", status: "approved" })).toEqual(["received", "refunded", "closed"]);
    expect(returnNextSteps({ kind: "exchange", status: "received" })).toEqual(["exchanged", "closed"]);
    expect(returnNextSteps({ kind: "exchange", status: "exchanged" })).toEqual([]);
  });
});
