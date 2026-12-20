"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, ClipboardCheck, Check, Search } from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface Product { id: string; name: string; code: string | null; category: string; unit: string; location: string | null; stock: number; }
const UNIT_KEY: Record<string, TranslationKey> = { piece: "stuPiece", meter: "stuMeter", sheet: "stuSheet", kg: "stuKg", carton: "stuCarton", box: "stuBox", roll: "stuRoll" };
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));

export function CountClient() {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  // counted[id] = the typed actual value (string). Empty / missing = not counted yet.
  const [counted, setCounted] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/store/products?sort=name").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.products) setProducts(d.products);
    }).finally(() => setLoading(false));
  }, []);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return products;
    return products.filter((p) => p.name.toLowerCase().includes(s) || (p.code || "").toLowerCase().includes(s));
  }, [products, q]);

  const countedCount = Object.values(counted).filter((v) => v.trim() !== "" && isFinite(Number(v))).length;
  const changes = products.filter((p) => {
    const v = counted[p.id];
    return v !== undefined && v.trim() !== "" && isFinite(Number(v)) && Number(v) !== p.stock;
  });

  const save = async () => {
    if (changes.length === 0) { toast.error(t("stCountNothing")); return; }
    setSaving(true);
    const items = changes.map((p) => ({ id: p.id, actual: Number(counted[p.id]) }));
    const res = await fetch("/api/store/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) }).catch(() => null);
    setSaving(false);
    if (res?.ok) { toast.success(t("stCountSavedN")); router.push("/store"); return; }
    toast.error(t("stSaveFailed"));
  };

  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/store" className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white mb-4">
        <ArrowRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" /> {t("stTitle")}
      </Link>

      <div className="flex items-start justify-between gap-3 mb-1 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardCheck className="w-6 h-6" /> {t("stCountSession")}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{t("stCountSessionSub")}</p>
        </div>
      </div>

      {/* Progress + search */}
      <div className="flex items-center gap-2 my-4 flex-wrap">
        <span className="text-xs font-bold text-gray-500 bg-gray-100 dark:bg-gray-800 rounded-lg px-3 h-9 inline-flex items-center">
          <span className="font-mono-en">{countedCount}</span>/<span className="font-mono-en">{products.length}</span>
        </span>
        {changes.length > 0 && <span className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 h-9 inline-flex items-center">{changes.length} {t("stCountDiff")}</span>}
        <div className="flex-1 min-w-[160px] flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3">
          <Search className="w-4 h-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("stSearchPh")} className="flex-1 bg-transparent outline-none py-2.5 text-sm" />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : (
        <div className="grid gap-2 pb-24">
          {shown.map((p) => {
            const v = counted[p.id] ?? "";
            const has = v.trim() !== "" && isFinite(Number(v));
            const diff = has ? Number(v) - p.stock : 0;
            return (
              <div key={p.id} className="flex items-center gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{p.name}</div>
                  <div className="text-xs text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                    {p.code && <span className="font-mono-en">{p.code}</span>}
                    {p.location && <span className="bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded">{p.location}</span>}
                  </div>
                </div>
                <div className="text-center shrink-0">
                  <div className="text-[11px] text-gray-400 font-bold">{t("stCountSystem")}</div>
                  <div className="font-mono-en font-bold">{fmtNum(p.stock)}</div>
                </div>
                <div className="shrink-0 w-24">
                  <input value={v} onChange={(e) => setCounted((c) => ({ ...c, [p.id]: e.target.value }))}
                    inputMode="decimal" placeholder={t("stCountActual")}
                    className="w-full text-center font-mono-en font-bold rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent py-2 outline-none focus:border-[#4a5740]" />
                  <div className={cn("text-[11px] font-bold text-center mt-1", !has ? "text-gray-300 dark:text-gray-600" : diff === 0 ? "text-emerald-600" : diff > 0 ? "text-emerald-600" : "text-red-600")}>
                    {!has ? t("stCountUncounted") : diff === 0 ? t("stCountMatch") : <span className="font-mono-en">{diff > 0 ? "+" : ""}{fmtNum(diff)}</span>} <span className="text-gray-400 font-normal">{has && diff !== 0 ? t(UNIT_KEY[p.unit] || "stuPiece") : ""}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky save bar */}
      <div className="fixed inset-x-0 bottom-0 bg-white/90 dark:bg-gray-900/90 backdrop-blur border-t border-gray-200 dark:border-gray-700 p-3" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom,0px))" }}>
        <div className="max-w-3xl mx-auto">
          <button onClick={save} disabled={saving || changes.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl bg-[#4a5740] text-white font-bold disabled:opacity-40">
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
            {t("stCountSaveAll")} {changes.length > 0 && <span className="font-mono-en">({changes.length})</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
