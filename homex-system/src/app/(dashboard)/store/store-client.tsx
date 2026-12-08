"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Warehouse, Plus, Search, ScanLine, Loader2, Package, AlertTriangle, Check, X, ChevronLeft } from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { StoreScanner } from "@/components/store-scanner";
import { cn } from "@/lib/utils";

interface Product {
  id: string; name: string; code: string | null; barcode: string; category: string; unit: string;
  location: string | null; stock: number; minStock: number; low: "ok" | "low" | "out"; photo: string | null;
}
const CATS = ["fabric", "wood", "foam", "accessory", "other"];
const UNITS = ["piece", "meter", "sheet", "kg", "carton", "box", "roll"];
const CAT_KEY: Record<string, TranslationKey> = { fabric: "stcFabric", wood: "stcWood", foam: "stcFoam", accessory: "stcAccessory", other: "stcOther" };
const UNIT_KEY: Record<string, TranslationKey> = { piece: "stuPiece", meter: "stuMeter", sheet: "stuSheet", kg: "stuKg", carton: "stuCarton", box: "stuBox", roll: "stuRoll" };

const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));

export function StoreClient() {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const blank = { name: "", code: "", barcode: "", category: "other", unit: "piece", location: "", stock: "", minStock: "", note: "" };
  const [f, setF] = useState(blank);

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (q.trim()) qs.set("q", q.trim());
    if (lowOnly) qs.set("filter", "low");
    fetch(`/api/store/products?${qs}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.products) setProducts(d.products);
    }).finally(() => setLoading(false));
  }, [q, lowOnly]);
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

  const counts = { out: products.filter((p) => p.low === "out").length, low: products.filter((p) => p.low === "low").length };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3 mb-1 flex-wrap">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Warehouse className="w-6 h-6" /> {t("stTitle")}</h1>
        <button onClick={openNew} className="inline-flex items-center gap-2 px-4 h-11 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold">
          <Plus className="w-4 h-4" /> {t("stAdd")}
        </button>
      </div>
      <p className="text-sm text-gray-500 mb-4">{t("stSubtitle")}</p>

      <div className="flex gap-2 mb-3">
        <div className="flex-1 flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3">
          <Search className="w-4 h-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("stSearchPh")} className="flex-1 bg-transparent outline-none py-3 text-sm" />
        </div>
        <button onClick={() => setScanning(true)} className="inline-flex items-center gap-2 px-4 rounded-xl bg-[#4a5740] text-white text-sm font-bold">
          <ScanLine className="w-5 h-5" /> {t("stScan")}
        </button>
      </div>

      {(counts.out + counts.low) > 0 && (
        <button onClick={() => setLowOnly((v) => !v)}
          className={cn("inline-flex items-center gap-2 text-xs font-bold px-3 h-8 rounded-lg mb-3 border",
            lowOnly ? "bg-amber-500 border-amber-500 text-white" : "border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20")}>
          <AlertTriangle className="w-3.5 h-3.5" />
          {counts.out > 0 && <span>{counts.out} {t("stOut")}</span>}
          {counts.out > 0 && counts.low > 0 && <span>·</span>}
          {counts.low > 0 && <span>{counts.low} {t("stLow")}</span>}
        </button>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : products.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-12 text-center">
          <Package className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
          <p className="text-gray-500 font-semibold">{q || lowOnly ? t("stNoMatch") : t("stNone")}</p>
        </div>
      ) : (
        <div className="grid gap-2.5">
          {products.map((p) => (
            <Link key={p.id} href={`/store/${p.id}`}
              className="group flex items-center gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 hover:border-gray-300 dark:hover:border-gray-600">
              <div className="w-14 h-14 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden grid place-items-center bg-gray-50 dark:bg-gray-900/40 shrink-0">
                {p.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.photo} alt="" className="w-full h-full object-cover" />
                  : <Package className="w-6 h-6 text-gray-300 dark:text-gray-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-bold truncate">{p.name}</div>
                <div className="text-xs text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                  {p.code && <span className="font-mono-en">{p.code}</span>}
                  {p.location && <span className="inline-flex items-center gap-1 bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 px-1.5 py-0.5 rounded">{p.location}</span>}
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

function L({ label, hint, full, children }: { label: string; hint?: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={full ? "sm:col-span-2" : ""}>
      <label className="text-xs font-bold text-gray-500 block mb-1">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}
