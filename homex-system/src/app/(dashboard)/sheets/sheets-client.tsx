"use client";

import { useEffect, useState } from "react";
import { Layers, Save, Loader2, Info } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/components/toast";
import {
  DEFAULT_SHEETS, BED_SIZE_KEYS_SHEETS, SHEET_CATEGORY_KEYS, CATEGORY_DRIVER,
  type SheetsConfig, type SheetDriver,
} from "@/lib/sheets";

// Bilingual category labels, keyed by category slug (Category.id).
const CAT_LABEL: Record<string, { ar: string; en: string }> = {
  kitchens: { ar: "المطابخ", en: "Kitchens" },
  pantry: { ar: "بانتري", en: "Pantry" },
  cabinets: { ar: "الخزائن", en: "Cabinets" },
  nightstand: { ar: "كومودينو", en: "Nightstand" },
  curtains: { ar: "الستائر", en: "Curtains" },
  "dressing-table": { ar: "تسريحة", en: "Dressing table" },
  bed: { ar: "السرير", en: "Bed" },
  cladding: { ar: "الكلادينق", en: "Cladding" },
  "tv-table": { ar: "طاولة تلفزيون", en: "TV table" },
  "office-desk": { ar: "مكتب", en: "Office desk" },
  "coffee-corner": { ar: "كوفي كورنر", en: "Coffee corner" },
  "sofa-set": { ar: "أطقم الجلوس", en: "Sofa set" },
  laundry: { ar: "غرفة الغسيل", en: "Laundry" },
  partition: { ar: "بارتشن", en: "Partition" },
  "study-table": { ar: "طاولة مذاكرة", en: "Study table" },
  other: { ar: "أخرى", en: "Other" },
};

export default function SheetsClient() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [s, setS] = useState<SheetsConfig>(DEFAULT_SHEETS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const catLabel = (id: string) => (locale === "en" ? CAT_LABEL[id]?.en : CAT_LABEL[id]?.ar) || id;
  // Per-driver unit suffix shown next to each field.
  const unitLabel = (d: SheetDriver) =>
    d === "meter" ? t("sheetsPerMeter") : d === "area" ? t("sheetsPerSqm") : t("sheetsPerUnit");

  useEffect(() => {
    fetch("/api/sheets")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setS(d as SheetsConfig); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/sheets", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { setS(data as SheetsConfig); toast.success(t("sheetsSaved")); }
      else toast.error(data.error || t("saveFailed"));
    } catch { toast.error(t("serverConnectionError")); }
    finally { setSaving(false); }
  };

  if (loading) {
    return <div className="p-6 flex items-center gap-2 text-gray-500"><Loader2 className="w-5 h-5 animate-spin" /> …</div>;
  }

  const card = "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5";

  // A labelled whole-number field with a unit suffix (sheets per m / m² / piece).
  const Field = ({ value, onChange, label, unit }: { value: number; onChange: (n: number) => void; label: string; unit: string }) => (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">{label}</span>
      <span className="flex items-center gap-1.5 shrink-0">
        <input
          type="number" min={0} step={0.1} value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(Math.max(0, parseFloat(e.target.value) || 0))}
          className="field font-mono-en text-center w-24"
        />
        <span className="text-[11px] font-semibold text-gray-400 w-16">{unit}</span>
      </span>
    </label>
  );

  const setCat = (id: string, n: number) => setS((p) => ({ ...p, categories: { ...p.categories, [id]: n } }));

  // Non-special categories (kitchen/bed/sofa have their own cards).
  const otherCats = SHEET_CATEGORY_KEYS.filter((id) => id !== "curtains"); // curtains = fabric (no wood)

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5 pb-28">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-900/20 grid place-items-center text-amber-600 shrink-0">
          <Layers className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold">{t("sheetsTitle")}</h1>
          <p className="text-sm text-gray-500">{t("sheetsSubtitle")}</p>
        </div>
      </div>

      <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{t("sheetsInternalNote")} · {t("sheetsSizeRef")}</span>
      </div>

      {/* Kitchens — sheets per linear metre, by unit type */}
      <div className={card}>
        <h2 className="text-base font-bold mb-1">{catLabel("kitchens")}</h2>
        <p className="text-xs text-gray-400 mb-4">{t("sheetsKitchenHint")}</p>
        <div className="space-y-3">
          <Field label={t("unit1Label")} unit={t("sheetsPerMeter")} value={s.kitchen["1unit"]}
            onChange={(n) => setS((p) => ({ ...p, kitchen: { ...p.kitchen, "1unit": n } }))} />
          <Field label={t("unit2Label")} unit={t("sheetsPerMeter")} value={s.kitchen["2unit"]}
            onChange={(n) => setS((p) => ({ ...p, kitchen: { ...p.kitchen, "2unit": n } }))} />
          <Field label={t("unit3Label")} unit={t("sheetsPerMeter")} value={s.kitchen["3unit"]}
            onChange={(n) => setS((p) => ({ ...p, kitchen: { ...p.kitchen, "3unit": n } }))} />
        </div>
      </div>

      {/* Beds — sheets per unit, by size */}
      <div className={card}>
        <h2 className="text-base font-bold mb-4">{catLabel("bed")}</h2>
        <div className="space-y-3">
          {BED_SIZE_KEYS_SHEETS.map((size) => (
            <Field key={size} label={size} unit={t("sheetsPerUnit")} value={s.bed[size] ?? 0}
              onChange={(n) => setS((p) => ({ ...p, bed: { ...p.bed, [size]: n } }))} />
          ))}
        </div>
      </div>

      {/* Sofa sets — sheets per unit, by seat type */}
      <div className={card}>
        <h2 className="text-base font-bold mb-4">{catLabel("sofa-set")}</h2>
        <div className="space-y-3">
          <Field label={t("sofaSingle")} unit={t("sheetsPerUnit")} value={s.sofa.single}
            onChange={(n) => setS((p) => ({ ...p, sofa: { ...p.sofa, single: n } }))} />
          <Field label={t("sofaDouble")} unit={t("sheetsPerUnit")} value={s.sofa.double}
            onChange={(n) => setS((p) => ({ ...p, sofa: { ...p.sofa, double: n } }))} />
          <Field label={t("sofaTriple")} unit={t("sheetsPerUnit")} value={s.sofa.triple}
            onChange={(n) => setS((p) => ({ ...p, sofa: { ...p.sofa, triple: n } }))} />
        </div>
      </div>

      {/* Everything else — one rate per category (unit follows the product) */}
      <div className={card}>
        <h2 className="text-base font-bold mb-4">{t("sheetsOtherProducts")}</h2>
        <div className="space-y-3">
          {otherCats.map((id) => (
            <Field key={id} label={catLabel(id)} unit={unitLabel(CATEGORY_DRIVER[id])} value={s.categories[id] ?? 0}
              onChange={(n) => setCat(id, n)} />
          ))}
        </div>
      </div>

      <div className="fixed bottom-0 inset-x-0 sm:static bg-white/90 dark:bg-gray-900/90 sm:bg-transparent backdrop-blur sm:backdrop-blur-0 border-t sm:border-0 border-gray-200 dark:border-gray-700 p-4 sm:p-0 flex justify-end">
        <button onClick={save} disabled={saving}
          className="inline-flex items-center gap-2 bg-gray-900 dark:bg-white dark:text-gray-900 text-white px-6 h-11 rounded-lg text-sm font-bold disabled:opacity-50">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {t("save")}
        </button>
      </div>
    </div>
  );
}
