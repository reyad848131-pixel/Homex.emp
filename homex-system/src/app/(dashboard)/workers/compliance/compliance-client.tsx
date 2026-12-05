"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Loader2, AlertTriangle, Clock } from "lucide-react";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { WorkerAvatar } from "@/components/worker-avatar";
import { cn } from "@/lib/utils";

interface Row {
  id: string; type: string; number: string | null; expiryDate: string; daysLeft: number; tone: "expired" | "soon";
  worker: { id: string; name: string; color: string; photoPublicId: string | null };
}
const DOC_TYPE_KEY: Record<string, TranslationKey> = {
  passport: "wdTypePassport", resident_id: "wdTypeResidentId", visa: "wdTypeVisa", labor_card: "wdTypeLaborCard", other: "wdTypeOther",
};

export function ComplianceClient() {
  const { t, dateLocale } = useI18n();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "expired" | "soon">("all");

  useEffect(() => {
    fetch("/api/workers/compliance").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.rows) setRows(d.rows);
    }).finally(() => setLoading(false));
  }, []);

  const counts = { expired: rows.filter((r) => r.tone === "expired").length, soon: rows.filter((r) => r.tone === "soon").length };
  const shown = rows.filter((r) => filter === "all" || r.tone === filter);

  const Chip = ({ id, label, count, cls }: { id: "all" | "expired" | "soon"; label: string; count: number; cls?: string }) => (
    <button onClick={() => setFilter(id)}
      className={cn("inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-sm font-bold border",
        filter === id ? "border-gray-900 dark:border-white bg-gray-900 dark:bg-white text-white dark:text-gray-900" : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300")}>
      {label} <span className={cn("text-xs px-1.5 rounded-full", filter === id ? "bg-white/20" : cls)}>{count}</span>
    </button>
  );

  return (
    <div className="max-w-4xl mx-auto">
      <Link href="/workers" className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white mb-4">
        <ArrowRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" /> {t("wdBack")}
      </Link>

      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck className="w-6 h-6" />
        <h1 className="text-2xl font-bold">{t("wcTitle")}</h1>
      </div>
      <p className="text-sm text-gray-500 mb-5">{t("wcSubtitle")}</p>

      <div className="flex gap-2 mb-5 flex-wrap">
        <Chip id="all" label={t("wcAll")} count={rows.length} cls="bg-gray-100 dark:bg-gray-700" />
        <Chip id="expired" label={t("wdExpired")} count={counts.expired} cls="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" />
        <Chip id="soon" label={t("wdExpiringSoon")} count={counts.soon} cls="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" />
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : shown.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-12 text-center">
          <ShieldCheck className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
          <p className="text-gray-500 font-semibold">{t("wcNoneGood")}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {shown.map((r) => (
            <Link key={r.id} href={`/workers/${r.worker.id}`}
              className="flex items-center gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 hover:border-gray-300 dark:hover:border-gray-600">
              <WorkerAvatar id={r.worker.id} name={r.worker.name} color={r.worker.color} hasPhoto={!!r.worker.photoPublicId} ver={r.worker.photoPublicId?.slice(-10)} />
              <div className="flex-1 min-w-0">
                <div className="font-bold truncate">{r.worker.name}</div>
                <div className="text-xs text-gray-500">
                  {t(DOC_TYPE_KEY[r.type] || "wdTypeOther")}{r.number ? <span className="font-mono-en"> · #{r.number}</span> : null}
                </div>
              </div>
              <div className="text-end shrink-0">
                <div className="text-xs text-gray-500 font-mono-en">{new Date(r.expiryDate).toLocaleDateString(dateLocale, { year: "numeric", month: "short", day: "numeric" })}</div>
                <span className={cn("inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full mt-0.5",
                  r.tone === "expired" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300")}>
                  {r.tone === "expired" ? <><AlertTriangle className="w-3 h-3" /> {Math.abs(r.daysLeft)} {t("wdDaysLeft")} {t("wcOverdueDays")}</> : <><Clock className="w-3 h-3" /> {r.daysLeft} {t("wdDaysLeft")}</>}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
