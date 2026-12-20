"use client";

import { useState, useEffect, useRef, useCallback, type ReactNode, type ElementType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Warehouse, Plus, Search, ScanLine, Loader2, Package, Boxes, Wallet, AlertTriangle, PackageX, Check, X, ChevronLeft, FileSpreadsheet, ClipboardCheck, History, ArrowDownUp } from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { StoreScanner } from "@/components/store-scanner";
import { cn } from "@/lib/utils";

interface Product {
  id: string; name: string; code: string | null; barcode: string; category: string; unit: string;
  location: string | null; stock: number; minStock: number; cost: number; value: number;
  low: "ok" | "low" | "out"; photo: string | null;
}
interface Summary { total: number; out: number; low: number; value: number; }
const CATS = ["fabric", "wood", "foam", "accessory", "other"];
const UNITS = ["piece", "meter", "sheet", "kg", "carton", "box", "roll"];
const SORTS = ["low", "name", "stock", "value"] as const;
const CAT_KEY: Record<string, TranslationKey> = { fabric: "stcFabric", wood: "stcWood", foam: "stcFoam", accessory: "stcAccessory", other: "stcOther" };
const UNIT_KEY: Record<string, TranslationKey> = { piece: "stuPiece", meter: "stuMeter", sheet: "stuSheet", kg: "stuKg", carton: "stuCarton", box: "stuBox", roll: "stuRoll" };
const SORT_KEY: Record<string, TranslationKey> = { name: "stSortName", low: "stSortLowFirst", stock: "stSortStockDesc", value: "stSortValueDesc" };

const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));
const fmtMoney = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function StoreClient() {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState<Summary>({ total: 0, out: 0, low: 0, value: 0 });
  const [loading, setLoading] = useState(true);
  const firstLoad = useRef(true);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [sort, setSort] = useState<string>("low");
  const [lowOnly, setLowOnly] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const blank = { name: "", code: "", barcode: "", category: "other", unit: "piece", location: "", stock: "", minStock: "", cost: "", note: "" };
  const [f, setF] = useState(blank);

  const load = useCallback(() => {
    if (firstLoad.current) setLoading(true);
    const qs = new URLSearchParams();
    if (q.trim()) qs.set("q", q.trim());
    if (cat !== "all") qs.set("category", cat);
    if (sort) qs.set("sort", sort);
    if (lowOnly) qs.set("filter", "low");
    fetch(`/api/store/products?${qs}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.products) setProducts(d.products);
      if (d?.summary) setSummary(d.summary);
    }).finally(() => { setLoading(false); firstLoad.current = false; });
  }, [q, cat, sort, lowOnly]);
  useEffect(() => { const id = setTimeout(load, 180); return () => clearTimeout(id); }, [load]);

  const onScan = async (code: string) => {
    setScanning(false);
    const r = await fetch(`/api/store/lookup?barcode=${encodeURIComponent(code)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r?.found) { router.push(`/store/${r.product.id}`); return; }
    toast.error(t("stScanNotFound"));
    setF({ ...blank, barcode: code });
    setShowForm(true);
  };

  const openNew = () => { setF(blank); setShowForm(true); };
  const create = async () => {
    if (!f.name.trim()) { toast.error(t("stName")); return; }
    setSaving(true);
    const res = await fetch("/api/store/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
    setSaving(false);
    if (res?.ok) { const p = await res.json(); toast.success(t("stCreated")); setShowForm(false); router.push(`/store/${p.id}`); return; }
    const code = await res?.json().then((d) => d?.code).catch(() => null);
    toast.error(code === "dup_barcode" ? t("stDupBarcode") : t("stSaveFailed"));
  };

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-1 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Warehouse className="w-6 h-6" /> {t("stTitle")}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{t("stSubtitle")}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/store/count" className="inline-flex items-center gap-2 px-3 h-11 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
            <ClipboardCheck className="w-4 h-4" /> {t("stCountSession")}
          </Link>
          <a href="/api/store/export" className="inline-flex items-center gap-2 px-3 h-11 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
            <FileSpreadsheet className="w-4 h-4" /> {t("stExport")}
          </a>
          <button onClick={openNew} className="inline-flex items-center gap-2 px-4 h-11 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold">
            <Plus className="w-4 h-4" /> {t("stAdd")}
          </button>
        </div>
      </div>

      {/* Summary tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
        <StatTile icon={<Boxes className="w-5 h-5" />} label={t("stSumItems")} value={fmtNum(summary.total)} tone="neutral" />
        <StatTile icon={<Wallet className="w-5 h-5" />} label={t("stSumValue")} value={fmtMoney(summary.value)} suffix={t("stCurrency")} tone="brand" />
        <StatTile icon={<AlertTriangle className="w-5 h-5" />} label={t("stSumLow")} value={fmtNum(summary.low)} tone="amber"
          active={lowOnly} onClick={() => summary.low + summary.out > 0 && setLowOnly((v) => !v)} />
        <StatTile icon={<PackageX className="w-5 h-5" />} label={t("stSumOut")} value={fmtNum(summary.out)} tone="red"
          active={lowOnly} onClick={() => summary.low + summary.out > 0 && setLowOnly((v) => !v)} />
      </div>

      {/* Search + scan */}
      <div className="flex gap-2 mb-3">
        <div className="flex-1 flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3">
          <Search className="w-4 h-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("stSearchPh")} className="flex-1 bg-transparent outline-none py-3 text-sm" />
        </div>
        <button onClick={() => setScanning(true)} className="inline-flex items-center gap-2 px-4 rounded-xl bg-[#4a5740] text-white text-sm font-bold">
          <ScanLine className="w-5 h-5" /> {t("stScan")}
        </button>
      </div>

      {/* Category chips + sort */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap flex-1">
          <Chip active={cat === "all"} onClick={() => setCat("all")}>{t("stAll")}</Chip>
          {CATS.map((c) => <Chip key={c} active={cat === c} onClick={() => setCat(c)}>{t(CAT_KEY[c])}</Chip>)}
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 shrink-0">
          <ArrowDownUp className="w-3.5 h-3.5" />
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="bg-transparent outline-none cursor-pointer font-bold text-gray-700 dark:text-gray-200">
            {SORTS.map((s) => <option key={s} value={s}>{t(SORT_KEY[s])}</option>)}
          </select>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : products.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-12 text-center">
          <Package className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
          <p className="text-gray-500 font-semibold">{q || lowOnly || cat !== "all" ? t("stNoMatch") : t("stNone")}</p>
        </div>
      ) : (
        <div className="grid gap-2.5">
          {products.map((p) => (
            <Link key={p.id} href={`/store/${p.id}`}
              className="group flex items-center gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 hover:border-gray-300 dark:hover:border-gray-600 transition-colors">
              <div className="w-14 h-14 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden grid place-items-center bg-gray-50 dark:bg-gray-900/40 shrink-0">
                {p.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.photo} alt="" className="w-full h-full object-cover" />
                  : <Package className="w-6 h-6 text-gray-300 dark:text-gray-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-bold truncate">{p.name}</div>
                <div className="text-xs text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                  <span className="bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 px-1.5 py-0.5 rounded">{t(CAT_KEY[p.category] || "stcOther")}</span>
                  {p.code && <span className="font-mono-en">{p.code}</span>}
                  {p.location && <span className="inline-flex items-center gap-1 bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 px-1.5 py-0.5 rounded">{p.location}</span>}
                  {p.value > 0 && <span className="font-mono-en text-gray-400">{fmtMoney(p.value)} {t("stCurrency")}</span>}
                </div>
              </div>
              <div className="text-center shrink-0 min-w-[64px]">
                <div className="font-mono-en font-extrabold text-xl leading-none">{fmtNum(p.stock)}</div>
                <div className="text-[11px] text-gray-400 font-bold mt-0.5">{t(UNIT_KEY[p.unit] || "stuPiece")}</div>
              </div>
              <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0",
                p.low === "out" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                : p.low === "low" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300")}>
                {p.low === "out" ? t("stOut") : p.low === "low" ? t("stLow") : t("stValid")}
              </span>
              <ChevronLeft className="w-4 h-4 text-gray-300 dark:text-gray-600 ltr:rotate-180 shrink-0" />
            </Link>
          ))}
        </div>
      )}

      {/* Movement log link */}
      <Link href="/store/movements" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white">
        <History className="w-4 h-4" /> {t("stLog")}
      </Link>

      {scanning && <StoreScanner onResult={onScan} onClose={() => setScanning(false)} />}

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowForm(false)}>
          <div className="bg-white dark:bg-gray-800 w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-lg">{t("stAdd")}</h2>
              <button onClick={() => setShowForm(false)} className="w-8 h-8 grid place-items-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <L label={t("stName")} full><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="field w-full" autoFocus /></L>
              <L label={t("stCode")}><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} className="field w-full font-mono-en" /></L>
              <L label={t("stBarcode")} hint={t("stBarcodeAuto")}><input value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} className="field w-full font-mono-en" dir="ltr" /></L>
              <L label={t("stCategory")}><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className="field w-full">{CATS.map((c) => <option key={c} value={c}>{t(CAT_KEY[c])}</option>)}</select></L>
              <L label={t("stUnit")}><select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} className="field w-full">{UNITS.map((u) => <option key={u} value={u}>{t(UNIT_KEY[u])}</option>)}</select></L>
              <L label={t("stLocation")}><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className="field w-full" /></L>
              <L label={t("stOpening")}><input type="number" min="0" step="any" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} className="field w-full font-mono-en" /></L>
              <L label={t("stMinStock")}><input type="number" min="0" step="any" value={f.minStock} onChange={(e) => setF({ ...f, minStock: e.target.value })} className="field w-full font-mono-en" /></L>
              <L label={t("stCost")} hint={t("stCostHint")}><input type="number" min="0" step="any" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} className="field w-full font-mono-en" /></L>
            </div>
            <button onClick={create} disabled={saving} className="mt-4 w-full inline-flex items-center justify-center gap-2 h-11 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("stCreate")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatTile({ icon, label, value, suffix, tone, active, onClick }: {
  icon: ReactNode; label: string; value: string; suffix?: string; tone: "neutral" | "brand" | "amber" | "red"; active?: boolean; onClick?: () => void;
}) {
  const tones = {
    neutral: "text-gray-500",
    brand: "text-[#4a5740]",
    amber: "text-amber-600 dark:text-amber-400",
    red: "text-red-600 dark:text-red-400",
  } as const;
  const Comp: ElementType = onClick ? "button" : "div";
  return (
    <Comp onClick={onClick}
      className={cn("text-start bg-white dark:bg-gray-800 border rounded-xl p-3.5 transition-colors",
        active ? "border-amber-400 ring-1 ring-amber-300 dark:ring-amber-700" : "border-gray-200 dark:border-gray-700",
        onClick && "hover:border-gray-300 dark:hover:border-gray-600 cursor-pointer")}>
      <div className={cn("flex items-center gap-1.5 text-xs font-bold", tones[tone])}>{icon}<span className="text-gray-500 dark:text-gray-400">{label}</span></div>
      <div className="mt-1.5 flex items-baseline gap-1">
        <span className="font-mono-en font-black text-2xl leading-none">{value}</span>
        {suffix && <span className="text-xs font-bold text-gray-400">{suffix}</span>}
      </div>
    </Comp>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick}
      className={cn("text-xs font-bold px-3 h-8 rounded-lg border transition-colors",
        active ? "bg-gray-900 border-gray-900 text-white dark:bg-white dark:border-white dark:text-gray-900"
        : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800")}>
      {children}
    </button>
  );
}

function L({ label, hint, full, children }: { label: string; hint?: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={full ? "sm:col-span-2" : ""}>
      <label className="text-xs font-bold text-gray-500 block mb-1">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}
