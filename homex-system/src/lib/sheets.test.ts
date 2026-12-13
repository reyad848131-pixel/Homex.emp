import { describe, it, expect } from "vitest";
import { mergeSheets, computeItemSheets, computeQuoteSheets, DEFAULT_SHEETS } from "./sheets";

describe("mergeSheets", () => {
  it("fills zeros and keeps valid stored numbers", () => {
    const cfg = mergeSheets({ kitchen: { "2unit": 1.5 }, categories: { cabinets: 2 }, bed: { "180x200": 3 } });
    expect(cfg.kitchen["2unit"]).toBe(1.5);
    expect(cfg.kitchen["1unit"]).toBe(0);
    expect(cfg.categories.cabinets).toBe(2);
    expect(cfg.bed["180x200"]).toBe(3);
  });
  it("rejects negative / NaN", () => {
    const cfg = mergeSheets({ kitchen: { "2unit": -5 }, categories: { cabinets: "abc" } });
    expect(cfg.kitchen["2unit"]).toBe(0);
    expect(cfg.categories.cabinets).toBe(0);
  });
});

describe("computeItemSheets", () => {
  const cfg = mergeSheets({
    kitchen: { "2unit": 1.5, "3unit": 2 },
    bed: { "180x200": 3 },
    sofa: { single: 1, double: 2, triple: 3 },
    categories: { cabinets: 1, "dressing-table": 0.5, nightstand: 1 },
  });

  it("kitchen scales by length × per-metre-per-unit", () => {
    // 6 m, 2-unit, qty 1 → 6 × 1.5 = 9
    expect(computeItemSheets({ categoryId: "kitchens", details: { length: 6, unitType: "2unit" }, quantity: 1 }, cfg)).toBe(9);
    // 3 m, 3-unit → 3 × 2 = 6
    expect(computeItemSheets({ categoryId: "kitchens", details: { length: 3, unitType: "3unit" }, quantity: 1 }, cfg)).toBe(6);
  });
  it("bed by size × quantity", () => {
    expect(computeItemSheets({ categoryId: "bed", details: { size: "180x200" }, quantity: 2 }, cfg)).toBe(6);
  });
  it("area category scales by width × height", () => {
    // cabinets 2×1 m² × 1 sheet/m² = 2
    expect(computeItemSheets({ categoryId: "cabinets", details: { width: 2, height: 1 }, quantity: 1 }, cfg)).toBe(2);
  });
  it("metre category scales by length", () => {
    expect(computeItemSheets({ categoryId: "dressing-table", details: { length: 4 }, quantity: 1 }, cfg)).toBe(2);
  });
  it("unit category is flat per piece", () => {
    expect(computeItemSheets({ categoryId: "nightstand", details: {}, quantity: 3 }, cfg)).toBe(3);
  });
  it("curtains are fabric → 0", () => {
    expect(computeItemSheets({ categoryId: "curtains", details: { width: 3, height: 2 }, quantity: 1 }, cfg)).toBe(0);
  });
  it("handles details as a JSON string", () => {
    expect(computeItemSheets({ categoryId: "kitchens", details: JSON.stringify({ length: 2, unitType: "2unit" }), quantity: 1 }, cfg)).toBe(3);
  });
  it("unconfigured defaults give 0", () => {
    expect(computeItemSheets({ categoryId: "kitchens", details: { length: 6, unitType: "2unit" }, quantity: 1 }, DEFAULT_SHEETS)).toBe(0);
  });
});

describe("computeQuoteSheets", () => {
  const cfg = mergeSheets({ kitchen: { "2unit": 1.5 }, bed: { "180x200": 3 } });
  it("sums items and rounds the total up", () => {
    const r = computeQuoteSheets([
      { categoryId: "kitchens", details: { length: 5, unitType: "2unit" }, quantity: 1 }, // 7.5
      { categoryId: "bed", details: { size: "180x200" }, quantity: 1 },                   // 3
    ], cfg);
    expect(r.raw).toBe(10.5);
    expect(r.sheets).toBe(11); // whole sheets ordered
  });
  it("empty quote → 0", () => {
    expect(computeQuoteSheets([], cfg).sheets).toBe(0);
  });
});
