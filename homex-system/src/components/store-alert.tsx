"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Warehouse, ArrowUpRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

// Dashboard banner: store products that are out of stock or running low. Fetches
// its own summary; renders nothing when all stocked or the viewer lacks access.
export function StoreAlert() {
  const { t } = useI18n();
  const [c, setC] = useState<{ out: number; low: number } | null>(null);

  useEffect(() => {
    fetch("/api/store/products?summary=1").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && (d.out || d.low)) setC({ out: d.out || 0, low: d.low || 0 });
    }).catch(() => {});
  }, []);

  if (!c) return null;
  const danger = c.out > 0;
  const total = c.out + c.low;

  return (
    <Link href="/store"
      className={danger
        ? "flex items-center gap-3 rounded p-4 mb-4 border transition-colors bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-900/30"
        : "flex items-center gap-3 rounded p-4 mb-4 border transition-colors bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/30"}>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${danger ? "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300" : "bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300"}`}>
        <Warehouse className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-bold ${danger ? "text-red-800 dark:text-red-200" : "text-amber-800 dark:text-amber-200"}`}>
          <span className="font-mono-en">{total}</span> {t("storeNav")}
        </p>
        <p className={`text-xs ${danger ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>
          {c.out > 0 ? <><span className="font-mono-en">{c.out}</span> {t("stOut")}</> : null}
          {c.out > 0 && c.low > 0 ? " · " : null}
          {c.low > 0 ? <><span className="font-mono-en">{c.low}</span> {t("stLow")}</> : null}
        </p>
      </div>
      <ArrowUpRight className={`w-5 h-5 shrink-0 ${danger ? "text-red-500" : "text-amber-500"}`} />
    </Link>
  );
}
