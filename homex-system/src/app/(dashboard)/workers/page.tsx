"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { HardHat, Plus, Check, ChevronLeft, AlertTriangle, Clock, ShieldAlert } from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { WORKER_COLORS, initials } from "@/lib/workers";
import { WorkerAvatar } from "@/components/worker-avatar";
import { cn } from "@/lib/utils";

interface Worker {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
  soonestExpiry?: string | null;
  photoPublicId?: string | null;
}

function Avatar({ color, name, size = 40 }: { color: string; name: string; size?: number }) {
  return (
    <span className="grid place-items-center rounded-xl font-black shrink-0"
      style={{ width: size, height: size, background: color, color: "#0c0c0e", fontSize: size * 0.4 }}>
      {initials(name)}
    </span>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {WORKER_COLORS.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)}
          className={cn("w-7 h-7 rounded-lg transition-transform", value === c ? "ring-2 ring-offset-2 ring-gray-900 dark:ring-white dark:ring-offset-gray-900 scale-110" : "hover:scale-110")}
          style={{ background: c }} aria-label={c} />
      ))}
    </div>
  );
}

export default function WorkersPage() {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(WORKER_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [alertCount, setAlertCount] = useState(0);
  const toast = useToast();
  const { t } = useI18n();

  useEffect(() => {
    fetch("/api/workers/compliance?summary=1").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d) setAlertCount((d.expired || 0) + (d.soon || 0));
    }).catch(() => {});
  }, []);

  const load = () => {
    setLoading(true);
    fetch("/api/workers?all=true")
      .then((r) => (r.ok ? r.json() : []))
      .then((w) => setWorkers(Array.isArray(w) ? w : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditingId(null); setName("");
    const used = workers.map((w) => w.color);
    setColor(WORKER_COLORS.find((c) => !used.includes(c)) || WORKER_COLORS[0]);
    setShowForm(true);
  };
  const cancel = () => { setShowForm(false); setEditingId(null); setName(""); };

  const save = async () => {
    if (!name.trim()) { toast.error(t("wkEnterName")); return; }
    setSaving(true);
    try {
      const res = editingId
        ? await fetch(`/api/workers/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, color }) })
        : await fetch("/api/workers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, color }) });
      if (!res.ok) { toast.error(t("wkSaveFailed")); return; }
      toast.success(editingId ? t("wkUpdated") : t("wkAdded"));
      cancel(); load();
    } catch { toast.error(t("wkSaveError")); }
    finally { setSaving(false); }
  };

  // Document-expiry flag shown on the card (red = expired, amber = ≤60 days).
  const expiryFlag = (iso?: string | null) => {
    if (!iso) return null;
    const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5);
    if (days < 0) return { expired: true } as const;
    if (days <= 60) return { expired: false, days } as const;
    return null;
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><HardHat className="w-6 h-6" /> {t("workers")}</h1>
          <p className="text-sm text-gray-500 mt-1">{t("wkSubtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/workers/compliance" className="inline-flex items-center gap-2 px-4 h-11 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50 relative">
            <ShieldAlert className="w-4 h-4" /> {t("wcNav")}
            {alertCount > 0 && <span className="absolute -top-1.5 -end-1.5 min-w-5 h-5 px-1 grid place-items-center rounded-full bg-red-600 text-white text-[11px] font-bold">{alertCount}</span>}
          </Link>
          <button onClick={openNew} className="inline-flex items-center gap-2 px-4 h-11 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold">
            <Plus className="w-4 h-4" /> {t("wkAdd")}
          </button>
        </div>
      </div>

      {showForm && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-5">
          <h2 className="font-bold mb-4">{editingId ? t("wkEditTitle") : t("wkNew")}</h2>
          <div className="flex items-center gap-4 mb-4">
            <Avatar color={color} name={name || "?"} size={52} />
            <div className="flex-1">
              <label className="text-xs font-bold text-gray-500 block mb-1">{t("wkName")}</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder={t("wkNamePh")} autoFocus />
            </div>
          </div>
          <label className="text-xs font-bold text-gray-500 block mb-2">{t("wkColor")}</label>
          <ColorPicker value={color} onChange={setColor} />
          <div className="flex gap-2 mt-5">
            <button onClick={save} disabled={saving} className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
              <Check className="w-4 h-4" /> {saving ? t("savingDots") : t("save")}
            </button>
            <button onClick={cancel} className="px-4 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300">{t("cancel")}</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-16 text-gray-400">{t("loadingDots")}</div>
      ) : workers.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-12 text-center">
          <HardHat className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
          <p className="text-gray-500 font-semibold">{t("wkNone")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {workers.map((w) => {
            const flag = expiryFlag(w.soonestExpiry);
            return (
              <Link key={w.id} href={`/workers/${w.id}`} className={cn(
                "group bg-white dark:bg-gray-800 border rounded-xl p-4 flex items-center gap-3 transition-all hover:border-gray-300 dark:hover:border-gray-600 hover:shadow-sm",
                w.isActive ? "border-gray-200 dark:border-gray-700" : "border-gray-200 dark:border-gray-700 opacity-55"
              )}>
                <WorkerAvatar id={w.id} name={w.name} color={w.color} hasPhoto={!!w.photoPublicId} ver={w.photoPublicId?.slice(-10)} />
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{w.name}</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] font-bold">
                      {w.isActive ? <span className="text-emerald-600 dark:text-emerald-400">{t("wkActive")}</span> : <span className="text-gray-400">{t("wkInactive")}</span>}
                    </span>
                    {flag && (
                      <span className={cn("inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-full",
                        flag.expired ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300")}>
                        {flag.expired ? <AlertTriangle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {flag.expired ? t("wdExpired") : t("wdExpiringSoon")}
                      </span>
                    )}
                  </div>
                </div>
                <ChevronLeft className="w-4 h-4 text-gray-300 dark:text-gray-600 group-hover:text-gray-500 ltr:rotate-180 shrink-0" />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
