"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, History, ArrowUp, ArrowDown, ClipboardCheck } from "lucide-react";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface Movement {
  id: string; type: string; delta: number; balance: number; unit: string;
  productName: string; workerName: string | null; supplier: string | null; reason: string | null; byName: string | null; createdAt: string;
}
const UNIT_KEY: Record<string, TranslationKey> = { piece: "stuPiece", meter: "stuMeter", sheet: "stuSheet", kg: "stuKg", carton: "stuCarton", box: "stuBox", roll: "stuRoll" };
const RANGES = [["today", "stToday"], ["7", "stLast7"], ["30", "stLast30"]] as const;
const TYPES = [["all", "stLogAll"], ["in", "stMvIn"], ["out", "stMvOut"], ["count", "stMvCount"]] as const;
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));

export function MovementsClient() {
  const { t, dateLocale } = useI18n();
  const [rows, setRows] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("7");
  const [type, setType] = useState("all");

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({ range });
    if (type !== "all") qs.set("type", type);
    fetch(`/api/store/movements?${qs}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.movements) setRows(d.movements);
    }).finally(() => setLoading(false));
  }, [range, type]);
  useEffect(() => { const id = setTimeout(load, 0); return () => clearTimeout(id); }, [load]);

  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/store" className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white mb-4">
        <ArrowRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" /> {t("stTitle")}
      </Link>

      <h1 className="text-2xl font-bold flex items-center gap-2"><History className="w-6 h-6" /> {t("stLog")}</h1>
      <p className="text-sm text-gray-500 mt-0.5 mb-4">{t("stLogSub")}</p>

      {/* Filters */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {TYPES.map(([v, k]) => <Chip key={v} active={type === v} onClick={() => setType(v)}>{t(k)}</Chip>)}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap ms-auto">
          {RANGES.map(([v, k]) => <Chip key={v} active={range === v} onClick={() => setRange(v)}>{t(k)}</Chip>)}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : rows.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-12 text-center text-gray-500 font-semibold">{t("stLogEmpty")}</div>
      ) : (
        <div className="grid gap-2">
          {rows.map((m) => {
            const tone = m.type === "out" ? "bad" : m.type === "in" ? "ok" : "warn";
            const Icon = m.type === "out" ? ArrowUp : m.type === "in" ? ArrowDown : ClipboardCheck;
            const label = m.type === "out" ? t("stMvOut") : m.type === "in" ? t("stMvIn") : t("stMvCount");
            const when = new Date(m.createdAt).toLocaleString(dateLocale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
            const unit = t(UNIT_KEY[m.unit] || "stuPiece");
            return (
              <div key={m.id} className="flex items-center gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                <div className={cn("w-10 h-10 rounded-lg grid place-items-center shrink-0",
                  tone === "bad" ? "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300"
                  : tone === "ok" ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300")}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{m.productName}</div>
                  <div className="text-xs text-gray-500 mt-0.5 truncate">
                    {label} · {m.byName || "—"}
                    {m.workerName ? ` · ${t("stForWorker")} ${m.workerName}` : ""}
                    {m.supplier ? ` · ${m.supplier}` : ""}
                    {m.reason ? ` · ${m.reason}` : ""}
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className={cn("font-mono-en font-bold", tone === "bad" ? "text-red-600" : tone === "ok" ? "text-emerald-600" : "text-amber-600")}>
                    {m.delta > 0 ? "+" : ""}{fmtNum(m.delta)} <span className="text-[11px] text-gray-400 font-normal">{unit}</span>
                  </div>
                  <div className="text-[11px] text-gray-400 font-mono-en mt-0.5">{when}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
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
