"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Pencil, Trash2, Check, X, Package, Tag, MapPin, ArrowUp, ArrowDown, ClipboardCheck, Printer, Camera } from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { compressImage } from "@/components/production-spec";
import { code128SVG } from "@/lib/barcode";
import { cn } from "@/lib/utils";

interface Movement { id: string; type: string; delta: number; balance: number; workerId: string | null; workerName: string | null; supplier: string | null; reason: string | null; byName: string | null; createdAt: string; }
interface Photo { id: string; url: string; }
interface Product {
  id: string; name: string; code: string | null; barcode: string; category: string; unit: string;
  location: string | null; stock: number; minStock: number; cost: number; note: string | null;
  photos: Photo[]; movements: Movement[];
}
interface Worker { id: string; name: string; }

const CATS = ["fabric", "wood", "foam", "accessory", "other"];
const UNITS = ["piece", "meter", "sheet", "kg", "carton", "box", "roll"];
const CAT_KEY: Record<string, TranslationKey> = { fabric: "stcFabric", wood: "stcWood", foam: "stcFoam", accessory: "stcAccessory", other: "stcOther" };
const UNIT_KEY: Record<string, TranslationKey> = { piece: "stuPiece", meter: "stuMeter", sheet: "stuSheet", kg: "stuKg", carton: "stuCarton", box: "stuBox", roll: "stuRoll" };
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));
const fmtMoney = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function ProductDetailClient({ id }: { id: string }) {
  const { t, dateLocale } = useI18n();
  const router = useRouter();
  const [p, setP] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [editing, setEditing] = useState(false);
  const [action, setAction] = useState<null | "out" | "in" | "count">(null);

  const load = useCallback(() => {
    fetch(`/api/store/products/${id}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setP(d); }).finally(() => setLoading(false));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { fetch("/api/workers").then((r) => (r.ok ? r.json() : [])).then((w) => setWorkers(Array.isArray(w) ? w : [])).catch(() => {}); }, []);

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  if (!p) return <div className="p-10 text-center text-gray-400">404</div>;

  const unit = t(UNIT_KEY[p.unit] || "stuPiece");
  const low = p.stock <= 0 ? "out" : p.stock <= p.minStock ? "low" : "ok";
  const barcodeSvg = code128SVG(p.barcode, { height: 54, module: 2 }) || "";

  return (
    <div className="max-w-2xl mx-auto">
      <Link href="/store" className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white mb-4">
        <ArrowRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" /> {t("stTitle")}
      </Link>

      {editing ? (
        <EditForm p={p} onDone={() => { setEditing(false); load(); }} onDeleted={() => router.push("/store")} t={t} />
      ) : (
        <>
          {/* Header */}
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5 mb-4">
            <div className="flex gap-4 flex-wrap">
              <PhotoStrip photos={p.photos} />
              <div className="flex-1 min-w-[180px]">
                <div className="flex items-start justify-between gap-2">
                  <h1 className="text-xl font-bold">{p.name}</h1>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => setEditing(true)} title={t("edit")} className="w-9 h-9 grid place-items-center rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700"><Pencil className="w-4 h-4" /></button>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap mt-2 text-xs font-bold text-gray-500">
                  <span className="inline-flex items-center gap-1 bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded"><Tag className="w-3.5 h-3.5" /> {t(CAT_KEY[p.category] || "stcOther")}</span>
                  {p.code && <span className="font-mono-en">{p.code}</span>}
                  {p.location && <span className="inline-flex items-center gap-1 bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded"><MapPin className="w-3.5 h-3.5" /> {p.location}</span>}
                </div>
                <div className="flex items-end gap-5 mt-3 flex-wrap">
                  <div>
                    <div className="font-mono-en font-black text-4xl leading-none">{fmtNum(p.stock)}</div>
                    <div className="text-xs text-gray-400 font-bold mt-1">{unit} {t("stAvailable")}</div>
                  </div>
                  {p.cost > 0 && (
                    <div>
                      <div className="font-mono-en font-bold text-xl leading-none text-[#4a5740] dark:text-emerald-400">{fmtMoney(p.stock * p.cost)} <span className="text-xs text-gray-400">{t("stCurrency")}</span></div>
                      <div className="text-xs text-gray-400 font-bold mt-1">{t("stValueLabel")}</div>
                    </div>
                  )}
                  <span className={cn("text-[11px] font-bold px-2.5 py-1 rounded-full mb-1",
                    low === "out" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                    : low === "low" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300")}>
                    {low === "out" ? t("stOut") : low === "low" ? t("stLow") : t("stValid")}
                  </span>
                </div>
              </div>
            </div>

            {/* Barcode */}
            <div className="mt-4 flex items-center gap-3 flex-wrap">
              <div className="bg-white rounded-lg p-2 border border-gray-200" dangerouslySetInnerHTML={{ __html: barcodeSvg }} />
              <div>
                <div className="font-mono-en text-sm tracking-widest">{p.barcode}</div>
                <a href={`/api/store/products/${p.id}/label?copies=12`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white mt-1">
                  <Printer className="w-3.5 h-3.5" /> {t("stPrintLabel")}
                </a>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-3 gap-2.5 mb-4">
            <button onClick={() => setAction("out")} className="flex flex-col items-center gap-1 py-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm"><ArrowUp className="w-5 h-5" /> {t("stIssue")}</button>
            <button onClick={() => setAction("in")} className="flex flex-col items-center gap-1 py-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"><ArrowDown className="w-5 h-5" /> {t("stReceive")}</button>
            <button onClick={() => setAction("count")} className="flex flex-col items-center gap-1 py-4 rounded-xl bg-[#4a5740] hover:bg-[#3b4533] text-white font-bold text-sm"><ClipboardCheck className="w-5 h-5" /> {t("stCountAction")}</button>
          </div>

          {/* Movement history */}
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
            <h2 className="font-bold mb-3">{t("stMovements")}</h2>
            {p.movements.length === 0 ? <p className="text-sm text-gray-400">{t("stNoMovements")}</p> : (
              <div className="relative ps-5">
                <div className="absolute inset-y-1 start-1.5 w-0.5 bg-gray-100 dark:bg-gray-700" />
                {p.movements.map((m) => <MovementRow key={m.id} m={m} unit={unit} dateLocale={dateLocale} t={t} />)}
              </div>
            )}
          </div>
        </>
      )}

      {action && (
        <ActionSheet mode={action} product={p} workers={workers} unit={unit} onClose={() => setAction(null)} onDone={() => { setAction(null); load(); }} t={t} />
      )}
    </div>
  );
}

function PhotoStrip({ photos }: { photos: Photo[] }) {
  if (!photos.length) return (
    <div className="w-28 h-28 rounded-xl border border-gray-200 dark:border-gray-700 grid place-items-center bg-gray-50 dark:bg-gray-900/40 shrink-0"><Package className="w-9 h-9 text-gray-300 dark:text-gray-600" /></div>
  );
  return (
    <div className="flex gap-2 shrink-0">
      {photos.slice(0, 3).map((ph) => (
        <a key={ph.id} href={ph.url} target="_blank" rel="noopener noreferrer" className="w-28 h-28 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ph.url} alt="" className="w-full h-full object-cover" />
        </a>
      ))}
    </div>
  );
}

function MovementRow({ m, unit, dateLocale, t }: { m: Movement; unit: string; dateLocale: string; t: (k: TranslationKey) => string }) {
  const tone = m.type === "out" ? "bad" : m.type === "in" ? "ok" : "warn";
  const label = m.type === "out" ? t("stMvOut") : m.type === "in" ? t("stMvIn") : t("stMvCount");
  const sign = m.delta > 0 ? "+" : "";
  const when = new Date(m.createdAt).toLocaleString(dateLocale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="relative py-2.5">
      <span className={cn("absolute -start-[14px] top-3.5 w-3 h-3 rounded-full border-2 bg-white dark:bg-gray-800",
        tone === "bad" ? "border-red-500" : tone === "ok" ? "border-emerald-500" : "border-amber-500")} />
      <div className="flex items-center gap-2 flex-wrap">
        <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full",
          tone === "bad" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
          : tone === "ok" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
          : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300")}>
          {label} <span className="font-mono-en">{sign}{fmtNum(m.delta)}</span> {unit}
        </span>
        <span className="text-[11px] text-gray-400 font-mono-en ms-auto">{when}</span>
      </div>
      <div className="text-xs text-gray-500 mt-1">
        {m.byName || "—"}
        {m.workerName ? ` · ${t("stForWorker")} ${m.workerName}` : ""}
        {m.supplier ? ` · ${m.supplier}` : ""}
        {m.reason ? ` · ${m.reason}` : ""}
        <span className="text-gray-400"> · {t("stStock")} <span className="font-mono-en">{fmtNum(m.balance)}</span></span>
      </div>
    </div>
  );
}

function ActionSheet({ mode, product, workers, unit, onClose, onDone, t }: {
  mode: "out" | "in" | "count"; product: Product; workers: Worker[]; unit: string; onClose: () => void; onDone: () => void; t: (k: TranslationKey) => string;
}) {
  const toast = useToast();
  const [qty, setQty] = useState(mode === "count" ? String(product.stock) : "1");
  const [workerId, setWorkerId] = useState("");
  const [supplier, setSupplier] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const title = mode === "out" ? t("stIssue") : mode === "in" ? t("stReceive") : t("stCountAction");
  const qtyLabel = mode === "out" ? t("stQtyIssued") : mode === "in" ? t("stQtyReceived") : t("stActual");
  const step = (d: number) => { const v = Math.max(0, (parseFloat(qty) || 0) + d); setQty(String(v)); };

  const submit = async () => {
    const n = parseFloat(qty);
    if (!isFinite(n) || (mode !== "count" && n <= 0) || n < 0) { toast.error(t("stQty")); return; }
    setBusy(true);
    const body: Record<string, unknown> = { type: mode, reason };
    if (mode === "count") body.actual = n; else body.qty = n;
    if (mode === "out" && workerId) body.workerId = workerId;
    if (mode === "in" && supplier.trim()) body.supplier = supplier.trim();
    const res = await fetch(`/api/store/products/${product.id}/movement`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { toast.success(mode === "out" ? t("stDoneIssue") : mode === "in" ? t("stDoneReceive") : t("stDoneCount")); onDone(); return; }
    const code = await res?.json().then((d) => d?.code).catch(() => null);
    toast.error(code === "over" ? t("stOver") : t("stSaveFailed"));
  };

  const accent = mode === "out" ? "bg-red-600" : mode === "in" ? "bg-emerald-600" : "bg-[#4a5740]";

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl p-5" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "calc(20px + env(safe-area-inset-bottom,0px))" }}>
        <div className="flex items-center justify-between mb-1">
          <h2 className="font-bold text-lg">{title} — {product.name}</h2>
          <button onClick={onClose} className="w-8 h-8 grid place-items-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-gray-400 mb-4">{t("stStock")}: <span className="font-mono-en">{fmtNum(product.stock)}</span> {unit}</p>

        <label className="text-xs font-bold text-gray-500 block mb-1.5">{qtyLabel}</label>
        <div className="flex items-center border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden w-fit mb-4">
          <button onClick={() => step(-1)} className="w-12 h-12 bg-gray-50 dark:bg-gray-900/40 text-2xl font-bold">−</button>
          <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="w-24 h-12 text-center font-mono-en text-xl font-bold bg-transparent outline-none border-x border-gray-200 dark:border-gray-700" />
          <button onClick={() => step(1)} className="w-12 h-12 bg-gray-50 dark:bg-gray-900/40 text-2xl font-bold">+</button>
        </div>

        {mode === "out" && (
          <div className="mb-4">
            <label className="text-xs font-bold text-gray-500 block mb-1.5">{t("stWorker")}</label>
            <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="field w-full">
              <option value="">{t("stWorkerNone")}</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
        )}
        {mode === "in" && (
          <div className="mb-4">
            <label className="text-xs font-bold text-gray-500 block mb-1.5">{t("stSupplier")}</label>
            <input value={supplier} onChange={(e) => setSupplier(e.target.value)} className="field w-full" />
          </div>
        )}
        {mode !== "count" && (
          <div className="mb-4">
            <label className="text-xs font-bold text-gray-500 block mb-1.5">{mode === "in" ? t("stInvoiceRef") : t("stReason")}</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} className="field w-full" />
          </div>
        )}

        <button onClick={submit} disabled={busy} className={cn("w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl text-white font-bold disabled:opacity-50", accent)}>
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
          {mode === "out" ? t("stConfirmIssue") : mode === "in" ? t("stConfirmReceive") : t("stConfirmCount")}
        </button>
      </div>
    </div>
  );
}

function EditForm({ p, onDone, onDeleted, t }: { p: Product; onDone: () => void; onDeleted: () => void; t: (k: TranslationKey) => string }) {
  const toast = useToast();
  const [f, setF] = useState({ name: p.name, code: p.code || "", barcode: p.barcode, category: p.category, unit: p.unit, location: p.location || "", minStock: String(p.minStock), cost: String(p.cost || 0), note: p.note || "" });
  const [photos, setPhotos] = useState<Photo[]>(p.photos);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const save = async () => {
    if (!f.name.trim()) { toast.error(t("stName")); return; }
    setBusy(true);
    const res = await fetch(`/api/store/products/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { toast.success(t("stUpdated")); onDone(); return; }
    const code = await res?.json().then((d) => d?.code).catch(() => null);
    toast.error(code === "dup_barcode" ? t("stDupBarcode") : t("stSaveFailed"));
  };
  const remove = async () => {
    if (!confirm(t("stDeleteConfirm"))) return;
    const res = await fetch(`/api/store/products/${p.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) { toast.success(t("stDeleted")); onDeleted(); }
  };
  const addPhoto = async (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const dataUrl = await compressImage(file, 1600, 0.8);
      const res = await fetch(`/api/store/products/${p.id}/photo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl }) });
      if (res.ok) { const ph = await res.json(); setPhotos((x) => [...x, ph]); } else toast.error(t("stSaveFailed"));
    } catch { toast.error(t("stSaveFailed")); }
    finally { setUploading(false); }
  };
  const delPhoto = async (photoId: string) => {
    const res = await fetch(`/api/store/products/${p.id}/photo?photoId=${photoId}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setPhotos((x) => x.filter((ph) => ph.id !== photoId));
  };

  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <EL label={t("stName")} full><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="field w-full" /></EL>
        <EL label={t("stCode")}><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} className="field w-full font-mono-en" /></EL>
        <EL label={t("stBarcode")}><input value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} className="field w-full font-mono-en" dir="ltr" /></EL>
        <EL label={t("stCategory")}><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className="field w-full">{CATS.map((c) => <option key={c} value={c}>{t(CAT_KEY[c])}</option>)}</select></EL>
        <EL label={t("stUnit")}><select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} className="field w-full">{UNITS.map((u) => <option key={u} value={u}>{t(UNIT_KEY[u])}</option>)}</select></EL>
        <EL label={t("stLocation")}><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className="field w-full" /></EL>
        <EL label={t("stMinStock")}><input type="number" min="0" step="any" value={f.minStock} onChange={(e) => setF({ ...f, minStock: e.target.value })} className="field w-full font-mono-en" /></EL>
        <EL label={t("stCost")}><input type="number" min="0" step="any" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} className="field w-full font-mono-en" /></EL>
      </div>

      {/* Photos */}
      <label className="text-xs font-bold text-gray-500 block mt-4 mb-2">{t("stPhotos")}</label>
      <div className="flex gap-2 flex-wrap">
        {photos.map((ph) => (
          <div key={ph.id} className="relative w-20 h-20 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ph.url} alt="" className="w-full h-full object-cover" />
            <button onClick={() => delPhoto(ph.id)} className="absolute top-1 end-1 w-6 h-6 grid place-items-center rounded-full bg-black/60 text-white"><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
        <label className={cn("w-20 h-20 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 grid place-items-center cursor-pointer text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700/50", uploading && "opacity-60 pointer-events-none")}>
          {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => addPhoto(e.target.files?.[0])} />
        </label>
      </div>

      <div className="flex gap-2 mt-5">
        <button onClick={save} disabled={busy} className="inline-flex items-center gap-2 px-5 h-11 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("stSave")}
        </button>
        <button onClick={onDone} className="px-4 h-11 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300">{t("cancel")}</button>
        <button onClick={remove} className="ms-auto inline-flex items-center gap-1.5 px-4 h-11 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm font-bold"><Trash2 className="w-4 h-4" /> {t("stDelete")}</button>
      </div>
    </div>
  );
}

function EL({ label, full, children }: { label: string; full?: boolean; children: ReactNode }) {
  return <div className={full ? "sm:col-span-2" : ""}><label className="text-xs font-bold text-gray-500 block mb-1">{label}</label>{children}</div>;
}
