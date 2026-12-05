"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ShieldAlert, ArrowUpRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

// Dashboard banner: worker documents that are expired or expiring soon. Fetches
// its own summary and renders nothing when there are none, or when the viewer
// lacks the workers permission (the API returns 403 → ignored).
export function WorkerDocsAlert() {
  const { t } = useI18n();
  const [c, setC] = useState<{ expired: number; soon: number } | null>(null);

  useEffect(() => {
    fetch("/api/workers/compliance?summary=1").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && (d.expired || d.soon)) setC({ expired: d.expired || 0, soon: d.soon || 0 });
    }).catch(() => {});
  }, []);

  if (!c) return null;
  const total = c.expired + c.soon;
  const danger = c.expired > 0;

  return (
    <Link href="/workers/compliance"
      className={danger
        ? "flex items-center gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded p-4 mb-4 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
        : "flex items-center gap-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded p-4 mb-4 hover:bg-amber-100 dark:hover:bg-amber-900/30 transition-colors"}>
      <div className={danger
        ? "w-10 h-10 rounded-lg bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300 flex items-center justify-center shrink-0"
        : "w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0"}>
        <ShieldAlert className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className={danger ? "text-sm font-bold text-red-800 dark:text-red-200" : "text-sm font-bold text-amber-800 dark:text-amber-200"}>
          <span className="font-mono-en">{total}</span> {t("wcNav")}
        </p>
        <p className={danger ? "text-xs text-red-600 dark:text-red-400" : "text-xs text-amber-600 dark:text-amber-400"}>
          {c.expired > 0 ? <><span className="font-mono-en">{c.expired}</span> {t("wdExpired")}</> : null}
          {c.expired > 0 && c.soon > 0 ? " · " : null}
          {c.soon > 0 ? <><span className="font-mono-en">{c.soon}</span> {t("wdExpiringSoon")}</> : null}
        </p>
      </div>
      <ArrowUpRight className={danger ? "w-5 h-5 text-red-500 shrink-0" : "w-5 h-5 text-amber-500 shrink-0"} />
    </Link>
  );
}
