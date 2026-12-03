"use client";

// Shared category-specific price builders used by both the create
// (quotations/new) and edit (quotations/[id]/edit) pages. Extracted here so the
// pricing logic lives in one place instead of being duplicated across two files.

import { useState, useEffect, useRef, useCallback, createContext, useContext } from "react";
import { useI18n } from "@/lib/i18n";
import { accessoryLabel } from "@/lib/item-desc-i18n";
import { cn } from "@/lib/utils";
import { DEFAULT_PRICING, kitchenBaseFor, type PricingConfig } from "@/lib/pricing";
import { fieldsForCategory, type SpecsCatalog, type SpecField } from "@/lib/specs-catalog";

// Whether the current user may set / change item prices. Defaults to true so
// existing call sites are unaffected; the quotation pages wrap the builder in a
// provider carrying the real permission (owner + designated employees only).
// When false, the price-override button and every manual price field lock.
const PriceEditContext = createContext(true);
export function PriceEditProvider({ can, children }: { can: boolean; children: React.ReactNode }) {
  return <PriceEditContext.Provider value={can}>{children}</PriceEditContext.Provider>;
}
export function useCanEditPrice() {
  return useContext(PriceEditContext);
}

// The effective default prices (from the Pricing page). Defaults to the code
// baseline so builders work with or without a provider; the provider fetches the
// live values once and feeds them to every builder.
const PricingContext = createContext<PricingConfig>(DEFAULT_PRICING);
export function useProdPricing() {
  return useContext(PricingContext);
}
export function PricingProvider({ children }: { children: React.ReactNode }) {
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING);
  useEffect(() => {
    let alive = true;
    fetch("/api/pricing")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) setPricing(d as PricingConfig); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return <PricingContext.Provider value={pricing}>{children}</PricingContext.Provider>;
}

// The production specs catalog (wood / fabric / colour / channel option lists),
// fetched once and shared with every builder so its spec dropdowns populate.
const CatalogContext = createContext<SpecsCatalog>({ fields: [], components: [] });
export function useSpecsCatalog() {
  return useContext(CatalogContext);
}
export function CatalogProvider({ children }: { children: React.ReactNode }) {
  const [catalog, setCatalog] = useState<SpecsCatalog>({ fields: [], components: [] });
  useEffect(() => {
    let alive = true;
    fetch("/api/catalog")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) setCatalog(d as SpecsCatalog); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return <CatalogContext.Provider value={catalog}>{children}</CatalogContext.Provider>;
}

// The production-specs block shown under every builder. Renders one control per
// catalog field applicable to the category: a dropdown of the defined options
// plus a free-text "Other…" escape hatch. Values are stored on the item under
// details.specs, keyed by the field id, so the foreman/workers read the full
// spec (wood type, fabric code, colour, channels…) off the production pages.
function SpecOne({ field, value, onChange }: { field: SpecField; value: string; onChange: (v: string) => void }) {
  const { t, locale } = useI18n();
  const label = locale === "ar" ? field.labelAr : field.labelEn;

  // Free-text field (e.g. fabric codes): a plain box, no dropdown.
  if (field.mode === "text") {
    return (
      <label className="block">
        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</span>
        <input value={value} onChange={(e) => onChange(e.target.value)} className="field w-full mt-1" placeholder={t("specsTypeCode")} />
      </label>
    );
  }

  // When the stored value isn't one of the defined options, the field is in
  // free-text mode (an "Other…" value, or an option removed from the catalog).
  const isCustom = value !== "" && !field.options.includes(value);
  const [custom, setCustom] = useState(isCustom);

  // Keep local free-text mode in sync if the incoming value becomes a known option.
  useEffect(() => { if (!isCustom && custom && value !== "__other__") setCustom(false); }, [isCustom]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <label className="block">
      <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</span>
      {custom ? (
        <div className="flex gap-1.5 mt-1">
          <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} className="field flex-1" />
          <button type="button" onClick={() => { setCustom(false); onChange(""); }} className="px-2 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 shrink-0">✕</button>
        </div>
      ) : (
        <select
          value={field.options.includes(value) ? value : ""}
          onChange={(e) => { if (e.target.value === "__other__") { setCustom(true); onChange(""); } else onChange(e.target.value); }}
          className="field w-full mt-1"
        >
          <option value="">{t("specsNone")}</option>
          {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value="__other__">{t("specsOther")}</option>
        </select>
      )}
    </label>
  );
}

function SpecsSection({ categoryId, specs, onChange }: { categoryId: string; specs: Record<string, string>; onChange: (s: Record<string, string>) => void }) {
  const { t } = useI18n();
  const catalog = useSpecsCatalog();
  const fields = fieldsForCategory(catalog, categoryId);
  if (fields.length === 0) return null;
  return (
    <div className="mt-4 pt-4 border-t border-dashed border-gray-200 dark:border-gray-700">
      <p className="text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">{t("specsTitle")}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map((f) => (
          <SpecOne key={f.id} field={f} value={specs[f.id] || ""} onChange={(v) => onChange({ ...specs, [f.id]: v })} />
        ))}
      </div>
    </div>
  );
}

export interface Category {
  id: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  pricingType: string;
  basePrice: number | null;
  config: any;
}

// The 4th argument (details) carries the builder's own control state so an
// already-added line item can be re-opened in its builder with every field
// pre-filled (edit-in-builder). Passing it is optional for backward-compat.
type BuilderUpdate = (d: string, p: number, e: number, details?: Record<string, any>) => void;
type BuilderInitial = Record<string, any> | undefined;

// One priced add-on line shown to the customer under a quote item (glass,
// lighting, island…). The sum of all a line's extras equals the item's `extras`,
// and base + extras = the line total. Hidden surcharges (e.g. cabinet handles,
// folded silently into the base) are NEVER emitted here.
export type ExtraLine = { label: string; qty: number; unitPrice: number; total: number };
// Build a lighting add-on line from a count + per-unit price (shared shape).
const lightingLine = (label: string, qty: number, unitPrice: number): ExtraLine | null =>
  qty > 0 && unitPrice > 0 ? { label, qty, unitPrice, total: qty * unitPrice } : null;

// Normalise anything a keyboard might produce for a number into plain
// Latin digits + a single "." separator. On an Arabic-locale iPad the
// decimal keypad emits the Arabic decimal separator "٫" (U+066B) and often
// Arabic-Indic / Persian digits — if those aren't converted they get
// stripped, so the decimal key looks like it "does nothing". We map:
//   • Arabic-Indic (٠-٩) & Persian (۰-۹) digits -> 0-9
//   • every separator variant (. , ، ٫ ٬) -> "."
// then keep only digits and collapse to one dot.
export function normalizeNumeric(raw: string): string {
  let s = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[.,،٫٬⸲⁄]/g, ".")
    .replace(/[^0-9.]/g, "");
  const firstDot = s.indexOf(".");
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, "");
  }
  return s;
}

// A decimal-friendly number field. Native type="number" (controlled) drops the
// decimal point while typing ("2." -> "2"), so measurements like 2.4 / 3.7 are
// impossible to enter. This keeps the raw text while editing, accepts every
// decimal-separator variant (see normalizeNumeric), shows the decimal keypad on
// iPad, and clamps on blur — so decimals type smoothly everywhere.
export function NumField({
  value, onChange, min, max, int, className, placeholder,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number; max?: number; int?: boolean;
  className?: string; placeholder?: string;
}) {
  const [text, setText] = useState<string>(value != null ? String(value) : "");

  // Re-sync when the value is changed from outside (e.g. a slider).
  useEffect(() => {
    if (parseFloat(text) !== value) setText(value != null ? String(value) : "");
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleChange = (raw: string) => {
    let cleaned = normalizeNumeric(raw);
    if (int) cleaned = cleaned.replace(/\./g, "");
    setText(cleaned);
    const n = parseFloat(cleaned);
    if (!isNaN(n)) onChange(max != null && n > max ? max : n);
  };

  const handleBlur = () => {
    let n = parseFloat(text);
    if (isNaN(n)) n = min ?? 0;
    if (int) n = Math.round(n);
    if (min != null) n = Math.max(min, n);
    if (max != null) n = Math.min(max, n);
    onChange(n);
    setText(String(n));
  };

  return (
    <input
      type="text"
      inputMode={int ? "numeric" : "decimal"}
      dir="ltr"
      value={text}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className={className}
      placeholder={placeholder}
    />
  );
}

// A number field you can BOTH type into and step with − / + buttons. Keeps the
// full typing behaviour of NumField (paste, decimals, Arabic digits) but flanks
// it with a minus and plus so the quantity can be nudged up/down by hand.
// Clamps to [min, max]; `step` defaults to 1.
export function NumStepper({
  value, onChange, min, max, int, step = 1, className, fieldClassName,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number; max?: number; int?: boolean; step?: number;
  className?: string; fieldClassName?: string;
}) {
  const clamp = (n: number) => {
    if (min != null) n = Math.max(min, n);
    if (max != null) n = Math.min(max, n);
    return int ? Math.round(n) : Math.round(n * 1000) / 1000;
  };
  const btn =
    "w-10 shrink-0 rounded-lg border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-black text-xl leading-none flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition disabled:opacity-30 disabled:pointer-events-none";
  return (
    <div className={cn("flex items-stretch gap-1.5", className)}>
      <button type="button" aria-label="−" className={btn}
        onClick={() => onChange(clamp(value - step))}
        disabled={min != null && value <= min}>−</button>
      <NumField value={value} onChange={(n) => onChange(clamp(n))} min={min} max={max} int={int}
        className={cn("flex-1 min-w-0 text-center font-mono-en font-bold rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 px-1", fieldClassName)} />
      <button type="button" aria-label="+" className={btn}
        onClick={() => onChange(clamp(value + step))}
        disabled={max != null && value >= max}>+</button>
    </div>
  );
}

// A compact, theme-aware counter row for whole-number quantities (glass doors,
// LED points, curtains…). Label + optional hint on one side, − / + around the
// value on the other, and an optional line total. One shared look everywhere so
// every count field matches. Clamps to [min, max] on each press.
export function StepperRow({
  label, hint, value, onChange, min, max, lineTotal,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  value: number;
  onChange: (n: number) => void;
  min?: number; max?: number;
  lineTotal?: string;
}) {
  const lo = min ?? 0;
  const active = value > 0;
  const btn =
    "w-9 h-9 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-bold text-lg leading-none flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-30";
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors",
      active
        ? "border-gray-900 bg-gray-50 dark:border-gray-100 dark:bg-gray-800"
        : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900")}>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-gray-800 dark:text-gray-100 leading-tight">{label}</p>
        {hint != null && <p className="text-xs text-gray-400 font-mono-en">{hint}</p>}
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <button type="button" aria-label="+" className={btn}
          onClick={() => onChange(max != null ? Math.min(max, value + 1) : value + 1)}
          disabled={max != null && value >= max}>+</button>
        <span className="w-8 text-center font-mono-en font-black text-gray-900 dark:text-gray-50">{value}</span>
        <button type="button" aria-label="−" className={btn}
          onClick={() => onChange(Math.max(lo, value - 1))}
          disabled={value <= lo}>−</button>
      </div>
      {lineTotal != null && (
        <div className="w-16 text-left flex-shrink-0">
          {active && <span className="text-xs font-bold text-gray-600 dark:text-gray-300 font-mono-en">{lineTotal}</span>}
        </div>
      )}
    </div>
  );
}

// Reusable "إنارة" add-on for sections that don't already have their own
// lighting. A −/+ counter priced per unit from central pricing; returns the
// count, its extras contribution, a description suffix, and the ready row.
function useLighting(initial?: BuilderInitial) {
  const { t } = useI18n();
  const perUnit = useProdPricing().lighting.perUnit;
  const [lightCount, setLightCount] = useState<number>(initial?.lightCount ?? 0);
  const lightExtras = lightCount * perUnit;
  const lightDesc = lightCount > 0 ? ` · ${t("lightingLabel")} ×${lightCount}` : "";
  const line = lightingLine(t("lightingLabel"), lightCount, perUnit);
  const row = (
    <StepperRow
      label={t("lightingLabel")}
      hint={`${perUnit} ${t("omr")} / ${t("qbPerPiece")}`}
      value={lightCount}
      onChange={setLightCount}
      min={0}
      lineTotal={lightExtras > 0 ? `${lightExtras.toFixed(0)} ${t("omr")}` : undefined}
    />
  );
  return { lightCount, lightExtras, lightDesc, line, row };
}

const KITCHEN_BASE_PRICES: Record<string, number | Record<string, number> | null> = {
  "مسقط": 130,
  "ظفار": null,
  "مسندم": null,
  "البريمي": 150,
  "الداخلية": { _default: 125, "بهلاء": 120, "نزوى": 120, "الحمراء": 120 },
  "شمال الباطنة": 135,
  "جنوب الباطنة": 135,
  "جنوب الشرقية": 140,
  "شمال الشرقية": 140,
  "الظاهرة": 135,
  "الوسطى": null,
};

export function getKitchenBasePrice(governorate: string, wilayat: string): number | null {
  const entry = KITCHEN_BASE_PRICES[governorate];
  if (entry === null || entry === undefined) return null;
  if (typeof entry === "number") return entry;
  return entry[wilayat] ?? entry._default ?? null;
}

// Per-quote price override: a small popover to change a category's price for
// THIS quote only, in one of two ways —
//   1. by unit rate  (per m² / per linear metre), price = measurement × rate
//   2. by total price (a flat figure for the single item, ignoring the rate)
// The two are mutually exclusive; setting one clears the other. Both return
// null when using the default, so nothing is persisted globally and new quotes
// always start from the default price.
function UnitPriceOverride({
  defaultRate,
  computedPrice,
  rateOverride,
  priceOverride,
  onRateChange,
  onPriceChange,
  rateLabel,
}: {
  defaultRate: number;
  computedPrice: number;
  rateOverride: number | null;
  priceOverride: number | null;
  onRateChange: (v: number | null) => void;
  onPriceChange: (v: number | null) => void;
  rateLabel?: string;
}) {
  const { t } = useI18n();
  const canEdit = useCanEditPrice();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"rate" | "total">(priceOverride != null ? "total" : "rate");
  const [rateDraft, setRateDraft] = useState<string>(String(rateOverride ?? defaultRate));
  const [totalDraft, setTotalDraft] = useState<string>(String(priceOverride ?? computedPrice.toFixed(3)));
  const active = rateOverride != null || priceOverride != null;

  useEffect(() => {
    if (open) {
      setMode(priceOverride != null ? "total" : "rate");
      setRateDraft(String(rateOverride ?? defaultRate));
      setTotalDraft(String(priceOverride ?? computedPrice.toFixed(3)));
    }
  }, [open, rateOverride, priceOverride, defaultRate, computedPrice]);

  const apply = () => {
    if (mode === "rate") {
      const n = parseFloat(rateDraft);
      onRateChange(Number.isFinite(n) && n > 0 ? n : null);
      onPriceChange(null);
    } else {
      const n = parseFloat(totalDraft);
      onPriceChange(Number.isFinite(n) && n > 0 ? n : null);
      onRateChange(null);
    }
    setOpen(false);
  };

  // No price-edit permission → the ✎ button simply isn't offered. Everything
  // else stays normal; the calculated price still shows on the row.
  if (!canEdit) return null;

  return (
    <div className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className={cn("inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border text-xs font-bold transition-colors",
          active ? "border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-300" : "border-gray-200 dark:border-gray-700 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-700")}>
        ✎ {t("qbEditPrice")}
        {rateOverride != null && <span className="font-mono-en">· {rateOverride}</span>}
        {priceOverride != null && <span className="font-mono-en">· ={priceOverride}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute z-30 mt-1 end-0 p-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl w-64">
            <div className="grid grid-cols-2 gap-1 p-1 mb-2 rounded-lg bg-gray-100 dark:bg-gray-700/50">
              {([["rate", t("qbModeRate")], ["total", t("qbModeTotal")]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setMode(k as "rate" | "total")}
                  className={cn("py-1.5 rounded-md text-[11px] font-bold transition-colors",
                    mode === k ? "bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm" : "text-gray-500")}>
                  {l}
                </button>
              ))}
            </div>
            {mode === "rate" ? (
              <>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{rateLabel ?? t("qbUnitPriceLabel")}</label>
                <input type="number" inputMode="decimal" autoFocus value={rateDraft} onChange={(e) => setRateDraft(e.target.value)}
                  className="field font-mono-en text-center w-full" />
                <p className="text-[10px] text-gray-400 mt-1">{t("qbDefaultPriceLabel")}: <span className="font-mono-en">{defaultRate}</span></p>
              </>
            ) : (
              <>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{t("qbTotalPriceLabel")}</label>
                <input type="number" inputMode="decimal" autoFocus value={totalDraft} onChange={(e) => setTotalDraft(e.target.value)}
                  className="field font-mono-en text-center w-full" />
                <p className="text-[10px] text-gray-400 mt-1">{t("qbComputedLabel")}: <span className="font-mono-en">{computedPrice.toFixed(3)}</span></p>
              </>
            )}
            <div className="flex gap-2 mt-2">
              <button type="button" onClick={apply}
                className="flex-1 h-9 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-xs font-bold">{t("qbApplyPrice")}</button>
              {active && (
                <button type="button" onClick={() => { onRateChange(null); onPriceChange(null); setOpen(false); }}
                  className="px-2.5 h-9 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-500">↺</button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// The labelled row that hosts the price-override popover in each measurement
// builder: shows the effective unit rate, or the flat total when one is set.
function PriceOverrideRow({
  defaultRate, rate, computedPrice, rateOverride, priceOverride, onRateChange, onPriceChange, rateLabel,
}: {
  defaultRate: number; rate: number; computedPrice: number;
  rateOverride: number | null; priceOverride: number | null;
  onRateChange: (v: number | null) => void; onPriceChange: (v: number | null) => void;
  rateLabel?: string;
}) {
  const { t } = useI18n();
  const rl = rateLabel ?? t("qbUnitPriceLabel");
  return (
    <div className="flex items-center justify-between rounded-lg bg-gray-50 dark:bg-gray-800/50 px-3 py-2">
      <span className="text-xs font-semibold text-gray-500">
        {priceOverride != null ? (
          <>{t("qbTotalOverridden")}: <span className="font-mono-en text-amber-600">{priceOverride.toFixed(3)}</span></>
        ) : (
          <>
            {rl}: <span className="font-mono-en">{rate}</span>
            {rateOverride != null && <span className="ms-1 text-amber-600">· {t("qbPriceOverridden")}</span>}
          </>
        )}
      </span>
      <UnitPriceOverride
        defaultRate={defaultRate}
        computedPrice={computedPrice}
        rateOverride={rateOverride}
        priceOverride={priceOverride}
        onRateChange={onRateChange}
        onPriceChange={onPriceChange}
        rateLabel={rateLabel}
      />
    </div>
  );
}

// Optional free-text description appended to a line item's auto-generated
// label. Available in every builder so staff can add a custom note per item.
function ItemDescriptionField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-600 mb-1.5">
        {t("itemDescriptionLabel")} <span className="text-gray-400 font-normal">({t("optional")})</span>
      </label>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2}
        className="field-textarea resize-y w-full" placeholder={t("qbItemNotePlaceholder")} />
    </div>
  );
}

// Appends an optional per-item note to the auto-generated description.
function withNote(desc: string, note: string): string {
  const n = note.trim();
  return n ? `${desc} — ${n}` : desc;
}

// A flat "total price" override is tied to the measurements it was entered for.
// When any pricing input changes (so the passed `signature` changes), drop the
// flat override so the price recomputes from the dimensions again. The rate
// override is left alone since it already scales with the dimensions. This runs
// during render (React's "adjust state on prop change" pattern) and converges.
function useResetFlatOnChange(signature: number, priceOverride: number | null, clear: () => void) {
  const prev = useRef(signature);
  if (prev.current !== signature) {
    prev.current = signature;
    if (priceOverride != null) clear();
  }
}

function KitchenBuilder({ config, governorate, wilayat, onUpdate, initial }: { config: any; governorate: string; wilayat: string; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t, locale } = useI18n();
  const [length, setLength] = useState(initial?.length ?? 4);
  const [unitType, setUnitType] = useState<"1unit" | "2unit" | "3unit">(initial?.unitType ?? "2unit");
  const [island, setIsland] = useState<"none" | "small" | "large">(initial?.island ?? "none");
  // Accessory quantities keyed by id. Back-compat: older items stored `accIds`
  // (a plain selection) — treat each as a count of 1.
  const [accCounts, setAccCounts] = useState<Record<string, number>>(
    initial?.accCounts ??
    (Array.isArray(initial?.accIds) ? Object.fromEntries((initial.accIds as string[]).map((id) => [id, 1])) : {})
  );
  const [manualBase, setManualBase] = useState(initial?.manualBase ?? 130);
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);

  const pricing = useProdPricing();
  const light = useLighting(initial);
  const PORCELAIN_PRICE = pricing.kitchen.porcelain;
  const unitMultiplier = unitType === "3unit" ? 3 : unitType === "1unit" ? 1 : 2;
  const autoBase = kitchenBaseFor(pricing.kitchen, governorate, wilayat);
  const isManual = autoBase === null;
  const basePrice = isManual ? manualBase : autoBase;
  const defaultRate = (basePrice * unitMultiplier) + PORCELAIN_PRICE;
  const pricePerSqm = rateOverride ?? defaultRate;
  const area = Math.round(length * 100) / 100;

  const ISLAND_PRICES = { small: config?.island?.small || 390, large: config?.island?.large || 600 };
  const accessories = pricing.kitchen.accessories;
  const accCount = (id: string) => Math.max(0, Math.round(accCounts[id] || 0));
  const setAccCount = (id: string, n: number) =>
    setAccCounts((prev) => ({ ...prev, [id]: Math.max(0, Math.round(n)) }));
  const accExtras = accessories.reduce((s, a) => s + accCount(a.id) * a.price, 0);
  const extras = (island !== "none" ? ISLAND_PRICES[island] : 0) + accExtras + light.lightExtras;
  // Hidden per-kitchen surcharge folded into the base (invisible on the quote /
  // to the customer; shown to staff below). Not applied when a flat total is
  // typed — that figure is the final price.
  const baseSurcharge = pricing.kitchen.baseSurcharge;
  const computedBase = area * pricePerSqm + baseSurcharge;
  const computedTotal = computedBase + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    const unitLabel = unitType === "3unit" ? t("unit3Label") : unitType === "1unit" ? t("unit1Label") : t("unit2Label");
    const names = accessories.filter((a) => accCount(a.id) > 0).map((a) => {
      const c = accCount(a.id);
      return c > 1 ? `${a.name} ×${c}` : a.name;
    });
    const accPart = names.length ? ` · ${t("kitchenAccessories")}: ${names.join("، ")}` : "";
    const desc = withNote(`مطبخ MDF - ${unitLabel} - ${length}م${accPart}${light.lightDesc}`, note);
    const extrasBreakdown = [
      island !== "none" ? { label: `جزيرة ${island === "small" ? "صغيرة" : "كبيرة"}`, qty: 1, unitPrice: ISLAND_PRICES[island], total: ISLAND_PRICES[island] } : null,
      ...accessories.filter((a) => accCount(a.id) > 0).map((a) => ({ label: a.name, qty: accCount(a.id), unitPrice: a.price, total: accCount(a.id) * a.price })),
      light.line,
    ].filter(Boolean);
    onUpdate(desc, price, extras, { length, unitType, island, accCounts, manualBase, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown });
  }, [length, unitType, island, accCounts, light.lightCount, light.lightDesc, price, extras, rateOverride, priceOverride, note, config, onUpdate, accessories]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("kitchenDimensions")}</label>
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-gray-500">{t("lengthM")}</span>
          <span className="text-xs font-mono-en font-bold">{length}</span>
        </div>
        <div className="flex items-center gap-2">
          <input type="range" min={2} max={30} step={0.1} value={length}
            onChange={(e) => setLength(parseFloat(e.target.value))}
            className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
          <NumField value={length} onChange={setLength} min={2} max={30}
            className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
        </div>
        <div className="mt-2 text-center py-2 bg-gray-50 rounded border border-gray-100">
          <span className="text-sm text-gray-600">{t("areaLabel")}: </span>
          <span className="font-bold font-mono-en text-gray-900">{area.toFixed(2)}</span>
          <span className="text-sm text-gray-600"> {t("sqmUnit")}</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("unitTypeKitchen")}</label>
        <div className="flex gap-2">
          {([["1unit", t("unit1Label")], ["2unit", t("unit2Label")], ["3unit", t("unit3Label")]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setUnitType(k)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                unitType === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {isManual && (
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("pricePerMeterLabel")} (OMR)</label>
          <NumField value={manualBase} onChange={setManualBase} min={1} int
            className="field font-mono-en text-center" />
          <p className="text-xs text-amber-600 mt-1">{governorate}: {t("manualPriceHint")}</p>
        </div>
      )}

      <div className="text-center py-2 bg-gray-50 rounded border border-gray-100">
        <p className="text-xs text-gray-500">
          {wilayat || governorate}: {basePrice} × {unitMultiplier} + {PORCELAIN_PRICE} ({t("porcelain")}) = <span className="font-bold font-mono-en">{defaultRate.toFixed(3)}</span> {t("omrPerSqm")}
        </p>
        <p className="text-sm font-bold font-mono-en text-gray-900 mt-1">{t("pricePerMeterLabel")} (OMR) {pricePerSqm.toFixed(3)}</p>
        {baseSurcharge > 0 && (
          <p className="text-[11px] text-amber-600 mt-1 font-semibold">{t("kitchenBaseSurcharge")}: +{baseSurcharge} {t("omr")} ({t("addedAsExtras")})</p>
        )}
      </div>

      <PriceOverrideRow defaultRate={defaultRate} rate={pricePerSqm} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("additionalIsland")}</label>
        <div className="flex gap-2">
          {([
            ["none", t("noIsland")],
            ["small", `${t("smallIsland")} (${ISLAND_PRICES.small})`],
            ["large", `${t("largeIsland")} (${ISLAND_PRICES.large})`],
          ] as const).map(([k, l]) => (
            <button key={k} onClick={() => setIsland(k as "none" | "small" | "large")}
              className={cn("flex-1 py-2 rounded text-xs font-bold border transition-colors",
                island === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
        {island !== "none" && (
          <p className="text-xs text-emerald-600 mt-1">
            {island === "large" ? t("largeIsland") : t("smallIsland")}: {ISLAND_PRICES[island].toFixed(3)} {t("omr")} ({t("addedAsExtras")})
          </p>
        )}
      </div>

      {accessories.length > 0 && (
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-2">{t("kitchenAccessories")}</label>
          <div className="space-y-2">
            {accessories.map((a) => {
              const c = accCount(a.id);
              const active = c > 0;
              return (
                <div key={a.id} className={cn(
                  "flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors",
                  active
                    ? "border-gray-900 dark:border-gray-100 bg-gray-50 dark:bg-gray-800"
                    : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/40"
                )}>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">{accessoryLabel(a.id, a.name, locale)}</p>
                    <p className="text-xs text-gray-400 font-mono-en">
                      {a.price} {t("omr")}
                      {active && <span className="text-emerald-600 dark:text-emerald-400"> · {(c * a.price).toFixed(0)} {t("omr")}</span>}
                    </p>
                  </div>
                  <NumStepper value={c} onChange={(n) => setAccCount(a.id, n)} min={0} int className="w-28 shrink-0" />
                </div>
              );
            })}
          </div>
          {accExtras > 0 && (
            <div className="flex items-center justify-between mt-2 px-1">
              <span className="text-xs font-semibold text-gray-500">{t("kitchenAccessories")} ({t("addedAsExtras")})</span>
              <span className="text-sm font-black font-mono-en text-emerald-600 dark:text-emerald-400">+{accExtras.toFixed(3)} {t("omr")}</span>
            </div>
          )}
        </div>
      )}

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

// Pantry: priced exactly like a 1-unit kitchen — length × (wilayat base price
// + porcelain surcharge). No unit toggle or island.
function PantryBuilder({ config, governorate, wilayat, onUpdate, initial }: { config: any; governorate: string; wilayat: string; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [length, setLength] = useState(initial?.length ?? 3);
  const [manualBase, setManualBase] = useState(initial?.manualBase ?? 130);
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);

  const pricing = useProdPricing();
  const light = useLighting(initial);
  const PORCELAIN_PRICE = pricing.kitchen.porcelain;
  const autoBase = kitchenBaseFor(pricing.kitchen, governorate, wilayat);
  const isManual = autoBase === null;
  const basePrice = isManual ? manualBase : autoBase;
  const defaultRate = basePrice + PORCELAIN_PRICE; // 1 unit
  const pricePerSqm = rateOverride ?? defaultRate;
  const area = Math.round(length * 100) / 100;
  const computedBase = area * pricePerSqm;
  const extras = light.lightExtras;
  useResetFlatOnChange(computedBase + extras, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    onUpdate(withNote(`بانتري - ${length}م${light.lightDesc}`, note), price, extras, { length, manualBase, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown: [light.line].filter(Boolean) });
  }, [length, price, extras, light.lightCount, light.lightDesc, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("lengthM")}</label>
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-gray-500">{t("lengthM")}</span>
          <span className="text-xs font-mono-en font-bold">{length}</span>
        </div>
        <div className="flex items-center gap-2">
          <input type="range" min={1} max={15} step={0.1} value={length}
            onChange={(e) => setLength(parseFloat(e.target.value))}
            className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
          <NumField value={length} onChange={setLength} min={1} max={15}
            className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
        </div>
        <div className="mt-2 text-center py-2 bg-gray-50 rounded border border-gray-100">
          <span className="text-sm text-gray-600">{t("areaLabel")}: </span>
          <span className="font-bold font-mono-en text-gray-900">{area.toFixed(2)}</span>
          <span className="text-sm text-gray-600"> {t("sqmUnit")}</span>
        </div>
      </div>

      {isManual && (
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("pricePerMeterLabel")} (OMR)</label>
          <NumField value={manualBase} onChange={setManualBase} min={1} int
            className="field font-mono-en text-center" />
          <p className="text-xs text-amber-600 mt-1">{governorate}: {t("manualPriceHint")}</p>
        </div>
      )}

      <div className="text-center py-2 bg-gray-50 rounded border border-gray-100">
        <p className="text-xs text-gray-500">
          {wilayat || governorate}: {basePrice} + {PORCELAIN_PRICE} ({t("porcelain")}) = <span className="font-bold font-mono-en">{defaultRate.toFixed(3)}</span> {t("omrPerSqm")}
        </p>
      </div>

      <PriceOverrideRow defaultRate={defaultRate} rate={pricePerSqm} computedPrice={computedBase}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function CabinetBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [width, setWidth] = useState(initial?.width ?? 1.5);
  const [height, setHeight] = useState(initial?.height ?? 2.4);
  const [shape, setShape] = useState(initial?.shape ?? "single");
  // سعر الباب الزجاجي حسب الارتفاع (قابل للضبط عبر config.glassDoorPrices).
  const GLASS_OPTIONS = [
    { key: "3", label: t("qbGlassH3"), short: "٣م", price: config.glassDoorPrices?.["3"] ?? 60 },
    { key: "2.4", label: t("qbGlassH24"), short: "٢.٤م", price: config.glassDoorPrices?.["2.4"] ?? 45 },
    { key: "storage", label: t("qbGlassStorage"), short: "ستوريج", price: config.glassDoorPrices?.storage ?? 28 },
  ];

  // عدد الأبواب لكل قياس على حدة، مثل { "3": 6, "2.4": 5, storage: 3 }.
  // يدعم الطلبات القديمة التي كانت تحفظ عدداً واحداً + نوعاً واحداً.
  const initialCounts: Record<string, number> =
    initial?.glassCounts ??
    ((initial?.glassDoors ?? 0) > 0 ? { [initial?.glassType ?? "3"]: initial!.glassDoors } : {});

  const [glassEnabled, setGlassEnabled] = useState<boolean>(
    initial?.glassEnabled ?? Object.values(initialCounts).some((n) => (n as number) > 0)
  );
  const [glassCounts, setGlassCounts] = useState<Record<string, number>>(initialCounts);
  const [leds, setLeds] = useState(initial?.leds ?? 0);
  const [back18, setBack18] = useState<boolean>(Boolean(initial?.back18));
  const [backSqm, setBackSqm] = useState<number>(initial?.backSqm ?? 1);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const pricing = useProdPricing();
  // Central Pricing page is the source of truth for the per-metre rate (the
  // category's own config.basePrice is left for legacy/back-compat only).
  const defaultRate = pricing.cabinets.perMeter;
  const rate = rateOverride ?? defaultRate;

  // Handles: one handle for each full `handleEvery` cm of width (floor), priced
  // per unit. Folded SILENTLY into the base price — never added to the
  // description and never shown to the customer (who sees only the line total);
  // the rep sees the small read-only line below for transparency.
  const handleEvery = pricing.cabinets.handleEvery;
  const handleCount = handleEvery > 0 ? Math.floor((width * 100) / handleEvery) : 0;
  const handleCost = handleCount * pricing.cabinets.handlePerUnit;

  const backRate = config.back18 || 40; // سعر المتر المربع للخلفية ١٨ ملي

  const setGlassCount = (key: string, n: number) =>
    setGlassCounts((prev) => ({ ...prev, [key]: n }));

  const totalGlass = glassEnabled
    ? GLASS_OPTIONS.reduce((s, o) => s + (glassCounts[o.key] || 0), 0)
    : 0;
  const glassCost = glassEnabled
    ? GLASS_OPTIONS.reduce((s, o) => s + (glassCounts[o.key] || 0) * o.price, 0)
    : 0;

  const backCost = back18 ? backSqm * backRate : 0;
  // The 18mm back panel is a SILENT surcharge folded into the base — exactly
  // like the handles, it never shows to the customer (not in the description and
  // not in the add-ons breakdown); the rep still sets it via the toggle below.
  const extras = glassCost + leds * (config.led || 25);
  const computedBase = width * height * rate + handleCost + backCost;
  const computedTotal = computedBase + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  // When a flat total is set it is the FINAL price incl. extras, so the base
  // absorbs the difference (base + extras = the entered total).
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    const glassParts = GLASS_OPTIONS.filter((o) => (glassCounts[o.key] || 0) > 0).map(
      (o) => `${o.short}×${glassCounts[o.key]}`
    );
    const shapeName = shape === "L" ? "L" : shape === "U" ? "U" : "عادية";
    const parts = [`خزانة ${shapeName} ${width}×${height}م`];
    if (glassParts.length) parts.push(`زجاج: ${glassParts.join("، ")}`);
    if (leds > 0) parts.push(`إضاءة ×${leds}`);
    // NOTE: the 18mm back panel is intentionally NOT added to the description —
    // it is a hidden surcharge folded into the base (see above).
    const desc = withNote(parts.join(" · "), note);
    const extrasBreakdown = [
      ...(glassEnabled ? GLASS_OPTIONS.filter((o) => (glassCounts[o.key] || 0) > 0).map((o) => ({ label: `زجاج ${o.short}`, qty: glassCounts[o.key], unitPrice: o.price, total: glassCounts[o.key] * o.price })) : []),
      leds > 0 ? { label: `${t("lightingLabel")} LED`, qty: leds, unitPrice: config.led || 25, total: leds * (config.led || 25) } : null,
    ].filter(Boolean);
    onUpdate(desc, price, extras, { width, height, shape, glassEnabled, glassCounts, leds, back18, backSqm, rateOverride, priceOverride, note, extrasBreakdown });
  }, [width, height, shape, glassEnabled, glassCounts, leds, back18, backSqm, price, extras, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("shapeLabel")}</label>
        <div className="flex gap-2">
          {[["single", t("regularShape")], ["L", t("lShape")], ["U", t("uShape")]].map(([k, l]) => (
            <button key={k} onClick={() => setShape(k)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                shape === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("widthM")}</label>
          <NumField value={width} onChange={setWidth} min={0.5}
            className="field font-mono-en text-center" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("heightM")}</label>
          <NumField value={height} onChange={setHeight} min={0.5}
            className="field font-mono-en text-center" />
        </div>
      </div>
      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />
      {handleCount > 0 && (
        <div className="flex items-center justify-between rounded-lg bg-gray-100 border border-gray-200 px-4 py-2.5">
          <span className="text-sm font-semibold text-gray-600">{t("cabinetHandles")}</span>
          <span className="font-mono-en text-sm font-bold text-gray-800">
            {handleCount} × {pricing.cabinets.handlePerUnit} = {handleCost.toFixed(3)}
          </span>
        </div>
      )}
      <div>
        <button type="button" onClick={() => setGlassEnabled((v) => !v)}
          className={cn("w-full flex items-center justify-between px-4 py-3 rounded border text-sm font-bold transition-colors",
            glassEnabled ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
          <span>{t("glassDoors")}</span>
          <span>{glassEnabled ? "✓" : ""}</span>
        </button>

        {glassEnabled && (
          <div className="mt-3 space-y-2.5">
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide">{t("qbSizesDoorsLabel")}</label>
            {GLASS_OPTIONS.map((o) => {
              const c = glassCounts[o.key] || 0;
              return (
                <StepperRow key={o.key}
                  label={o.label}
                  hint={`${o.price} ${t("omr")} / ${t("qbDoorUnit")}`}
                  value={c}
                  onChange={(n) => setGlassCount(o.key, n)}
                  min={0}
                  lineTotal={c > 0 ? (c * o.price).toFixed(3) : undefined}
                />
              );
            })}

            {totalGlass > 0 && (
              <div className="flex items-center justify-between rounded-lg bg-gray-900 text-white px-4 py-2.5">
                <span className="text-sm font-bold">{t("glassDoors")} — {totalGlass} {t("qbDoorUnit")}</span>
                <span className="font-mono-en font-black">{glassCost.toFixed(3)} {t("omr")}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <StepperRow
        label={t("ledLighting")}
        hint={`${config.led || 25} ${t("omr")}`}
        value={leds}
        onChange={setLeds}
        min={0}
        lineTotal={leds > 0 ? (leds * (config.led || 25)).toFixed(3) : undefined}
      />
      <div>
        <button type="button" onClick={() => setBack18((v) => !v)}
          className={cn("w-full flex items-center justify-between px-4 py-3 rounded border text-sm font-bold transition-colors",
            back18 ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
          <span>{t("qbBack18")} ({backRate} {t("omrPerSqm")})</span>
          <span>{back18 ? "✓" : ""}</span>
        </button>
        {back18 && (
          <div className="mt-3">
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("areaSqm")}</label>
            <NumField value={backSqm} onChange={setBackSqm} min={0.1}
              className="field font-mono-en text-center" />
            <p className="text-xs text-gray-400 mt-1 font-mono-en text-center">
              {backSqm} × {backRate} = {(backSqm * backRate).toFixed(3)}
            </p>
          </div>
        )}
      </div>

      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function CurtainBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const light = useLighting(initial);
  const [type, setType] = useState(initial?.type ?? "chiffon");
  const [motor, setMotor] = useState<"manual" | "electric">(initial?.motor ?? "manual");
  const [width, setWidth] = useState(initial?.width ?? 2);
  const [height, setHeight] = useState(initial?.height ?? 2);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const cur = useProdPricing().curtains;
  const TYPES: Record<string, { label: string; price: number }> = {
    chiffon: { label: t("chiffonOnly"), price: cur.chiffon },
    blackout: { label: t("blackoutType"), price: cur.blackout },
    combo: { label: t("chiffonBlackout"), price: cur.combo },
    roll: { label: "Roll", price: cur.roll },
  };

  const MOTOR_BASE = cur.motorBase;
  const MOTOR_PER_METER = cur.motorPerMeter;

  const defaultRate = TYPES[type]?.price || 9;
  const rate = rateOverride ?? defaultRate;
  const area = Math.round(width * height * 100) / 100;
  const motorQty = type === "combo" ? 2 : 1;
  const motorSurcharge = motor === "electric" ? (MOTOR_BASE + MOTOR_PER_METER * width) * motorQty : 0;
  const extras = motorSurcharge + light.lightExtras;

  const computedBase = area * rate;
  const computedTotal = computedBase + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    const desc = withNote(`ستائر ${TYPES[type]?.label} - ${width}×${height}م = ${area} م²${light.lightDesc}`, note);
    const extrasBreakdown = [
      motorSurcharge > 0 ? { label: "موتور كهربائي", qty: motorQty, unitPrice: MOTOR_BASE + MOTOR_PER_METER * width, total: motorSurcharge } : null,
      light.line,
    ].filter(Boolean);
    onUpdate(desc, price, extras, { type, motor, width, height, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown });
  }, [type, motor, width, height, price, rateOverride, priceOverride, extras, light.lightCount, light.lightDesc, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("curtainType")}</label>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(TYPES).map(([k, v]) => (
            <button key={k} onClick={() => setType(k)}
              className={cn("py-2.5 rounded text-sm font-bold border transition-colors",
                type === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {v.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-400 mt-1">{TYPES[type]?.label}: {TYPES[type]?.price.toFixed(3)} {t("omrPerSqm")}</p>
      </div>

      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("operationMethod")}</label>
        <div className="flex gap-2">
          {([["manual", t("manualOp")], ["electric", t("electricOp")]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setMotor(k as "manual" | "electric")}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                motor === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
        {motor === "electric" && (
          <p className="text-xs text-emerald-600 mt-1">
            {t("motorLabel")}: ({MOTOR_BASE} + {MOTOR_PER_METER} × {width}{t("mUnit")} = {(MOTOR_BASE + MOTOR_PER_METER * width).toFixed(3)})
            {motorQty > 1 && ` × ${motorQty} ${t("motorLabel")}`} = {motorSurcharge.toFixed(3)} {t("omr")}
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("curtainDimensions")}</label>
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">{t("widthM")}</span>
              <span className="text-xs font-mono-en font-bold">{width}</span>
            </div>
            <div className="flex items-center gap-2">
              <input type="range" min={1} max={20} step={0.1} value={width}
                onChange={(e) => setWidth(parseFloat(e.target.value))}
                className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
              <NumField value={width} onChange={setWidth} min={1} max={20}
                className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">{t("heightM")}</span>
              <span className="text-xs font-mono-en font-bold">{height}</span>
            </div>
            <div className="flex items-center gap-2">
              <input type="range" min={1} max={20} step={0.1} value={height}
                onChange={(e) => setHeight(parseFloat(e.target.value))}
                className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
              <NumField value={height} onChange={setHeight} min={1} max={20}
                className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
            </div>
          </div>
        </div>
        <div className="mt-2 text-center py-2 bg-gray-50 rounded border border-gray-100">
          <span className="text-sm text-gray-600">{t("areaLabel")}: </span>
          <span className="font-bold font-mono-en text-gray-900">{area.toFixed(2)}</span>
          <span className="text-sm text-gray-600"> {t("sqmUnit")}</span>
        </div>
      </div>

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

// Legs option shared by the bed and nightstand builders: wooden (15 OMR) or
// aluminium (10 OMR), added to the line's extras. Prices are overridable via
// the category config (config.legs.wood / config.legs.aluminum).
function legWoodPrice(config: any) { return config?.legs?.wood ?? 15; }
function legAluPrice(config: any) { return config?.legs?.aluminum ?? 10; }
function legsExtra(config: any, legs: string): number {
  if (legs === "wood") return legWoodPrice(config);
  if (legs === "aluminum") return legAluPrice(config);
  return 0;
}
function legsDescSuffix(legs: string): string {
  if (legs === "wood") return " - أرجل خشبية";
  if (legs === "aluminum") return " - أرجل ألمنيوم";
  return "";
}

function LegsSelector({ value, onChange, config }: { value: string; onChange: (v: string) => void; config: any }) {
  const { t } = useI18n();
  const opts: Array<[string, string]> = [
    ["none", t("legsNone")],
    ["wood", `${t("legsWood")} (${legWoodPrice(config)})`],
    ["aluminum", `${t("legsAluminum")} (${legAluPrice(config)})`],
  ];
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-600 mb-2">{t("legsLabel")}</label>
      <div className="flex gap-2">
        {opts.map(([k, l]) => (
          <button key={k} type="button" onClick={() => onChange(k)}
            className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
              value === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

const BED_SIZES = ["90x190", "100x200", "120x200", "160x200", "180x200", "200x200", "220x220"];

function BedBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const bedPrices: Record<string, Record<string, number>> = useProdPricing().bed;
  const [type, setType] = useState(initial?.type ?? "wood");
  const [size, setSize] = useState(initial?.size ?? "180x200");
  const [lighting, setLighting] = useState(initial?.lighting ?? false);
  const [legs, setLegs] = useState<string>(initial?.legs ?? "none");
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);

  const defaultRate = bedPrices[type]?.[size] || 160;
  const rate = rateOverride ?? defaultRate;
  const extras = (lighting ? (config.lighting || 20) : 0) + legsExtra(config, legs);
  const computedTotal = rate + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : rate;

  useEffect(() => {
    const typeLabel = type === "wood" ? "خشب" : "قماش";
    const desc = withNote(`سرير ${typeLabel} - ${size} سم${legsDescSuffix(legs)}`, note);
    const extrasBreakdown = [
      lighting ? { label: t("lightingLabel"), qty: 1, unitPrice: config.lighting || 20, total: config.lighting || 20 } : null,
      legs !== "none" ? { label: legs === "wood" ? "أرجل خشبية" : "أرجل ألمنيوم", qty: 1, unitPrice: legsExtra(config, legs), total: legsExtra(config, legs) } : null,
    ].filter(Boolean);
    onUpdate(desc, price, extras, { type, size, lighting, legs, rateOverride, priceOverride, note, extrasBreakdown });
  }, [type, size, lighting, legs, price, extras, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("typeLabel")}</label>
        <div className="flex gap-2">
          {([["wood", t("woodType")], ["fabric", t("fabricType")]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setType(k)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                type === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("sizeLabel")}</label>
        <div className="grid grid-cols-3 gap-2">
          {BED_SIZES.map((s) => (
            <button key={s} onClick={() => setSize(s)}
              className={cn("py-2 rounded text-xs font-bold border transition-colors",
                size === s ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {s}
              <span className="block text-[10px] font-mono-en mt-0.5">{bedPrices[type]?.[s]} {t("omr")}</span>
            </button>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
        <input type="checkbox" checked={lighting} onChange={(e) => setLighting(e.target.checked)} className="rounded" />
        {t("lightingLabel")} (+{config.lighting || 20} {t("omr")})
      </label>
      <LegsSelector value={legs} onChange={setLegs} config={config} />
      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} rateLabel={t("qbBasePriceLabel")} />
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function CladdingBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [type, setType] = useState(initial?.type ?? "type1");
  const [width, setWidth] = useState(initial?.width ?? 3);
  const [height, setHeight] = useState(initial?.height ?? 2.4);
  const [lighting, setLighting] = useState(initial?.lighting ?? false);
  const [lightCount, setLightCount] = useState(initial?.lightCount ?? 1);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const clad = useProdPricing().cladding;
  const TYPES: Record<string, { label: string; price: number }> = {
    type1: { label: "Milamin", price: clad.milamin },
    type2: { label: t("chipboardAlt"), price: clad.chipboard },
  };
  const LIGHT_PRICE = clad.light;

  const defaultRate = TYPES[type]?.price || 45;
  const rate = rateOverride ?? defaultRate;
  const area = Math.round(width * height * 100) / 100;
  const lightSurcharge = lighting ? lightCount * LIGHT_PRICE : 0;
  const computedBase = area * rate;
  const computedTotal = computedBase + lightSurcharge;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - lightSurcharge : computedBase;

  useEffect(() => {
    const desc = withNote(`كلادينج ${TYPES[type]?.label} - ${width}×${height}م = ${area} م²`, note);
    onUpdate(desc, price, lightSurcharge, { type, width, height, lighting, lightCount, rateOverride, priceOverride, note, extrasBreakdown: (lighting && lightCount > 0 ? [{ label: t("lightingLabel"), qty: lightCount, unitPrice: LIGHT_PRICE, total: lightCount * LIGHT_PRICE }] : []) });
  }, [type, width, height, lighting, lightCount, price, rateOverride, priceOverride, lightSurcharge, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("claddingType")}</label>
        <div className="flex gap-2">
          {Object.entries(TYPES).map(([k, v]) => (
            <button key={k} onClick={() => setType(k)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                type === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {v.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-400 mt-1">{TYPES[type]?.label}: {TYPES[type]?.price.toFixed(3)} {t("omrPerSqm")}</p>
      </div>

      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("dimensionsLabel")}</label>
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">{t("widthM")}</span>
              <span className="text-xs font-mono-en font-bold">{width}</span>
            </div>
            <div className="flex items-center gap-2">
              <input type="range" min={0.1} max={10} step={0.1} value={width}
                onChange={(e) => setWidth(parseFloat(e.target.value))}
                className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
              <NumField value={width} onChange={setWidth} min={0.1} max={10}
                className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">{t("heightM")}</span>
              <span className="text-xs font-mono-en font-bold">{height}</span>
            </div>
            <div className="flex items-center gap-2">
              <input type="range" min={0.1} max={10} step={0.1} value={height}
                onChange={(e) => setHeight(parseFloat(e.target.value))}
                className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
              <NumField value={height} onChange={setHeight} min={0.1} max={10}
                className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
            </div>
          </div>
        </div>
        <div className="mt-2 text-center py-2 bg-gray-50 rounded border border-gray-100">
          <span className="text-sm text-gray-600">{t("areaLabel")}: </span>
          <span className="font-bold font-mono-en text-gray-900">{area.toFixed(2)}</span>
          <span className="text-sm text-gray-600"> {t("sqmUnit")}</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("lightingLabel")}</label>
        <div className="flex gap-2">
          {([["none", t("withoutLighting")], ["with", t("withLighting")]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setLighting(k === "with")}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                (lighting ? "with" : "none") === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
        {lighting && (
          <div className="mt-2">
            <StepperRow
              label={t("lightPointsCount")}
              hint={`${LIGHT_PRICE.toFixed(3)} ${t("omr")}`}
              value={lightCount}
              onChange={setLightCount}
              min={1}
              lineTotal={lightSurcharge.toFixed(3)}
            />
          </div>
        )}
      </div>

      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

// Partition (بارتشن): straightforward area pricing — length × width × price/m².
// Uses the same slider + number-field theme as the cladding builder so it feels
// familiar and quick.
function PartitionBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [length, setLength] = useState(initial?.length ?? 3);
  const [width, setWidth] = useState(initial?.width ?? 2.4);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const defaultRate = useProdPricing().rates.partition;
  const light = useLighting(initial);
  const pricePerSqm = rateOverride ?? defaultRate;
  const area = Math.round(length * width * 100) / 100;
  const computedPrice = Math.round(area * pricePerSqm * 1000) / 1000;
  const extras = light.lightExtras;
  useResetFlatOnChange(computedPrice + extras, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedPrice;

  useEffect(() => {
    const desc = withNote(`بارتشن - ${length}×${width}م = ${area} م²${light.lightDesc}`, note);
    onUpdate(desc, price, extras, { length, width, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown: [light.line].filter(Boolean) });
  }, [length, width, area, price, extras, light.lightCount, light.lightDesc, rateOverride, priceOverride, note, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("dimensionsLabel")}</label>
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">{t("lengthM")}</span>
              <span className="text-xs font-mono-en font-bold">{length}</span>
            </div>
            <div className="flex items-center gap-2">
              <input type="range" min={0.5} max={10} step={0.1} value={length}
                onChange={(e) => setLength(parseFloat(e.target.value))}
                className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
              <NumField value={length} onChange={setLength} min={0.5} max={10}
                className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">{t("widthM")}</span>
              <span className="text-xs font-mono-en font-bold">{width}</span>
            </div>
            <div className="flex items-center gap-2">
              <input type="range" min={0.5} max={10} step={0.1} value={width}
                onChange={(e) => setWidth(parseFloat(e.target.value))}
                className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900" />
              <NumField value={width} onChange={setWidth} min={0.5} max={10}
                className="w-16 border border-gray-200 rounded px-2 py-1.5 text-sm font-mono-en text-center" />
            </div>
          </div>
        </div>
        <div className="mt-2 text-center py-2 bg-gray-50 rounded border border-gray-100">
          <span className="text-sm text-gray-600">{t("areaLabel")}: </span>
          <span className="font-bold font-mono-en text-gray-900">{area.toFixed(2)}</span>
          <span className="text-sm text-gray-600"> {t("sqmUnit")}</span>
        </div>
      </div>

      <PriceOverrideRow defaultRate={defaultRate} rate={pricePerSqm} computedPrice={computedPrice}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      <div className="flex items-center justify-between rounded-lg bg-gray-900 text-white px-4 py-2.5">
        <span className="text-sm font-bold font-mono-en">
          {priceOverride != null ? t("qbTotalPriceLabel") : `${area.toFixed(2)} ${t("sqmUnit")} × ${pricePerSqm} ${t("omrPerSqm")}`}
        </span>
        <span className="font-mono-en font-black">{price.toFixed(3)} {t("omr")}</span>
      </div>

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

// Seating set (طقم جلوس): per-piece pricing. Defaults live in @/lib/pricing and
// are editable from the Pricing page; the wooden type adds a per-piece surcharge.
function SofaBuilder({ onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const sofaP = useProdPricing().sofa;
  const light = useLighting(initial);
  const [mode, setMode] = useState<"pieces" | "manual">(initial?.mode ?? "pieces");
  const [type, setType] = useState<string>(initial?.type ?? "standard");
  const [single, setSingle] = useState<number>(initial?.single ?? 0);
  const [dbl, setDbl] = useState<number>(initial?.double ?? 0);
  const [triple, setTriple] = useState<number>(initial?.triple ?? 1);
  const [manualPrice, setManualPrice] = useState<number>(initial?.manualPrice ?? 80);
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);

  const surcharge = type === "wooden" ? sofaP.woodenSurcharge : 0;
  const unit = {
    single: sofaP.single + surcharge,
    double: sofaP.double + surcharge,
    triple: sofaP.triple + surcharge,
  };
  const piecesTotal = single * unit.single + dbl * unit.double + triple * unit.triple;
  const computed = mode === "manual" ? manualPrice : piecesTotal;
  const rate = rateOverride ?? computed;
  useResetFlatOnChange(rate, priceOverride, () => setPriceOverride(null));
  const finalPrice = priceOverride ?? rate;

  useEffect(() => {
    const typeLabel = type === "wooden" ? t("woodenType") : t("standardType");
    let desc: string;
    if (mode === "manual") {
      desc = withNote(`طقم جلوس ${typeLabel}${light.lightDesc}`, note);
    } else {
      const parts: string[] = [];
      if (single > 0) parts.push(`${t("sofaSingle")} ×${single}`);
      if (dbl > 0) parts.push(`${t("sofaDouble")} ×${dbl}`);
      if (triple > 0) parts.push(`${t("sofaTriple")} ×${triple}`);
      const breakdown = parts.length ? ` — ${parts.join("، ")}` : "";
      desc = withNote(`طقم جلوس ${typeLabel}${breakdown}${light.lightDesc}`, note);
    }
    onUpdate(desc, finalPrice, light.lightExtras, { mode, type, single, double: dbl, triple, manualPrice, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown: [light.line].filter(Boolean) });
  }, [mode, type, single, dbl, triple, manualPrice, finalPrice, light.lightCount, light.lightExtras, light.lightDesc, rateOverride, priceOverride, note, onUpdate]);

  const pieceRow = (label: string, unitPrice: number, count: number, setCount: (n: number) => void) => (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-bold text-gray-800 dark:text-gray-100">{label}</p>
        <p className="text-xs text-gray-400 font-mono-en">{unitPrice} {t("omr")} / {t("qbPerPiece")}</p>
      </div>
      <NumStepper value={count} onChange={setCount} min={0} int className="w-32 shrink-0" />
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Pricing mode: per-piece (structured) OR a free manual price. */}
      <div className="flex gap-2">
        {([["pieces", t("sofaModePieces")], ["manual", t("sofaModeManual")]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setMode(k)}
            className={cn("flex-1 py-2 rounded-lg text-sm font-bold border transition-colors",
              mode === k ? "bg-teal-600 text-white border-teal-600" : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300")}>
            {l}
          </button>
        ))}
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("typeLabel")}</label>
        <div className="flex gap-2">
          {[["standard", t("standardType")], ["wooden", t("woodenType")]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setType(k)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                type === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
        {mode === "pieces" && type === "wooden" && (
          <p className="text-xs text-amber-600 mt-1.5 font-semibold">
            {t("qbWoodenSurcharge")} +{sofaP.woodenSurcharge} {t("omr")} / {t("qbPerPiece")}
          </p>
        )}
      </div>

      {mode === "pieces" ? (
        <div className="space-y-3 rounded-lg border border-gray-100 dark:border-gray-700 p-3">
          {pieceRow(t("sofaSingle"), unit.single, single, setSingle)}
          {pieceRow(t("sofaDouble"), unit.double, dbl, setDbl)}
          {pieceRow(t("sofaTriple"), unit.triple, triple, setTriple)}
        </div>
      ) : (
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("price")} ({t("omr")})</label>
          <NumStepper value={manualPrice} onChange={setManualPrice} min={0} step={5} className="w-full" />
        </div>
      )}

      <PriceOverrideRow defaultRate={computed} rate={rate} computedPrice={computed}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} rateLabel={t("qbBasePriceLabel")} />

      <div className="flex items-center justify-between rounded-lg bg-gray-900 text-white px-4 py-2.5">
        <span className="text-sm font-bold">{t("qbTotalPriceLabel")}</span>
        <span className="font-mono-en font-black">{finalPrice.toFixed(3)} {t("omr")}</span>
      </div>

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function NightstandBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const light = useLighting(initial);
  const [type, setType] = useState(initial?.type ?? "standard");
  const [mode, setMode] = useState<"fixed" | "custom">(initial?.mode ?? "fixed");
  const [customLength, setCustomLength] = useState(initial?.customLength ?? 50);
  const [customWidth, setCustomWidth] = useState(initial?.customWidth ?? 50);
  const [customPrice, setCustomPrice] = useState(initial?.customPrice ?? 30);
  const [legs, setLegs] = useState<string>(initial?.legs ?? "none");
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);

  const nsPricing = useProdPricing().nightstand;
  const defaultRate = mode === "fixed" ? ((nsPricing as Record<string, number>)[type] ?? (type === "round" ? 50 : 30)) : customPrice;
  const rate = rateOverride ?? defaultRate;
  const extras = legsExtra(config, legs) + light.lightExtras;
  const computedTotal = rate + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const finalUnit = priceOverride != null ? priceOverride - extras : rate;

  useEffect(() => {
    const typeLabel = type === "round" ? t("roundType") : t("standardType");
    const legsSuffix = legsDescSuffix(legs);
    const extrasBreakdown = [
      legs !== "none" ? { label: legs === "wood" ? "أرجل خشبية" : "أرجل ألمنيوم", qty: 1, unitPrice: legsExtra(config, legs), total: legsExtra(config, legs) } : null,
      light.line,
    ].filter(Boolean);
    const details = { type, mode, customLength, customWidth, customPrice, legs, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown };
    const desc = mode === "fixed"
      ? withNote(`كومودينو ${typeLabel}${legsSuffix}${light.lightDesc}`, note)
      : withNote(`كومودينو ${typeLabel} - ${customLength}×${customWidth} سم${legsSuffix}${light.lightDesc}`, note);
    onUpdate(desc, finalUnit, extras, details);
  }, [type, mode, customLength, customWidth, customPrice, legs, finalUnit, extras, light.lightCount, light.lightDesc, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("nightstandType")}</label>
        <div className="flex gap-2">
          {[["standard", "Standard"], ["round", "Round"]].map(([k, l]) => (
            <button key={k} onClick={() => setType(k)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                type === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("pricingMethod")}</label>
        <div className="flex gap-2">
          {[["fixed", t("fixedMethod")], ["custom", t("customMethod")]].map(([k, l]) => (
            <button key={k} onClick={() => setMode(k as "fixed" | "custom")}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                mode === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
        {mode === "fixed" && (
          <p className="text-xs text-gray-400 mt-2 font-mono-en">{t("price")}: {config[type] || (type === "round" ? 50 : 30)} {t("omr")}</p>
        )}
      </div>
      {mode === "custom" && (
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("lengthCm")}</label>
            <NumField value={customLength} onChange={setCustomLength} min={1} int
              className="field font-mono-en text-center" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("widthCm")}</label>
            <NumField value={customWidth} onChange={setCustomWidth} min={1} int
              className="field font-mono-en text-center" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("priceOMR")}</label>
            <NumField value={customPrice} onChange={setCustomPrice} min={0}
              className="field font-mono-en text-center" />
          </div>
        </div>
      )}
      <LegsSelector value={legs} onChange={setLegs} config={config} />
      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} rateLabel={t("qbBasePriceLabel")} />
      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function DressingBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [length, setLength] = useState(initial?.length ?? 2);
  const [lighting, setLighting] = useState(initial?.lighting ?? false);
  const [lightCount, setLightCount] = useState(initial?.lightCount ?? 1);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const defaultRate = useProdPricing().rates["dressing-table"];
  const rate = rateOverride ?? defaultRate;
  const extras = lighting ? lightCount * (config.lighting || 20) : 0;
  const computedBase = length * rate;
  const computedTotal = computedBase + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    onUpdate(withNote(`تسريحة - ${length} م.ط`, note), price, extras, { length, lighting, lightCount, rateOverride, priceOverride, note, extrasBreakdown: (lighting && lightCount > 0 ? [{ label: t("lightingLabel"), qty: lightCount, unitPrice: config.lighting || 20, total: lightCount * (config.lighting || 20) }] : []) });
  }, [length, lighting, lightCount, price, extras, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("measurementLabel")}</label>
        <div className="flex gap-3 items-center">
          <input type="range" min={1} max={20} step={0.5} value={length}
            onChange={(e) => setLength(parseFloat(e.target.value))}
            className="flex-1 accent-gray-900" />
          <NumField value={length} onChange={setLength} min={1} max={20}
            className="w-20 border border-gray-200 rounded px-2 py-2 text-sm font-mono-en text-center" />
        </div>
      </div>
      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("lightingLabel")}</label>
        <div className="flex gap-2">
          {[[false, t("withoutLighting")], [true, t("withLighting")]].map(([v, l]) => (
            <button key={String(v)} onClick={() => setLighting(v as boolean)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                lighting === v ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l as string}
            </button>
          ))}
        </div>
        {lighting && (
          <div className="mt-3">
            <StepperRow
              label={t("lightingsCount")}
              hint={`${config.lighting || 20} ${t("omr")}`}
              value={lightCount}
              onChange={setLightCount}
              min={1}
              lineTotal={(lightCount * (config.lighting || 20)).toFixed(3)}
            />
          </div>
        )}
      </div>

      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function LaundryBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [area, setArea] = useState(initial?.area ?? 4);
  const [lighting, setLighting] = useState(initial?.lighting ?? false);
  const [lightCount, setLightCount] = useState(initial?.lightCount ?? 1);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const defaultRate = useProdPricing().rates.laundry;
  const rate = rateOverride ?? defaultRate;
  const extras = lighting ? lightCount * (config.lighting || 20) : 0;
  const computedBase = area * rate;
  const computedTotal = computedBase + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    onUpdate(withNote(`غرفة غسيل - ${area} م²`, note), price, extras, { area, lighting, lightCount, rateOverride, priceOverride, note, extrasBreakdown: (lighting && lightCount > 0 ? [{ label: t("lightingLabel"), qty: lightCount, unitPrice: config.lighting || 20, total: lightCount * (config.lighting || 20) }] : []) });
  }, [area, lighting, lightCount, price, extras, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("areaSqm")}</label>
        <div className="flex gap-3 items-center">
          <input type="range" min={1} max={20} step={0.1} value={area}
            onChange={(e) => setArea(parseFloat(e.target.value))}
            className="flex-1 accent-gray-900" />
          <NumField value={area} onChange={setArea} min={1} max={20}
            className="w-20 border border-gray-200 rounded px-2 py-2 text-sm font-mono-en text-center" />
        </div>
      </div>
      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("lightingLabel")}</label>
        <div className="flex gap-2">
          {[[false, t("withoutLighting")], [true, t("withLighting")]].map(([v, l]) => (
            <button key={String(v)} onClick={() => setLighting(v as boolean)}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                lighting === v ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l as string}
            </button>
          ))}
        </div>
        {lighting && (
          <div className="mt-3">
            <StepperRow
              label={t("lightingsCount")}
              hint={`${config.lighting || 20} ${t("omr")}`}
              value={lightCount}
              onChange={setLightCount}
              min={1}
              lineTotal={(lightCount * (config.lighting || 20)).toFixed(3)}
            />
          </div>
        )}
      </div>

      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function TVTableBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const light = useLighting(initial);
  const tvRates = useProdPricing().rates;
  const perSqm = tvRates["tv-table"];
  const perMeter = tvRates["tv-table-meter"];
  // Two TV-table types: "cladding" is priced by area (width × height), "floor"
  // is priced only by linear metre. Back-compat with the earlier method field.
  const [type, setType] = useState<"cladding" | "floor">(
    initial?.type ?? (initial?.method === "meter" ? "floor" : "cladding")
  );
  const [width, setWidth] = useState(initial?.width ?? 1.5);
  const [height, setHeight] = useState(initial?.height ?? 0.5);
  const [length, setLength] = useState(initial?.length ?? 2);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const defaultRate = type === "floor" ? perMeter : perSqm;
  const rate = rateOverride ?? defaultRate;
  const tvArea = Math.round(width * height * 100) / 100;
  const computedPrice = type === "floor" ? length * rate : tvArea * rate;
  const extras = light.lightExtras;
  useResetFlatOnChange(computedPrice + extras, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedPrice;

  useEffect(() => {
    const baseDesc = type === "floor"
      ? `طاولة تلفزيون أرضية - ${length} م.ط`
      : `طاولة تلفزيون مع كلادينج - ${width}×${height}م = ${tvArea} م²`;
    onUpdate(withNote(`${baseDesc}${light.lightDesc}`, note), price, extras, { type, width, height, length, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown: [light.line].filter(Boolean) });
  }, [type, width, height, length, tvArea, price, extras, light.lightCount, light.lightDesc, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-2">{t("typeLabel")}</label>
        <div className="flex gap-2">
          {([["cladding", t("tvTypeCladding")], ["floor", t("tvTypeFloor")]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setType(k as "cladding" | "floor")}
              className={cn("flex-1 py-2.5 rounded text-sm font-bold border transition-colors",
                type === k ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {type === "floor" ? (
        <div>
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("lengthM")} ({t("linearMeterUnit")})</label>
          <NumField value={length} onChange={setLength} min={0.5} className="field font-mono-en text-center" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("widthM")}</label>
            <NumField value={width} onChange={setWidth} min={0.5} className="field font-mono-en text-center" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("heightM")}</label>
            <NumField value={height} onChange={setHeight} min={0.5} className="field font-mono-en text-center" />
          </div>
        </div>
      )}

      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedPrice}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      <div className="text-center py-2 bg-gray-50 rounded border border-gray-100">
        <p className="text-sm font-bold font-mono-en text-gray-900">
          {priceOverride != null
            ? `${t("qbTotalPriceLabel")}: ${price.toFixed(3)} ${t("omr")}`
            : type === "floor"
            ? `${length} ${t("linearMeterUnit")} × ${rate} = ${(length * rate).toFixed(3)} ${t("omr")}`
            : `${tvArea.toFixed(2)} ${t("sqmUnit")} × ${rate} = ${(tvArea * rate).toFixed(3)} ${t("omr")}`}
        </p>
      </div>

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

function GenericBuilder({ cat, onUpdate, initial }: { cat: Category; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const [desc, setDesc] = useState(initial?.desc ?? "");
  const [price, setPrice] = useState(initial?.price ?? (cat.basePrice || 0));
  const [width, setWidth] = useState(initial?.width ?? 1);
  const [height, setHeight] = useState(initial?.height ?? 1);
  const [lighting, setLighting] = useState(initial?.lighting ?? false);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);

  const genConfig = cat.config || {};
  const defaultRate =
    cat.pricingType === "per_sqm"
      ? (genConfig.pricePerSqm || cat.basePrice || 50)
      : cat.pricingType === "per_meter"
      ? (genConfig.pricePerMeter || cat.basePrice || 120)
      : 0;
  const rate = rateOverride ?? defaultRate;
  const genComputed =
    cat.pricingType === "per_sqm" ? width * height * rate
    : cat.pricingType === "per_meter" ? width * rate
    : 0;
  const genExtras = lighting && genConfig.lighting ? genConfig.lighting : 0;
  const genTotal = genComputed + genExtras;
  useResetFlatOnChange(genTotal, priceOverride, () => setPriceOverride(null));

  useEffect(() => {
    let calculatedPrice = price;
    if (cat.pricingType === "per_sqm" || cat.pricingType === "per_meter") {
      // Flat total (when set) is the final price incl. extras; base absorbs it.
      calculatedPrice = priceOverride != null ? priceOverride - genExtras : genComputed;
    }
    const finalDesc = desc || `${cat.nameAr} - ${cat.pricingType === "manual" ? t("customItemLabel") : `${width}${cat.pricingType === "per_sqm" ? `×${height}م` : "م"}`}`;
    onUpdate(finalDesc, calculatedPrice, genExtras, { desc, price, width, height, lighting, rateOverride, priceOverride, extrasBreakdown: (genExtras > 0 ? [{ label: t("lightingLabel"), qty: 1, unitPrice: genExtras, total: genExtras }] : []) });
  }, [desc, price, width, height, lighting, genComputed, genExtras, rateOverride, priceOverride, cat, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("itemDescriptionLabel")}</label>
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)}
          rows={2} className="field-textarea resize-y"
          placeholder={`${cat.nameAr} - ${t("itemDescriptionLabel")}`} />
      </div>

      {cat.pricingType === "manual" ? (
        <div>
          {/* A manual item (e.g. "أخرى") has no automatic price, so anyone may
              enter one — the price lock only guards CHANGING a calculated price. */}
          <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("priceOMR")}</label>
          <NumField value={price} onChange={setPrice} min={0}
            className="field font-mono-en text-center" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-600 mb-1.5">
              {cat.pricingType === "per_meter" ? t("lengthM") : t("widthM")}
            </label>
            <NumField value={width} onChange={setWidth} min={0.5}
              className="field font-mono-en text-center" />
          </div>
          {cat.pricingType === "per_sqm" && (
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("heightM")}</label>
              <NumField value={height} onChange={setHeight} min={0.5}
                className="field font-mono-en text-center" />
            </div>
          )}
        </div>
      )}

      {cat.pricingType !== "manual" && (
        <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={genTotal}
          rateOverride={rateOverride} priceOverride={priceOverride}
          onRateChange={setRateOverride} onPriceChange={setPriceOverride} />
      )}

      {cat.config?.lighting && (
        <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
          <input type="checkbox" checked={lighting} onChange={(e) => setLighting(e.target.checked)} className="rounded" />
          {t("lightingLabel")} (+{cat.config.lighting} {t("omr")})
        </label>
      )}
    </div>
  );
}

// Study table (طاولة مذاكرة): priced by linear metre (default 120), with an
// optional cladding add-on priced by area (default 50/m²) added as extras.
function StudyTableBuilder({ config, onUpdate, initial }: { config: any; onUpdate: BuilderUpdate; initial?: BuilderInitial }) {
  const { t } = useI18n();
  const light = useLighting(initial);
  const [length, setLength] = useState(initial?.length ?? 1.2);
  const [claddingEnabled, setCladdingEnabled] = useState<boolean>(initial?.claddingEnabled ?? false);
  const [claddingWidth, setCladdingWidth] = useState(initial?.claddingWidth ?? 1);
  const [claddingHeight, setCladdingHeight] = useState(initial?.claddingHeight ?? 1);
  const [rateOverride, setRateOverride] = useState<number | null>(initial?.rateOverride ?? null);
  const [priceOverride, setPriceOverride] = useState<number | null>(initial?.priceOverride ?? null);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const defaultRate = useProdPricing().rates["study-table"];
  const rate = rateOverride ?? defaultRate;
  const claddingRate = config?.claddingPerSqm || 50;
  const claddingArea = Math.round(claddingWidth * claddingHeight * 100) / 100;
  const claddingCost = claddingEnabled ? claddingArea * claddingRate : 0;
  const extras = claddingCost + light.lightExtras;
  const computedBase = length * rate;
  const computedTotal = computedBase + extras;
  useResetFlatOnChange(computedTotal, priceOverride, () => setPriceOverride(null));
  const price = priceOverride != null ? priceOverride - extras : computedBase;

  useEffect(() => {
    const parts = [`طاولة مذاكرة - ${length} م.ط`];
    if (claddingEnabled) parts.push(`كلادينج ${claddingWidth}×${claddingHeight}م = ${claddingArea} م²`);
    const extrasBreakdown = [
      claddingEnabled && claddingCost > 0 ? { label: `كلادينج ${claddingWidth}×${claddingHeight}م`, qty: claddingArea, unitPrice: claddingRate, total: claddingCost } : null,
      light.line,
    ].filter(Boolean);
    onUpdate(withNote(`${parts.join(" · ")}${light.lightDesc}`, note), price, extras, {
      length, claddingEnabled, claddingWidth, claddingHeight, lightCount: light.lightCount, rateOverride, priceOverride, note, extrasBreakdown,
    });
  }, [length, claddingEnabled, claddingWidth, claddingHeight, claddingArea, extras, light.lightCount, light.lightDesc, price, rateOverride, priceOverride, note, config, onUpdate]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("measurementLabel")} ({t("linearMeterUnit")})</label>
        <div className="flex gap-3 items-center">
          <input type="range" min={0.5} max={10} step={0.1} value={length}
            onChange={(e) => setLength(parseFloat(e.target.value))}
            className="flex-1 accent-gray-900" />
          <NumField value={length} onChange={setLength} min={0.5} max={10}
            className="w-20 border border-gray-200 rounded px-2 py-2 text-sm font-mono-en text-center" />
        </div>
      </div>

      <PriceOverrideRow defaultRate={defaultRate} rate={rate} computedPrice={computedTotal}
        rateOverride={rateOverride} priceOverride={priceOverride}
        onRateChange={setRateOverride} onPriceChange={setPriceOverride} />

      <div>
        <button type="button" onClick={() => setCladdingEnabled((v) => !v)}
          className={cn("w-full flex items-center justify-between px-4 py-3 rounded border text-sm font-bold transition-colors",
            claddingEnabled ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-200 text-gray-600")}>
          <span>{t("stAddCladding")} ({claddingRate} {t("omrPerSqm")})</span>
          <span>{claddingEnabled ? "✓" : ""}</span>
        </button>

        {claddingEnabled && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("widthM")}</label>
                <NumField value={claddingWidth} onChange={setCladdingWidth} min={0.1}
                  className="field font-mono-en text-center" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("heightM")}</label>
                <NumField value={claddingHeight} onChange={setCladdingHeight} min={0.1}
                  className="field font-mono-en text-center" />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-gray-900 text-white px-4 py-2.5">
              <span className="text-sm font-bold font-mono-en">{claddingArea.toFixed(2)} {t("sqmUnit")} × {claddingRate}</span>
              <span className="font-mono-en font-black">{claddingCost.toFixed(3)} {t("omr")}</span>
            </div>
          </div>
        )}
      </div>

      {light.row}
      <ItemDescriptionField value={note} onChange={setNote} />
    </div>
  );
}

// === Unified dispatcher ===

export function CategoryBuilder({
  cat,
  governorate,
  wilayat,
  onUpdate,
  initial,
  canEditPrice = true,
}: {
  cat: Category;
  governorate: string;
  wilayat: string;
  onUpdate: BuilderUpdate;
  initial?: BuilderInitial;
  canEditPrice?: boolean;
}) {
  const config = cat.config
    ? typeof cat.config === "string"
      ? JSON.parse(cat.config)
      : cat.config
    : {};

  // Production specs selected for this item. Merged into the details the inner
  // builder emits, so one `onUpdate` carries both the pricing control state and
  // the specs. Refs keep the wrapped callback's identity stable (the inner
  // builders list onUpdate in their effect deps) and let a specs change re-emit
  // the last-known payload without re-running every builder effect.
  const [specs, setSpecs] = useState<Record<string, string>>(
    () => (initial?.specs && typeof initial.specs === "object" ? { ...initial.specs } : {})
  );
  const specsRef = useRef(specs);
  specsRef.current = specs;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const lastRef = useRef<{ d: string; p: number; e: number; details: Record<string, any> } | null>(null);

  const wrappedUpdate = useCallback<BuilderUpdate>((d, p, e, details) => {
    lastRef.current = { d, p, e, details: details || {} };
    onUpdateRef.current(d, p, e, { ...(details || {}), specs: specsRef.current });
  }, []);

  const firstSpecEmit = useRef(true);
  useEffect(() => {
    if (firstSpecEmit.current) { firstSpecEmit.current = false; return; }
    const l = lastRef.current;
    if (l) onUpdateRef.current(l.d, l.p, l.e, { ...l.details, specs });
  }, [specs]);

  const inner = (() => {
  switch (cat.id) {
    case "kitchens":
      return <KitchenBuilder config={config} governorate={governorate} wilayat={wilayat} onUpdate={wrappedUpdate} initial={initial} />;
    case "pantry":
      return <PantryBuilder config={config} governorate={governorate} wilayat={wilayat} onUpdate={wrappedUpdate} initial={initial} />;
    case "cabinets":
      return <CabinetBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "nightstand":
      return <NightstandBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "curtains":
      return <CurtainBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "dressing-table":
      return <DressingBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "bed":
      return <BedBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "cladding":
      return <CladdingBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "partition":
      return <PartitionBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "sofa-set":
      return <SofaBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "laundry":
      return <LaundryBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "tv-table":
      return <TVTableBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    case "study-table":
      return <StudyTableBuilder config={config} onUpdate={wrappedUpdate} initial={initial} />;
    default:
      return <GenericBuilder cat={cat} onUpdate={wrappedUpdate} initial={initial} />;
  }
  })();

  return (
    <PricingProvider>
      <CatalogProvider>
        <PriceEditProvider can={canEditPrice}>
          {inner}
          <SpecsSection categoryId={cat.id} specs={specs} onChange={setSpecs} />
        </PriceEditProvider>
      </CatalogProvider>
    </PricingProvider>
  );
}
