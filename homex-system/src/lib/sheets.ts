// Central wood-sheet estimator — the single source of truth for how many wood
// sheets each product type/variant consumes. Mirrors the Pricing config: a
// manager edits the per-type sheet counts on the Sheets page (stored as the
// `sheets` setting), and every quotation shows the sheets it needs automatically
// (sum over its items). INTERNAL ONLY — never shown to the customer.
//
// Standard sheet size (reference): 120 × 244 cm.
//
// Rates are "per size driver", chosen to match how each product scales:
//   • kitchens   → sheets per LINEAR METRE, split by unit type (1/2/3 unit)
//   • pantry / dressing-table / study-table → sheets per LINEAR METRE
//   • cabinets / cladding / tv-table / office-desk / coffee-corner / laundry /
//     partition → sheets per SQUARE METRE (width × height)
//   • bed        → sheets per UNIT, by size
//   • sofa-set   → sheets per UNIT, by seat type (single/double/triple)
//   • nightstand / other → sheets per UNIT
//   • curtains   → fabric, no wood → 0
//
// All defaults are 0: nothing shows until a manager fills the central list, so a
// quote never displays a misleading number.

import { DEFAULT_PRICING } from "./pricing";

// Bed size keys come from the pricing config so the two lists always match.
export const BED_SIZE_KEYS_SHEETS = Object.keys(DEFAULT_PRICING.bed.wood);

// How a category's sheet count scales. Used by both the editor (to label the
// unit) and the calculator (to pick the size driver).
export type SheetDriver = "meter" | "area" | "unit";

export const CATEGORY_DRIVER: Record<string, SheetDriver> = {
  pantry: "meter",
  "dressing-table": "meter",
  "study-table": "meter",
  cabinets: "area",
  cladding: "area",
  "tv-table": "area",
  "office-desk": "area",
  "coffee-corner": "area",
  laundry: "area",
  partition: "area",
  nightstand: "unit",
  curtains: "unit",
  other: "unit",
};

// The categories edited as a single number on the Sheets page (kitchens, bed and
// sofa are special-cased with their own sub-variants and handled separately).
export const SHEET_CATEGORY_KEYS = Object.keys(CATEGORY_DRIVER);

export interface SheetsConfig {
  kitchen: { "1unit": number; "2unit": number; "3unit": number }; // per linear metre
  bed: Record<string, number>;                                    // per unit, by size
  sofa: { single: number; double: number; triple: number };       // per unit, by seat type
  categories: Record<string, number>;                             // by categoryId (driver above)
}

function zeroBeds(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of BED_SIZE_KEYS_SHEETS) out[k] = 0;
  return out;
}
function zeroCategories(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of SHEET_CATEGORY_KEYS) out[k] = 0;
  return out;
}

export const DEFAULT_SHEETS: SheetsConfig = {
  kitchen: { "1unit": 0, "2unit": 0, "3unit": 0 },
  bed: zeroBeds(),
  sofa: { single: 0, double: 0, triple: 0 },
  categories: zeroCategories(),
};

const num = (v: unknown, fallback: number): number => {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) && (n as number) >= 0 ? (n as number) : fallback;
};

// Produce a complete, validated SheetsConfig by layering a stored (possibly
// partial / untrusted) object over the zero defaults. Unknown keys are ignored
// and every number is coerced/clamped, so a malformed stored value is harmless.
export function mergeSheets(stored: any): SheetsConfig {
  const s = stored && typeof stored === "object" ? stored : {};
  const bed: Record<string, number> = {};
  for (const k of BED_SIZE_KEYS_SHEETS) bed[k] = num(s.bed?.[k], 0);
  const categories: Record<string, number> = {};
  for (const k of SHEET_CATEGORY_KEYS) categories[k] = num(s.categories?.[k], 0);
  return {
    kitchen: {
      "1unit": num(s.kitchen?.["1unit"], 0),
      "2unit": num(s.kitchen?.["2unit"], 0),
      "3unit": num(s.kitchen?.["3unit"], 0),
    },
    bed,
    sofa: {
      single: num(s.sofa?.single, 0),
      double: num(s.sofa?.double, 0),
      triple: num(s.sofa?.triple, 0),
    },
    categories,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

// Best-effort area (m²) from an item's stored builder details.
function areaOf(d: any): number {
  const w = num(d?.width, 0), h = num(d?.height, 0), l = num(d?.length, 0);
  if (w > 0 && h > 0) return w * h;
  if (l > 0 && w > 0) return l * w;
  return 0;
}

export interface QuoteItemLike {
  categoryId?: string | null;
  details?: unknown;            // JSON string or parsed object
  quantity?: number | null;
}

function parseDetails(d: unknown): any {
  if (d == null) return {};
  if (typeof d === "string") { try { return JSON.parse(d); } catch { return {}; } }
  return typeof d === "object" ? d : {};
}

// Sheets a single quote item needs (fractional; the total is rounded up because
// you order whole sheets for the whole order).
export function computeItemSheets(item: QuoteItemLike, cfg: SheetsConfig): number {
  const cat = item.categoryId || "";
  const d = parseDetails(item.details);
  const qty = num(item.quantity, 1) || 1;

  switch (cat) {
    case "kitchens": {
      const unit = (d.unitType as "1unit" | "2unit" | "3unit") || "2unit";
      const perM = cfg.kitchen[unit] ?? 0;
      return r2(perM * num(d.length, 0) * qty);
    }
    case "bed":
      return r2((cfg.bed[d.size] ?? 0) * qty);
    case "sofa-set": {
      const s = cfg.sofa;
      const n = num(d.single, 0) * s.single + num(d.double, 0) * s.double + num(d.triple, 0) * s.triple;
      // Fallback for custom/preset sofas that don't carry seat counts.
      if (n > 0) return r2(n * qty);
      return r2((cfg.categories.other ?? 0) * qty);
    }
    default: {
      const rate = cfg.categories[cat] ?? 0;
      const driver = CATEGORY_DRIVER[cat] ?? "unit";
      if (driver === "meter") return r2(rate * num(d.length, 0) * qty);
      if (driver === "area") return r2(rate * areaOf(d) * qty);
      return r2(rate * qty); // unit
    }
  }
}

export interface QuoteSheets { raw: number; sheets: number; perItem: number[] }

// Total sheets for a whole quote. `raw` is the exact fractional sum; `sheets` is
// what to order (rounded up to whole sheets).
export function computeQuoteSheets(items: QuoteItemLike[] | null | undefined, cfg: SheetsConfig): QuoteSheets {
  const list = Array.isArray(items) ? items : [];
  const perItem = list.map((it) => computeItemSheets(it, cfg));
  const raw = r2(perItem.reduce((s, n) => s + n, 0));
  return { raw, sheets: Math.ceil(raw), perItem };
}
