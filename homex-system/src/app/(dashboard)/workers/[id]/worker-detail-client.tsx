"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Plus, Pencil, Trash2, Check, Power, Loader2, FileText, CalendarClock, X, Paperclip, Eye, Download, Lock, Camera, AlertTriangle, UserX, UserRound, Globe, Phone, Briefcase, Wallet, CalendarDays, Cake, IdCard, History, Printer, ScanLine } from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { compressImage } from "@/components/production-spec";
import { WorkerAvatar } from "@/components/worker-avatar";
import { ImageEditor } from "@/components/image-editor";
import { WORKER_COLORS, initials } from "@/lib/workers";
import { cn } from "@/lib/utils";

interface WDocHistory { id: string; oldNumber: string | null; oldExpiry: string | null; changedAt: string; }
interface WDoc {
  id: string; type: string; number: string | null; expiryDate: string | null; note: string | null;
  filePublicId: string | null; fileMime: string | null; fileName: string | null; fileBytes: number | null;
  fileBackPublicId: string | null; fileBackMime: string | null;
  history?: WDocHistory[];
}
interface Worker {
  id: string; name: string; color: string; isActive: boolean; notes: string | null; photoPublicId: string | null;
  nationality: string | null; birthDate: string | null; startDate: string | null; phone: string | null; jobTitle: string | null;
  salary: number | null; canSeeSalary?: boolean; canDocs?: boolean;
  documents: WDoc[];
}

const DOC_TYPES = ["passport", "resident_id", "visa", "labor_card", "other"] as const;
const DOC_TYPE_KEY: Record<string, TranslationKey> = {
  passport: "wdTypePassport", resident_id: "wdTypeResidentId", visa: "wdTypeVisa", labor_card: "wdTypeLaborCard", other: "wdTypeOther",
};

// Days until expiry (null = no date). Negative = already expired.
function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  return Math.ceil(ms / 864e5);
}
function expiryTone(d: number | null): { key: TranslationKey; cls: string } {
  if (d === null) return { key: "wdNoExpiry", cls: "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300" };
  if (d < 0) return { key: "wdExpired", cls: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" };
  if (d <= 60) return { key: "wdExpiringSoon", cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" };
  return { key: "wdValid", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" };
}

function Avatar({ color, name, size = 48 }: { color: string; name: string; size?: number }) {
  return <span className="grid place-items-center rounded-xl font-black shrink-0"
    style={{ width: size, height: size, background: color, color: "#0c0c0e", fontSize: size * 0.4 }}>{initials(name)}</span>;
}

const toDateInput = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");

export function WorkerDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { t, dateLocale } = useI18n();
  const [w, setW] = useState<Worker | null>(null);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(WORKER_COLORS[0]);

  const load = useCallback(() => {
    setLoading(true);
    fetch(`/api/workers/${id}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d) { setW(d); setNotes(d.notes || ""); setName(d.name); setColor(d.color); }
    }).finally(() => setLoading(false));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const saveNotes = async () => {
    setSavingNotes(true);
    const res = await fetch(`/api/workers/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes }) }).catch(() => null);
    setSavingNotes(false);
    if (res?.ok) toast.success(t("wdNotesSaved")); else toast.error(t("wkSaveFailed"));
  };

  const saveHeader = async () => {
    const res = await fetch(`/api/workers/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, color }) }).catch(() => null);
    if (res?.ok) { toast.success(t("wkUpdated")); setEditingHeader(false); load(); } else toast.error(t("wkSaveFailed"));
  };
  const toggleActive = async () => {
    if (!w) return;
    const res = await fetch(`/api/workers/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !w.isActive }) }).catch(() => null);
    if (res?.ok) load();
  };
  const removeWorker = async () => {
    if (!confirm(t("wkDeleteConfirm"))) return;
    const res = await fetch(`/api/workers/${id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    toast.success(d.deactivated ? t("wkDeactivated") : t("wkDeleted"));
    router.push("/workers");
  };
  const clearPhoto = async () => {
    const res = await fetch(`/api/workers/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clearPhoto: true }) }).catch(() => null);
    if (res?.ok) { toast.success(t("wdPhotoRemoved")); load(); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  if (!w) return <div className="p-10 text-center text-gray-400">404</div>;

  // Overall document health: 0 = expired, 1 = expiring soon, 2 = all valid.
  const docs = w.documents || [];
  let worst = 2;
  for (const d of docs) {
    const dd = daysUntil(d.expiryDate);
    if (dd === null) continue;
    if (dd < 0) worst = Math.min(worst, 0);
    else if (dd <= 60) worst = Math.min(worst, 1);
  }
  const summary = { count: docs.length, worst };

  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/workers" className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white mb-4">
        <ArrowRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" /> {t("wdBack")}
      </Link>

      {/* Header */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-5">
        {!editingHeader ? (
          <div className="flex items-center gap-4">
            <WorkerAvatar id={w.id} name={w.name} color={w.color} hasPhoto={!!w.photoPublicId} ver={w.photoPublicId?.slice(-10)} size={56} />
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold truncate">{w.name}</h1>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className={cn("text-xs font-bold", w.isActive ? "text-emerald-600 dark:text-emerald-400" : "text-gray-400")}>
                  {w.isActive ? t("wkActive") : t("wkInactive")}
                </span>
                {summary.count > 0 && (
                  <>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                      <FileText className="w-3 h-3" /> {summary.count} {t("wdDocsCount")}
                    </span>
                    {summary.worst <= 1 ? (
                      <span className={cn("inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full",
                        summary.worst === 0 ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300")}>
                        <AlertTriangle className="w-3 h-3" /> {t("wdNeedsAttention")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                        <Check className="w-3 h-3" /> {t("wdAllValid")}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {w.photoPublicId && (
                <button onClick={clearPhoto} title={t("wdRemovePhoto")} className="w-9 h-9 grid place-items-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"><UserX className="w-4 h-4" /></button>
              )}
              <button onClick={toggleActive} title={w.isActive ? t("wkDeactivate") : t("wkActivate")} className="w-9 h-9 grid place-items-center rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700"><Power className="w-4 h-4" /></button>
              <button onClick={() => setEditingHeader(true)} title={t("edit")} className="w-9 h-9 grid place-items-center rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700"><Pencil className="w-4 h-4" /></button>
              <button onClick={removeWorker} title={t("delete")} className="w-9 h-9 grid place-items-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 flex-wrap">
            <Avatar color={color} name={name || "?"} size={56} />
            <div className="flex-1 min-w-[200px]">
              <input value={name} onChange={(e) => setName(e.target.value)} className="field mb-2" />
              <div className="flex flex-wrap gap-1.5">
                {WORKER_COLORS.map((c) => <button key={c} onClick={() => setColor(c)} className={cn("w-6 h-6 rounded-lg", color === c && "ring-2 ring-offset-1 ring-gray-900 dark:ring-white")} style={{ background: c }} />)}
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={saveHeader} className="inline-flex items-center gap-1 px-3 h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold"><Check className="w-4 h-4" /> {t("save")}</button>
              <button onClick={() => { setEditingHeader(false); setName(w.name); setColor(w.color); }} className="px-3 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300">{t("cancel")}</button>
            </div>
          </div>
        )}
      </div>

      {/* Print / export toolbar */}
      <div className="flex flex-wrap gap-2 mb-5">
        <a href={`/api/workers/${w.id}/card`} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50">
          <Printer className="w-4 h-4" /> {t("wfPrintFile")}
        </a>
        <a href={`/api/workers/${w.id}/card?badge=1`} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50">
          <IdCard className="w-4 h-4" /> {t("wfBadge")}
        </a>
        <a href={`/api/workers/${w.id}/card?format=csv`}
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50">
          <Download className="w-4 h-4" /> {t("wfCsv")}
        </a>
      </div>

      {/* Worker info (HR) */}
      <WorkerInfo w={w} onSaved={load} t={t} dateLocale={dateLocale} />

      {/* Documents (hidden for users without document access) */}
      {w.canDocs !== false && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-5">
          <h2 className="font-bold flex items-center gap-2 mb-4"><FileText className="w-5 h-5" /> {t("wdDocuments")}</h2>
          <DocumentsEditor workerId={w.id} docs={w.documents} photoPublicId={w.photoPublicId} onChanged={load} t={t} dateLocale={dateLocale} />
        </div>
      )}

      {/* Notes */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
        <h2 className="font-bold flex items-center gap-2 mb-3"><CalendarClock className="w-5 h-5" /> {t("wdNotes")}</h2>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="field-textarea w-full resize-y" placeholder={t("wdNotesPh")} />
        <button onClick={saveNotes} disabled={savingNotes} className="mt-3 inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
          {savingNotes ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("wdSaveNotes")}
        </button>
      </div>
    </div>
  );
}

function WorkerInfo({ w, onSaved, t, dateLocale }: {
  w: Worker; onSaved: () => void; t: (k: TranslationKey) => string; dateLocale: string;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    nationality: w.nationality || "", phone: w.phone || "", jobTitle: w.jobTitle || "",
    birthDate: toDateInput(w.birthDate), startDate: toDateInput(w.startDate),
    salary: w.salary != null ? String(w.salary) : "",
  });
  const start = () => {
    setF({
      nationality: w.nationality || "", phone: w.phone || "", jobTitle: w.jobTitle || "",
      birthDate: toDateInput(w.birthDate), startDate: toDateInput(w.startDate),
      salary: w.salary != null ? String(w.salary) : "",
    });
    setEditing(true);
  };
  const save = async () => {
    setBusy(true);
    const body: Record<string, unknown> = {
      nationality: f.nationality, phone: f.phone, jobTitle: f.jobTitle,
      birthDate: f.birthDate || null, startDate: f.startDate || null,
    };
    if (w.canSeeSalary) body.salary = f.salary === "" ? null : f.salary;
    const res = await fetch(`/api/workers/${w.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { toast.success(t("wiSaved")); setEditing(false); onSaved(); } else toast.error(t("wkSaveFailed"));
  };

  const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(dateLocale, { year: "numeric", month: "long", day: "numeric" }) : null;
  const age = (iso: string | null) => {
    if (!iso) return null;
    const d = new Date(iso); const now = new Date();
    let a = now.getFullYear() - d.getFullYear();
    if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
    return a >= 0 && a < 120 ? a : null;
  };

  const Row = ({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) => (
    <div className="flex items-center gap-2 py-1.5">
      <span className="text-gray-400 shrink-0">{icon}</span>
      <span className="text-xs font-bold text-gray-500 w-28 shrink-0">{label}</span>
      <span className="text-sm font-semibold truncate">{value || <span className="text-gray-300 dark:text-gray-600 font-normal">{t("wiEmpty")}</span>}</span>
    </div>
  );

  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold flex items-center gap-2"><IdCard className="w-5 h-5" /> {t("wiTitle")}</h2>
        {!editing && <button onClick={start} className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white"><Pencil className="w-3.5 h-3.5" /> {t("edit")}</button>}
      </div>

      {!editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
          <Row icon={<Globe className="w-4 h-4" />} label={t("wiNationality")} value={w.nationality} />
          <Row icon={<Phone className="w-4 h-4" />} label={t("wiPhone")} value={w.phone ? <span className="font-mono-en" dir="ltr">{w.phone}</span> : null} />
          <Row icon={<Briefcase className="w-4 h-4" />} label={t("wiJobTitle")} value={w.jobTitle} />
          <Row icon={<Cake className="w-4 h-4" />} label={t("wiBirthDate")} value={w.birthDate ? <>{fmtDate(w.birthDate)}{age(w.birthDate) != null ? <span className="text-gray-400 font-normal"> · {age(w.birthDate)} {t("wiYears")}</span> : null}</> : null} />
          <Row icon={<CalendarDays className="w-4 h-4" />} label={t("wiStartDate")} value={fmtDate(w.startDate)} />
          {w.canSeeSalary && <Row icon={<Wallet className="w-4 h-4" />} label={t("wiSalary")} value={w.salary != null ? <span className="font-mono-en">{w.salary} {t("omr")}</span> : null} />}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t("wiNationality")}><input value={f.nationality} onChange={(e) => setF({ ...f, nationality: e.target.value })} className="field w-full" /></Field>
            <Field label={t("wiPhone")}><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className="field w-full font-mono-en" dir="ltr" /></Field>
            <Field label={t("wiJobTitle")}><input value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} className="field w-full" /></Field>
            <Field label={t("wiBirthDate")}><input type="date" value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value })} className="field w-full font-mono-en" /></Field>
            <Field label={t("wiStartDate")}><input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} className="field w-full font-mono-en" /></Field>
            {w.canSeeSalary && <Field label={`${t("wiSalary")} (${t("omr")})`}><input type="number" min="0" step="0.001" value={f.salary} onChange={(e) => setF({ ...f, salary: e.target.value })} className="field w-full font-mono-en" /></Field>}
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={busy} className="inline-flex items-center gap-1 px-4 h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("save")}
            </button>
            <button onClick={() => setEditing(false)} className="px-4 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300">{t("cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="text-xs font-bold text-gray-500 block mb-1">{label}</label>
      {children}
    </div>
  );
}

function RenewalHistory({ history, t, dateLocale }: { history: WDocHistory[]; t: (k: TranslationKey) => string; dateLocale: string }) {
  const [open, setOpen] = useState(false);
  const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(dateLocale, { year: "numeric", month: "short", day: "numeric" }) : "—";
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
        <History className="w-3.5 h-3.5" /> {t("wdHistory")} ({history.length})
      </button>
      {open && (
        <ul className="mt-1.5 ps-4 space-y-1 border-s-2 border-gray-100 dark:border-gray-700">
          {history.map((h) => (
            <li key={h.id} className="text-[11px] text-gray-500">
              <span className="text-gray-400">{fmt(h.changedAt)}:</span>{" "}
              {h.oldNumber ? <>{t("wdWasNumber")} <span className="font-mono-en">{h.oldNumber}</span></> : null}
              {h.oldNumber && h.oldExpiry ? " · " : null}
              {h.oldExpiry ? <>{t("wdWasExpiry")} <span className="font-mono-en">{fmt(h.oldExpiry)}</span></> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// In-app document viewer. Opening the raw file URL in a new tab traps users when
// the site runs as an installed PWA (no browser chrome / back button), so we show
// the scan inside the app with a close button instead.
function DocViewer({ url, downloadUrl, mime, title, onClose, t }: {
  url: string; downloadUrl: string; mime: string | null; title: string; onClose: () => void; t: (k: TranslationKey) => string;
}) {
  const isPdf = mime === "application/pdf";
  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex flex-col" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 p-3 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="font-bold text-sm truncate">{title}</span>
        <div className="flex items-center gap-2 shrink-0">
          <a href={downloadUrl} download className="inline-flex items-center gap-1 text-xs font-bold px-3 h-9 rounded-lg bg-white/15 hover:bg-white/25"><Download className="w-4 h-4" /> {t("wdDownload")}</a>
          <button onClick={onClose} className="inline-flex items-center gap-1 text-xs font-bold px-3 h-9 rounded-lg bg-white/15 hover:bg-white/25"><X className="w-4 h-4" /> {t("cancel")}</button>
        </div>
      </div>
      <div className="flex-1 min-h-0 grid place-items-center p-3" onClick={(e) => e.stopPropagation()}>
        {isPdf
          ? <iframe src={url} title={title} className="w-full h-full bg-white rounded-lg" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={url} alt={title} className="max-w-full max-h-full object-contain rounded-lg" />}
      </div>
    </div>
  );
}

function DocumentsEditor({ workerId, docs, photoPublicId, onChanged, t, dateLocale }: {
  workerId: string; docs: WDoc[]; photoPublicId: string | null; onChanged: () => void; t: (k: TranslationKey) => string; dateLocale: string;
}) {
  const toast = useToast();
  const [viewing, setViewing] = useState<{ url: string; downloadUrl: string; mime: string | null; title: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ type: "passport", number: "", expiryDate: "", note: "" });
  // Pending files for this form (front + optional back): a new data URL to
  // upload, or a flag to remove the existing one.
  const [file, setFile] = useState<{ dataUrl: string; name: string } | null>(null);
  const [back, setBack] = useState<{ dataUrl: string; name: string } | null>(null);
  const [hadFile, setHadFile] = useState(false);
  const [hadBack, setHadBack] = useState(false);
  const [removeFile, setRemoveFile] = useState(false);
  const [removeBack, setRemoveBack] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  // Image pending review in the crop/rotate editor before it becomes the file.
  const [editing, setEditing] = useState<{ dataUrl: string; name: string; side: "front" | "back" } | null>(null);
  const [scanning, setScanning] = useState(false);

  // Crop a bottom slice of the image and scale it up — the MRZ lives at the very
  // bottom of a passport, so focusing + enlarging it greatly improves OCR.
  const cropRegion = (src: string, topFrac: number, targetW = 1600): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const sy = Math.round(img.naturalHeight * topFrac);
        const sh = img.naturalHeight - sy;
        const scale = targetW / img.naturalWidth;
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(sh * scale);
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(src);
        ctx.filter = "grayscale(1) contrast(1.4)";
        ctx.drawImage(img, 0, sy, img.naturalWidth, sh, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.92));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });

  // On-device OCR: read the passport MRZ from the front image and prefill the
  // number + expiry. The image never leaves the browser (only the OCR model is
  // fetched from a CDN). Results are always user-confirmed before saving.
  const runOcr = async () => {
    if (!file?.dataUrl?.startsWith("data:image/")) return;
    setScanning(true);
    try {
      const { createWorker, PSM } = await import("tesseract.js");
      const { parseMrz } = await import("@/lib/mrz");
      const worker = await createWorker("eng");
      await worker.setParameters({
        tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<",
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      });
      // Try focused bottom slices first (where the MRZ is), then the whole image.
      let found: { number?: string; expiry?: string } | null = null;
      for (const top of [0.72, 0.6, 0]) {
        const region = top > 0 ? await cropRegion(file.dataUrl, top) : file.dataUrl;
        const { data } = await worker.recognize(region);
        const r = parseMrz(data.text || "");
        if (r && (r.number || r.expiry)) { found = r; break; }
      }
      await worker.terminate();
      if (found) {
        setForm((prev) => ({ ...prev, number: found.number || prev.number, expiryDate: found.expiry || prev.expiryDate }));
        toast.success(t("wdScanOk"));
      } else {
        toast.error(t("wdScanNone"));
      }
    } catch { toast.error(t("wdScanNone")); }
    finally { setScanning(false); }
  };

  const resetFile = () => { setFile(null); setBack(null); setHadFile(false); setHadBack(false); setRemoveFile(false); setRemoveBack(false); };
  const startAdd = () => { setEditId(null); setForm({ type: "passport", number: "", expiryDate: "", note: "" }); resetFile(); setAdding(true); };
  const startEdit = (d: WDoc) => {
    setEditId(d.id); setForm({ type: d.type, number: d.number || "", expiryDate: toDateInput(d.expiryDate), note: d.note || "" });
    setFile(null); setBack(null); setHadFile(!!d.filePublicId); setHadBack(!!d.fileBackPublicId); setRemoveFile(false); setRemoveBack(false); setAdding(true);
  };
  const cancel = () => { setAdding(false); setEditId(null); resetFile(); };

  // Read a picked file: compress images, pass PDFs through. Enforce the 3 MB cap.
  const onPickFile = async (f: File | undefined, side: "front" | "back" = "front") => {
    if (!f) return;
    const isImage = f.type.startsWith("image/");
    const isPdf = f.type === "application/pdf";
    if (!isImage && !isPdf) { toast.error(t("wdFileBadType")); return; }
    setReading(true);
    try {
      let dataUrl: string;
      if (isImage) {
        dataUrl = await compressImage(f, 2200, 0.85);
      } else {
        if (f.size > 3 * 1024 * 1024) { toast.error(t("wdFileTooLarge")); return; }
        dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = reject;
          r.readAsDataURL(f);
        });
      }
      if (dataUrl.length > 4.3 * 1024 * 1024) { toast.error(t("wdFileTooLarge")); return; }
      // Images go through the crop/rotate editor first; PDFs are set directly.
      if (isImage) { setEditing({ dataUrl, name: f.name, side }); }
      else if (side === "back") { setBack({ dataUrl, name: f.name }); setRemoveBack(false); }
      else { setFile({ dataUrl, name: f.name }); setRemoveFile(false); }
    } catch { toast.error(t("wkSaveFailed")); }
    finally { setReading(false); }
  };

  const commitEdited = (dataUrl: string) => {
    if (!editing) return;
    if (editing.side === "back") { setBack({ dataUrl, name: editing.name }); setRemoveBack(false); }
    else { setFile({ dataUrl, name: editing.name }); setRemoveFile(false); }
    setEditing(null);
  };

  const save = async () => {
    setBusy(true);
    const payload: Record<string, unknown> = { ...form };
    if (file) { payload.fileDataUrl = file.dataUrl; payload.fileName = file.name; }
    else if (editId && removeFile) payload.removeFile = true;
    if (back) { payload.fileBackDataUrl = back.dataUrl; payload.fileBackName = back.name; }
    else if (editId && removeBack) payload.removeBackFile = true;
    const res = editId
      ? await fetch(`/api/workers/${workerId}/documents`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docId: editId, ...payload }) }).catch(() => null)
      : await fetch(`/api/workers/${workerId}/documents`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { toast.success(t("wdDocSaved")); cancel(); onChanged(); return; }
    const code = await res?.json().then((d) => d?.code).catch(() => null);
    const map: Record<string, TranslationKey> = { no_storage: "wdNoStorage", too_large: "wdFileTooLarge", bad_type: "wdFileBadType" };
    toast.error(code && map[code] ? t(map[code]) : t("wkSaveFailed"));
  };
  const remove = async (d: WDoc) => {
    if (!confirm(t("wdDeleteDocConfirm"))) return;
    const res = await fetch(`/api/workers/${workerId}/documents?docId=${d.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) { toast.success(t("wdDocDeleted")); onChanged(); }
  };
  const useAsPhoto = async (d: WDoc) => {
    const res = await fetch(`/api/workers/${workerId}/documents`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docId: d.id, setAsPhoto: true }) }).catch(() => null);
    if (res?.ok) { toast.success(t("wdPhotoSet")); onChanged(); }
  };
  const fileUrl = (d: WDoc, download = false, side: "front" | "back" = "front") => {
    const qs = new URLSearchParams();
    if (download) qs.set("download", "1");
    if (side === "back") qs.set("side", "back");
    const s = qs.toString();
    return `/api/workers/${workerId}/documents/${d.id}/file${s ? `?${s}` : ""}`;
  };
  // Open a scan inside the app (not a new tab) so PWA users aren't trapped.
  const openView = (d: WDoc, side: "front" | "back" = "front") => setViewing({
    url: fileUrl(d, false, side),
    downloadUrl: fileUrl(d, true, side),
    mime: side === "back" ? d.fileBackMime : d.fileMime,
    title: t(DOC_TYPE_KEY[d.type] || "wdTypeOther"),
  });

  // One attachment slot (front or back): shows the current file with
  // replace/remove, or capture/attach buttons when empty.
  const renderPicker = (side: "front" | "back") => {
    const cur = side === "back" ? back : file;
    const had = side === "back" ? hadBack : hadFile;
    const rem = side === "back" ? removeBack : removeFile;
    const setRem = side === "back" ? setRemoveBack : setRemoveFile;
    const clear = () => (side === "back" ? setBack(null) : setFile(null));
    const editingDoc = docs.find((x) => x.id === editId);
    if (cur) {
      return (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400"><Check className="w-3.5 h-3.5" /> {cur.name}</span>
          <button type="button" onClick={clear} className="text-xs font-bold text-gray-500 hover:text-red-600 inline-flex items-center gap-1"><X className="w-3.5 h-3.5" /> {t("cancel")}</button>
        </div>
      );
    }
    if (had && !rem) {
      return (
        <div className="flex items-center gap-3 flex-wrap">
          <button type="button" onClick={() => editingDoc && openView(editingDoc, side)} className="inline-flex items-center gap-1 text-xs font-bold text-gray-700 dark:text-gray-200 hover:underline"><Eye className="w-3.5 h-3.5" /> {t("wdView")}</button>
          <label className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white cursor-pointer">
            <Camera className="w-3.5 h-3.5" /> {t("wdCapture")}
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0], side)} />
          </label>
          <label className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white cursor-pointer">
            <Pencil className="w-3.5 h-3.5" /> {t("wdReplaceFile")}
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0], side)} />
          </label>
          <button type="button" onClick={() => setRem(true)} className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /> {t("wdRemoveFile")}</button>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <label className={cn("inline-flex items-center gap-1.5 px-3 h-9 rounded-lg cursor-pointer text-xs font-bold text-white bg-gray-900 dark:bg-white dark:text-gray-900", reading ? "opacity-60 pointer-events-none" : "")}>
          {reading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
          {t("wdCapture")}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0], side)} />
        </label>
        <label className={cn("inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-dashed cursor-pointer text-xs font-bold", reading ? "opacity-60 pointer-events-none" : "", "border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800")}>
          <Paperclip className="w-3.5 h-3.5" />
          {t("wdAttach")}
          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0], side)} />
        </label>
        {rem && <span className="text-[11px] font-bold text-red-500">({t("wdRemoveFile")})</span>}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {docs.length === 0 && !adding && <p className="text-sm text-gray-400">{t("wdNoDocs")}</p>}

      {docs.map((d) => {
        const left = daysUntil(d.expiryDate);
        const tone = expiryTone(left);
        const isImg = d.filePublicId && d.fileMime?.startsWith("image/");
        const isPdf = d.filePublicId && d.fileMime === "application/pdf";
        return (
          <div key={d.id} className="flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            {/* Thumbnails (front + optional back) / file icon */}
            <div className="flex gap-1.5 shrink-0">
              {d.filePublicId ? (
                <button type="button" onClick={() => openView(d)} title={t("wdOpenFull")}
                  className="w-14 h-14 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 grid place-items-center bg-gray-50 dark:bg-gray-900/40">
                  {isImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fileUrl(d)} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <FileText className="w-6 h-6 text-gray-400" />
                  )}
                </button>
              ) : (
                <div className="w-14 h-14 rounded-lg border border-dashed border-gray-200 dark:border-gray-700 grid place-items-center text-gray-300 dark:text-gray-600">
                  <Paperclip className="w-5 h-5" />
                </div>
              )}
              {d.fileBackPublicId && (
                <button type="button" onClick={() => openView(d, "back")} title={t("wdBack2")}
                  className="w-14 h-14 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 grid place-items-center bg-gray-50 dark:bg-gray-900/40">
                  {d.fileBackMime?.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fileUrl(d, false, "back")} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <FileText className="w-6 h-6 text-gray-400" />
                  )}
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm">{t(DOC_TYPE_KEY[d.type] || "wdTypeOther")}</span>
                {d.number && <span className="text-xs text-gray-400 font-mono-en">#{d.number}</span>}
                <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full", tone.cls)}>
                  {t(tone.key)}{left !== null && left >= 0 && left <= 60 ? ` · ${left} ${t("wdDaysLeft")}` : ""}
                </span>
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {d.expiryDate ? new Date(d.expiryDate).toLocaleDateString(dateLocale, { year: "numeric", month: "long", day: "numeric" }) : "—"}
                {d.note ? ` · ${d.note}` : ""}
              </div>
              {d.filePublicId && (
                <div className="flex items-center gap-2 mt-2">
                  <button type="button" onClick={() => openView(d)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600">
                    <Eye className="w-3.5 h-3.5" /> {t("wdView")}
                  </button>
                  {d.fileBackPublicId && (
                    <button type="button" onClick={() => openView(d, "back")}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600">
                      <Eye className="w-3.5 h-3.5" /> {t("wdBack2")}
                    </button>
                  )}
                  <a href={fileUrl(d, true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600">
                    <Download className="w-3.5 h-3.5" /> {t("wdDownload")}
                  </a>
                  {isImg && (
                    d.filePublicId === photoPublicId ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                        <UserRound className="w-3.5 h-3.5" /> {t("wdIsPhoto")}
                      </span>
                    ) : (
                      <button type="button" onClick={() => useAsPhoto(d)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600">
                        <UserRound className="w-3.5 h-3.5" /> {t("wdUsePhoto")}
                      </button>
                    )
                  )}
                  {isPdf && <span className="text-[11px] font-bold text-gray-400">{t("wdFilePdf")}</span>}
                </div>
              )}
              {d.history && d.history.length > 0 && <RenewalHistory history={d.history} t={t} dateLocale={dateLocale} />}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={() => startEdit(d)} className="w-8 h-8 grid place-items-center rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700"><Pencil className="w-4 h-4" /></button>
              <button onClick={() => remove(d)} className="w-8 h-8 grid place-items-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        );
      })}

      {adding ? (
        <div className="rounded-lg border border-dashed border-gray-300 dark:border-gray-600 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-gray-500 block mb-1">{t("wdType")}</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="field w-full">
                {DOC_TYPES.map((ty) => <option key={ty} value={ty}>{t(DOC_TYPE_KEY[ty])}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 block mb-1">{t("wdNumber")}</label>
              <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} className="field w-full font-mono-en" />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 block mb-1">{t("wdExpiry")}</label>
              <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="field w-full font-mono-en" />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 block mb-1">{t("wdDocNote")}</label>
              <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="field w-full" />
            </div>
          </div>
          {/* Attachment pickers: front + optional back */}
          <div className="rounded-lg bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700 p-3 space-y-3">
            <div>
              <label className="text-xs font-bold text-gray-500 flex items-center gap-1 mb-2"><Paperclip className="w-3.5 h-3.5" /> {t("wdFront")}</label>
              {renderPicker("front")}
              {file?.dataUrl?.startsWith("data:image/") && form.type === "passport" && (
                <div className="mt-2">
                  <button type="button" onClick={runOcr} disabled={scanning}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-dashed border-teal-400 dark:border-teal-600 text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-900/20 disabled:opacity-60">
                    {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanLine className="w-3.5 h-3.5" />}
                    {scanning ? t("wdScanning") : t("wdScan")}
                  </button>
                  <p className="text-[11px] text-gray-400 flex items-center gap-1 mt-1"><Lock className="w-3 h-3" /> {t("wdScanHint")}</p>
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
              <label className="text-xs font-bold text-gray-500 flex items-center gap-1 mb-2"><Paperclip className="w-3.5 h-3.5" /> {t("wdBack2")}</label>
              {renderPicker("back")}
            </div>
            <p className="text-[11px] text-gray-400 flex items-center gap-1"><Lock className="w-3 h-3" /> {t("wdFilePrivate")}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={busy} className="inline-flex items-center gap-1 px-4 h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("wdSaveDoc")}
            </button>
            <button onClick={cancel} className="inline-flex items-center gap-1 px-3 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300"><X className="w-4 h-4" /> {t("cancel")}</button>
          </div>
        </div>
      ) : (
        <button onClick={startAdd} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50">
          <Plus className="w-4 h-4" /> {t("wdAddDoc")}
        </button>
      )}

      {editing && (
        <ImageEditor
          src={editing.dataUrl}
          onApply={commitEdited}
          onUseOriginal={() => commitEdited(editing.dataUrl)}
        />
      )}

      {viewing && <DocViewer {...viewing} onClose={() => setViewing(null)} t={t} />}
    </div>
  );
}
