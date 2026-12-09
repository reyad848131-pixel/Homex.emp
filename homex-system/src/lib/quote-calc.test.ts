import { describe, it, expect } from "vitest";
import { sanitizeItem, computeQuoteTotals, spreadAdditionalFee } from "./quote-calc";

describe("sanitizeItem", () => {
  it("recomputes lineTotal from quantity/unitPrice/extras and ignores the client value", () => {
    const item = sanitizeItem(
      { categoryId: "c1", quantity: 2, unitPrice: 10, extras: 5, lineTotal: 1 /* tampered */ },
      0
    );
    expect(item.lineTotal).toBe(25); // 2*10 + 5, not the sent 1
  });

  it("keeps a fractional quantity (metre-based items like 1.5)", () => {
    const item = sanitizeItem({ categoryId: "c1", quantity: 1.5, unitPrice: 80 }, 0);
    expect(item.quantity).toBe(1.5);
    expect(item.lineTotal).toBe(120); // 1.5 × 80
  });

  it("falls back to 1 for a non-positive quantity", () => {
    const item = sanitizeItem({ categoryId: "c1", quantity: 0, unitPrice: 10 }, 0);
    expect(item.quantity).toBe(1);
    expect(item.lineTotal).toBe(10);
  });

  it("clamps negative unitPrice and extras to 0", () => {
    const item = sanitizeItem({ categoryId: "c1", quantity: 1, unitPrice: -50, extras: -5 }, 0);
    expect(item.unitPrice).toBe(0);
    expect(item.extras).toBe(0);
    expect(item.lineTotal).toBe(0);
  });

  it("coerces non-finite numbers to safe defaults", () => {
    const item = sanitizeItem({ categoryId: "c1", quantity: NaN, unitPrice: Infinity }, 3);
    expect(item.quantity).toBe(1);
    expect(item.unitPrice).toBe(0);
    expect(item.sortOrder).toBe(3);
  });

  it("serializes details to a JSON string and keeps null when absent", () => {
    expect(sanitizeItem({ categoryId: "c1", details: { a: 1 } }, 0).details).toBe('{"a":1}');
    expect(sanitizeItem({ categoryId: "c1" }, 0).details).toBeNull();
  });
});

describe("computeQuoteTotals", () => {
  it("derives subtotal, VAT, total and advance from items", () => {
    const totals = computeQuoteTotals(
      [
        { categoryId: "c1", quantity: 1, unitPrice: 100, extras: 0 },
        { categoryId: "c2", quantity: 2, unitPrice: 50, extras: 0 },
      ],
      0.05,
      15
    );
    expect(totals.subtotal).toBe(200); // 100 + 100
    expect(totals.vatAmount).toBe(10); // 200 * 0.05
    expect(totals.total).toBe(210);
    expect(totals.advanceAmount).toBe(31.5); // 210 * 15%
  });

  it("clamps the advance percentage to 0-100", () => {
    expect(computeQuoteTotals([{ categoryId: "c1", unitPrice: 100 }], 0, 500).advancePct).toBe(100);
    expect(computeQuoteTotals([{ categoryId: "c1", unitPrice: 100 }], 0, -20).advancePct).toBe(0);
  });

  it("rounds monetary values to 3 decimals (OMR precision)", () => {
    const totals = computeQuoteTotals([{ categoryId: "c1", quantity: 3, unitPrice: 33.333 }], 0.05, 0);
    expect(totals.subtotal).toBe(99.999);
    expect(totals.vatAmount).toBe(5); // 99.999 * 0.05 = 4.99995 -> 5.000
  });

  it("returns all-zero totals for an empty quote", () => {
    const totals = computeQuoteTotals([], 0.05, 15);
    expect(totals.subtotal).toBe(0);
    expect(totals.vatAmount).toBe(0);
    expect(totals.total).toBe(0);
    expect(totals.advanceAmount).toBe(0);
  });

  it("applies the discount BEFORE VAT (Oman VAT compliance)", () => {
    const totals = computeQuoteTotals(
      [{ categoryId: "c1", quantity: 1, unitPrice: 100 }],
      0.05,
      40,
      { discountAmount: 5 },
    );
    expect(totals.subtotal).toBe(100);
    expect(totals.discountAmount).toBe(5);
    expect(totals.vatAmount).toBe(4.75); // VAT on the net 95, not on 100
    expect(totals.total).toBe(99.75); // (100 − 5) × 1.05
    expect(totals.advanceAmount).toBe(39.9); // 40% of 99.75
  });

  it("caps the discount at the pre-VAT base (never negative)", () => {
    const totals = computeQuoteTotals([{ categoryId: "c1", unitPrice: 100 }], 0.05, 0, { discountAmount: 999 });
    expect(totals.discountAmount).toBe(100); // capped at the net base, not the gross
    expect(totals.vatAmount).toBe(0);
    expect(totals.total).toBe(0);
  });

  it("uses a fixed advance override and derives its percentage", () => {
    const totals = computeQuoteTotals([{ categoryId: "c1", unitPrice: 100 }], 0.05, 40, { advanceAmount: 50 });
    expect(totals.total).toBe(105);
    expect(totals.advanceIsFixed).toBe(true);
    expect(totals.advanceAmount).toBe(50);
    expect(totals.advancePct).toBeCloseTo(47.619, 2); // 50 / 105 * 100
  });

  it("clamps a fixed advance to the total", () => {
    const totals = computeQuoteTotals([{ categoryId: "c1", unitPrice: 100 }], 0.05, 40, { advanceAmount: 999 });
    expect(totals.advanceAmount).toBe(105);
    expect(totals.advancePct).toBe(100);
  });

  it("includes per-line extras in the subtotal", () => {
    const totals = computeQuoteTotals([{ categoryId: "c1", quantity: 2, unitPrice: 100, extras: 25 }], 0, 0);
    expect(totals.subtotal).toBe(225); // 2*100 + 25
    expect(totals.total).toBe(225);    // no VAT
  });

  it("adds no additional fee below the threshold", () => {
    const totals = computeQuoteTotals(
      [{ categoryId: "c1", quantity: 1, unitPrice: 9000 }], 0.05, 0,
      { additionalFeeAmount: 144, additionalFeeThreshold: 10000 },
    );
    expect(totals.additionalFee).toBe(0);
    expect(totals.subtotal).toBe(9000);
    expect(totals.total).toBe(9450); // 9000 * 1.05, no fee
  });

  it("adds a VAT-inclusive fee at/above the threshold so the total rises by exactly the fee", () => {
    const base = computeQuoteTotals(
      [{ categoryId: "c1", quantity: 1, unitPrice: 10000 }], 0.05, 0,
      { additionalFeeAmount: 144, additionalFeeThreshold: 10000 },
    );
    expect(base.additionalFee).toBe(144);
    expect(base.subtotal).toBe(10000);        // stored subtotal stays clean
    // Grand total = 10000*1.05 (10500) + 144 = 10644, exactly +144 over the fee-less total.
    expect(base.total).toBe(10644);
  });

  it("keeps subtotal clean and folds the fee into the customer view via spreadAdditionalFee", () => {
    const items = [
      { lineTotal: 6000, unitPrice: 6000, extras: 0, quantity: 1 },
      { lineTotal: 4000, unitPrice: 4000, extras: 0, quantity: 1 },
    ];
    const view = spreadAdditionalFee(items, 144, 0.05);
    // feeNet = 144 / 1.05 = 137.143; shown subtotal = 10000 + 137.143.
    expect(view.subtotal).toBe(10137.143);
    const sum = Math.round(view.items.reduce((s, it) => s + it.lineTotal, 0) * 1000) / 1000;
    expect(sum).toBe(view.subtotal); // Σ items === shown subtotal (no orphan cents)
  });
});
