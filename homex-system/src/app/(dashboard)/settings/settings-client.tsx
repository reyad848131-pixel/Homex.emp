"use client";

import { useState, useEffect, useRef } from "react";
import { Settings, Save, Building2, Download, Database, FileSpreadsheet, ScrollText, Upload, Trash2, ImageIcon, ShieldCheck, Smartphone, MessageCircle, Menu, ChevronUp, ChevronDown } from "lucide-react";
import { NAV_ITEMS, MENU_PROTECTED } from "@/components/sidebar";
import { DEFAULT_WA_QUOTE, DEFAULT_WA_PDF, DEFAULT_WA_DELIVERY, DEFAULT_WA_COMPLETED, DEFAULT_WA_READY, DEFAULT_WA_DELIVERED } from "@/lib/wa";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AppIconEditor } from "@/components/app-icon-editor";

export default function SettingsClient() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [logo, setLogo] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // App icon (home-screen / browser-tab). iconVer busts the <img> cache after
  // an upload; the icon itself is served from /api/app-icon.
  const [iconVer, setIconVer] = useState(0);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const wmRef = useRef<HTMLInputElement>(null);
  const stampRef = useRef<HTMLInputElement>(null);
  const iconRef = useRef<HTMLInputElement>(null);
  const { t, dateLocale } = useI18n();

  type BackupRow = { id: string; size: number; source: string; createdAt: string };
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [employees, setEmployees] = useState<{ id: string; name: string; civilId?: string; role?: string }[]>([]);

  const loadBackups = () => {
    fetch("/api/backup?list=true")
      .then((r) => (r.ok ? r.json() : { backups: [] }))
      .then((d) => setBackups(d.backups || []))
      .catch(() => {});
  };

  useEffect(() => {
    fetch("/api/settings").then((r) => r.json()).then(setSettings);
    fetch("/api/logo").then((r) => r.json()).then((d) => setLogo(d.logo || ""));
    fetch("/api/employees").then((r) => (r.ok ? r.json() : [])).then((d) => setEmployees(Array.isArray(d) ? d : (d.employees || []))).catch(() => {});
    loadBackups();
  }, []);

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true);
    const form = new FormData();
    form.append("logo", file);
    try {
      const res = await fetch("/api/logo", { method: "POST", body: form });
      if (res.ok) {
        const data = await res.json();
        setLogo(data.logo);
      }
    } catch {} finally { setUploadingLogo(false); }
  };

  const handleLogoDelete = async () => {
    const res = await fetch("/api/logo", { method: "DELETE" });
    if (res.ok) setLogo("");
  };

  // Downscale an image client-side and store it as a data URI under `key`.
  const uploadImageSetting = (file: File, key: string, max = 600) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
        update(key, canvas.toDataURL("image/png"));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };
  const handleWmUpload = (file: File) => uploadImageSetting(file, "wm_image");
  const handleStampUpload = (file: File) => uploadImageSetting(file, "company_stamp", 500);

  const handleIconUpload = async (file: File) => {
    setUploadingIcon(true);
    const form = new FormData();
    form.append("icon", file);
    try {
      const res = await fetch("/api/app-icon", { method: "POST", body: form });
      if (res.ok) setIconVer((v) => v + 1);
    } catch {} finally { setUploadingIcon(false); }
  };

  const handleIconDelete = async () => {
    const res = await fetch("/api/app-icon", { method: "DELETE" });
    if (res.ok) setIconVer((v) => v + 1);
  };

  const update = (key: string, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
    setSaving(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Settings className="w-6 h-6" />
            {t("settingsTitle")}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{t("systemSettings")}</p>
        </div>
        <button onClick={handleSave} disabled={saving}
          className="flex items-center gap-2 bg-gray-900 text-white px-5 py-2.5 rounded text-sm font-bold hover:bg-gray-800 disabled:opacity-50 transition-colors">
          <Save className="w-4 h-4" />
          {saving ? t("savingText") : saved ? t("savedMsg") : t("saveChangesBtn")}
        </button>
      </div>

      <MenuCustomizer settings={settings} setSettings={setSettings} />

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6 mb-6">
        <h2 className="text-base font-bold mb-4 flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-gray-400" />
          {t("companyLogo")}
        </h2>
        <div className="flex items-center gap-6">
          <div className="w-24 h-24 border-2 border-dashed border-gray-200 rounded-lg flex items-center justify-center overflow-hidden bg-gray-50">
            {logo ? (
              <img src={logo} alt={t("companyLogo")} className="w-full h-full object-contain" />
            ) : (
              <ImageIcon className="w-8 h-8 text-gray-300" />
            )}
          </div>
          <div className="space-y-2">
            <input type="file" ref={fileRef} className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => { if (e.target.files?.[0]) handleLogoUpload(e.target.files[0]); }} />
            <button onClick={() => fileRef.current?.click()} disabled={uploadingLogo}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 disabled:opacity-50 transition-colors">
              <Upload className="w-4 h-4" />
              {uploadingLogo ? t("uploadingLogo") : t("uploadLogo")}
            </button>
            {logo && (
              <button onClick={handleLogoDelete}
                className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded text-sm font-bold hover:bg-red-50 transition-colors">
                <Trash2 className="w-4 h-4" />
                {t("deleteLogo")}
              </button>
            )}
            <p className="text-xs text-gray-400">{t("logoHint")}</p>
          </div>
        </div>
      </div>

      {/* App icon */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6 mb-6">
        <h2 className="text-base font-bold mb-4 flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-gray-400" />
          {t("appIcon")}
        </h2>
        <div className="flex items-center gap-6">
          <div className="w-24 h-24 border-2 border-dashed border-gray-200 rounded-2xl flex items-center justify-center overflow-hidden bg-gray-50">
            {/* iconVer busts the cache so a fresh upload shows immediately. */}
            <img src={`/api/app-icon?v=${iconVer}`} alt={t("appIcon")} className="w-full h-full object-cover" />
          </div>
          <div className="space-y-2">
            <input type="file" ref={iconRef} className="hidden" accept="image/png,image/jpeg,image/webp"
              onChange={(e) => { if (e.target.files?.[0]) { setIconFile(e.target.files[0]); e.target.value = ""; } }} />
            <button onClick={() => iconRef.current?.click()} disabled={uploadingIcon}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 disabled:opacity-50 transition-colors">
              <Upload className="w-4 h-4" />
              {uploadingIcon ? t("uploadingLogo") : t("uploadIcon")}
            </button>
            <button onClick={handleIconDelete}
              className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded text-sm font-bold hover:bg-red-50 transition-colors">
              <Trash2 className="w-4 h-4" />
              {t("resetIcon")}
            </button>
            <p className="text-xs text-gray-400">{t("appIconHint")}</p>
          </div>
        </div>
      </div>

      {iconFile && (
        <AppIconEditor
          file={iconFile}
          saving={uploadingIcon}
          onCancel={() => setIconFile(null)}
          onSave={async (f) => { await handleIconUpload(f); setIconFile(null); }}
        />
      )}

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6 mb-6">
        <h2 className="text-base font-bold mb-4 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-gray-400" />
          {t("workflowSettings")}
        </h2>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={settings.allow_self_approve !== "false"}
            onChange={(e) => update("allow_self_approve", e.target.checked ? "true" : "false")}
            className="mt-1 w-4 h-4 rounded" />
          <span>
            <span className="block text-sm font-bold text-gray-800 dark:text-gray-100">{t("allowSelfApprove")}</span>
            <span className="block text-xs text-gray-500 mt-0.5">{t("allowSelfApproveHint")}</span>
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-4 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-gray-400" />
            {t("companyInfo")}
          </h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyName")}</label>
              <input type="text" value={settings.company_name || ""} onChange={(e) => update("company_name", e.target.value)}
                className="field" placeholder="Homex" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companySubtitle")}</label>
              <input type="text" value={settings.company_subtitle || ""} onChange={(e) => update("company_subtitle", e.target.value)}
                className="field" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyFactory")}</label>
              <input type="text" value={settings.company_factory || ""} onChange={(e) => update("company_factory", e.target.value)}
                className="field" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyPhone")}</label>
              <input type="tel" value={settings.company_phone || ""} onChange={(e) => update("company_phone", e.target.value)}
                className="field font-mono-en" placeholder="+968 XXXXXXXX" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyAddress")}</label>
              <input type="text" value={settings.company_address || ""} onChange={(e) => update("company_address", e.target.value)}
                className="field" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("commercialReg")}</label>
              <input type="text" value={settings.company_cr || ""} onChange={(e) => update("company_cr", e.target.value)}
                className="field font-mono-en" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("vatNumber")}</label>
              <input type="text" value={settings.company_vat || ""} onChange={(e) => update("company_vat", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="OM..." />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyWebsite")}</label>
              <input type="url" value={settings.company_website || ""} onChange={(e) => update("company_website", e.target.value)}
                className="field font-mono-en" dir="ltr" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyInstagram")}</label>
              <input type="text" value={settings.company_instagram || ""} onChange={(e) => update("company_instagram", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="https://instagram.com/username" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("companyMaps")}</label>
              <input type="url" value={settings.company_maps || ""} onChange={(e) => update("company_maps", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="https://maps.app.goo.gl/..." />
            </div>
          </div>
        </div>

        {/* Watermark customisation (new quotation document) */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("wmTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("wmHint")}</p>
          <label className="flex items-center gap-2 mb-4 cursor-pointer">
            <input type="checkbox" checked={(settings.wm_enabled ?? "1") !== "0"}
              onChange={(e) => update("wm_enabled", e.target.checked ? "1" : "0")}
              className="w-4 h-4 accent-gray-900 dark:accent-gray-100" />
            <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">{t("wmEnable")}</span>
          </label>

          {/* Custom watermark image (falls back to the logo when empty) */}
          <div className="flex items-center gap-3 mb-4 flex-wrap">
            {settings.wm_image
              ? <img src={settings.wm_image} alt="watermark" className="w-14 h-14 object-contain border border-gray-200 dark:border-gray-700 rounded bg-gray-50" />
              : <div className="w-14 h-14 grid place-items-center border border-dashed border-gray-300 dark:border-gray-600 rounded text-[10px] text-gray-400 text-center">{t("seLogoPlaceholder")}</div>}
            <input type="file" ref={wmRef} className="hidden" accept="image/png,image/webp,image/svg+xml,image/jpeg"
              onChange={(e) => { if (e.target.files?.[0]) handleWmUpload(e.target.files[0]); }} />
            <button onClick={() => wmRef.current?.click()}
              className="px-4 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold hover:bg-gray-50 dark:hover:bg-gray-700">{t("wmUpload")}</button>
            {settings.wm_image && (
              <button onClick={() => update("wm_image", "")}
                className="px-3 h-10 rounded-lg border border-red-200 text-red-500 text-sm font-bold hover:bg-red-50">{t("wmRemove")}</button>
            )}
            <span className="text-xs text-gray-400">{t("wmImageHint")}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("wmColor")}</label>
              <input type="color" value={settings.wm_color || "#3d3d3d"} onChange={(e) => update("wm_color", e.target.value)}
                className="w-full h-11 rounded border border-gray-200 dark:border-gray-700 bg-white cursor-pointer" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("wmOpacity")}</label>
              <input type="number" min={0} max={30} step={1} value={settings.wm_opacity ?? "5"} onChange={(e) => update("wm_opacity", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("wmSize")}</label>
              <input type="number" min={200} max={800} step={20} value={settings.wm_size ?? "560"} onChange={(e) => update("wm_size", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="560" />
            </div>
          </div>
        </div>

        {/* Company stamp + signature (shown on the new quotation document) */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("stampTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("stampHint")}</p>
          <div className="flex items-center gap-3 flex-wrap">
            {settings.company_stamp
              ? <img src={settings.company_stamp} alt="stamp" className="h-16 object-contain border border-gray-200 dark:border-gray-700 rounded bg-white px-2" style={{ filter: "grayscale(1) brightness(0.35) contrast(1.4)" }} />
              : <div className="w-16 h-16 grid place-items-center border border-dashed border-gray-300 dark:border-gray-600 rounded text-[10px] text-gray-400 text-center">{t("seNone")}</div>}
            <input type="file" ref={stampRef} className="hidden" accept="image/png,image/webp,image/jpeg"
              onChange={(e) => { if (e.target.files?.[0]) handleStampUpload(e.target.files[0]); }} />
            <button onClick={() => stampRef.current?.click()}
              className="px-4 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold hover:bg-gray-50 dark:hover:bg-gray-700">{t("stampUpload")}</button>
            {settings.company_stamp && (
              <button onClick={() => update("company_stamp", "")}
                className="px-3 h-10 rounded-lg border border-red-200 text-red-500 text-sm font-bold hover:bg-red-50">{t("wmRemove")}</button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stampSize")}</label>
              <input type="number" min={30} max={180} step={2} value={settings.stamp_size ?? "120"} onChange={(e) => update("stamp_size", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="120" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stampPosH")}</label>
              <select value={settings.stamp_halign || "center"} onChange={(e) => update("stamp_halign", e.target.value)} className="field">
                <option value="right">{t("posRight")}</option>
                <option value="center">{t("posCenter")}</option>
                <option value="left">{t("posLeft")}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stampPosV")}</label>
              <select value={settings.stamp_valign || "bottom"} onChange={(e) => update("stamp_valign", e.target.value)} className="field">
                <option value="top">{t("posTop")}</option>
                <option value="center">{t("posMiddle")}</option>
                <option value="bottom">{t("posBottom")}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Customer signature size / position on the quotation */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("signTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("signHint")}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("signSize")}</label>
              <input type="number" min={30} max={160} step={2} value={settings.sign_size ?? "70"} onChange={(e) => update("sign_size", e.target.value)}
                className="field font-mono-en" dir="ltr" placeholder="70" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stampPosH")}</label>
              <select value={settings.sign_halign || "center"} onChange={(e) => update("sign_halign", e.target.value)} className="field">
                <option value="right">{t("posRight")}</option>
                <option value="center">{t("posCenter")}</option>
                <option value="left">{t("posLeft")}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stampPosV")}</label>
              <select value={settings.sign_valign || "bottom"} onChange={(e) => update("sign_valign", e.target.value)} className="field">
                <option value="top">{t("posTop")}</option>
                <option value="center">{t("posMiddle")}</option>
                <option value="bottom">{t("posBottom")}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Delivery board editor */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("dbEditorSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("dbEditorHint")}</p>
          <select value={settings.delivery_board_editor || ""} onChange={(e) => update("delivery_board_editor", e.target.value)} className="field max-w-sm">
            <option value="">{t("dbNoOne")}</option>
            {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
          </select>
        </div>

        {/* Price-edit permission — owner (CEO) + designated employees only */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("peSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("peHint")}</p>
          {(() => {
            // Permanent owners (Riyad / Salim by civil id) are always allowed and
            // can't be unchecked — kept in sync with PRICE_OWNER_CIVIL_IDS.
            const OWNER_CIVIL_IDS = ["2016", "1389"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.price_edit_editors || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("price_edit_editors", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const owner = OWNER_CIVIL_IDS.includes(emp.civilId || "");
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", owner ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={owner || ids.includes(emp.id)} disabled={owner} onChange={() => !owner && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {owner && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("peOwnerBadge")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Settings access — owner-only (Riyad / Salim) + designated employees */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("saSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("saHint")}</p>
          {(() => {
            const OWNER_CIVIL_IDS = ["2016", "1389"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.settings_access_editors || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("settings_access_editors", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const owner = OWNER_CIVIL_IDS.includes(emp.civilId || "");
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", owner ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={owner || ids.includes(emp.id)} disabled={owner} onChange={() => !owner && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {owner && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("peOwnerBadge")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("paSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("paHint")}</p>
          {(() => {
            const OWNER_CIVIL_IDS = ["2016", "1389"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.pricing_editors || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("pricing_editors", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const owner = OWNER_CIVIL_IDS.includes(emp.civilId || "");
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", owner ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={owner || ids.includes(emp.id)} disabled={owner} onChange={() => !owner && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {owner && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("peOwnerBadge")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("qdeTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("qdeHint")}</p>
          {(() => {
            const OWNER_CIVIL_IDS = ["2016", "1389"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.quote_delete_editors || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("quote_delete_editors", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const always = OWNER_CIVIL_IDS.includes(emp.civilId || "");
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", always ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={always || ids.includes(emp.id)} disabled={always} onChange={() => !always && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {always && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("qdeAlways")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("leeTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("leeHint")}</p>
          {(() => {
            const MANAGER_ROLES = ["admin", "ceo", "manager"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.locked_edit_editors || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("locked_edit_editors", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const always = emp.role ? MANAGER_ROLES.includes(emp.role) : false;
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", always ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={always || ids.includes(emp.id)} disabled={always} onChange={() => !always && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {always && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("qdeAlways")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("wdaTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("wdaHint")}</p>
          {(() => {
            // Roles that always have document access (mirror WORKER_DOCS_OWNER_ROLES):
            // managers + the accountant, who does the worker HR data entry.
            const MANAGER_ROLES = ["admin", "ceo", "manager", "accountant"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.worker_docs_access || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("worker_docs_access", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <>
                {ids.length === 0 && <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">{t("wdaUnrestricted")}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                  {employees.map((emp) => {
                    const always = emp.role ? MANAGER_ROLES.includes(emp.role) : false;
                    return (
                      <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", always ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                        <input type="checkbox" checked={always || ids.includes(emp.id)} disabled={always} onChange={() => !always && toggle(emp.id)} className="rounded" />
                        <span className="text-sm font-semibold">{emp.name}</span>
                        {always && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("qdeAlways")}</span>}
                      </label>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("staTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("staHint")}</p>
          {(() => {
            const ALWAYS_ROLES = ["admin", "ceo", "manager", "storekeeper"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.store_access || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("store_access", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const always = emp.role ? ALWAYS_ROLES.includes(emp.role) : false;
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", always ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={always || ids.includes(emp.id)} disabled={always} onChange={() => !always && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {always && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("qdeAlways")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("caSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("caHint")}</p>
          {(() => {
            const OWNER_CIVIL_IDS = ["2016", "1389"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.catalog_access || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("catalog_access", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const owner = OWNER_CIVIL_IDS.includes(emp.civilId || "");
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", owner ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={owner || ids.includes(emp.id)} disabled={owner} onChange={() => !owner && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {owner && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("peOwnerBadge")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("prSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("prHint")}</p>
          <select
            value={settings.photo_retention_months || "0"}
            onChange={(e) => update("photo_retention_months", e.target.value)}
            className="field max-w-xs"
          >
            <option value="0">{t("prForever")}</option>
            <option value="6">{t("pr6")}</option>
            <option value="12">{t("pr12")}</option>
          </select>
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1">{t("faSetting")}</h2>
          <p className="text-xs text-gray-400 mb-4">{t("faHint")}</p>
          {(() => {
            const OWNER_CIVIL_IDS = ["2016", "1389"];
            let ids: string[] = [];
            try { const a = JSON.parse(settings.foreman_access || "[]"); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch { /* ignore */ }
            const toggle = (id: string) => {
              const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
              update("foreman_access", JSON.stringify(next));
            };
            if (employees.length === 0) return <p className="text-sm text-gray-400">{t("peNoOne")}</p>;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl">
                {employees.map((emp) => {
                  const owner = OWNER_CIVIL_IDS.includes(emp.civilId || "");
                  return (
                    <label key={emp.id} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border", owner ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 cursor-default" : "border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50")}>
                      <input type="checkbox" checked={owner || ids.includes(emp.id)} disabled={owner} onChange={() => !owner && toggle(emp.id)} className="rounded" />
                      <span className="text-sm font-semibold">{emp.name}</span>
                      {owner && <span className="ms-auto text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{t("peOwnerBadge")}</span>}
                    </label>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* WhatsApp message templates */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-1 flex items-center gap-2"><MessageCircle className="w-4 h-4 text-gray-400" /> {t("stWaTitle")}</h2>
          <p className="text-xs text-gray-400 mb-4">
            {t("stWaHint")}{" "}
            <code className="font-mono-en" dir="ltr">{"{customer} {number} {total} {advance} {advancePct} {link} {date} {time} {location} {company} {companyPhone}"}</code>
          </p>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stWaQuote")}</label>
              <textarea rows={7} value={settings.wa_template_quote ?? ""} onChange={(e) => update("wa_template_quote", e.target.value)}
                className="field font-mono-en text-sm" dir="rtl" placeholder={DEFAULT_WA_QUOTE} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stWaPdf")}</label>
              <textarea rows={7} value={settings.wa_template_pdf ?? ""} onChange={(e) => update("wa_template_pdf", e.target.value)}
                className="field font-mono-en text-sm" dir="rtl" placeholder={DEFAULT_WA_PDF} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stWaDeliveryDate")}</label>
              <textarea rows={6} value={settings.wa_template_delivery ?? ""} onChange={(e) => update("wa_template_delivery", e.target.value)}
                className="field font-mono-en text-sm" dir="rtl" placeholder={DEFAULT_WA_DELIVERY} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stWaCompleted")}</label>
              <textarea rows={6} value={settings.wa_template_completed ?? ""} onChange={(e) => update("wa_template_completed", e.target.value)}
                className="field font-mono-en text-sm" dir="rtl" placeholder={DEFAULT_WA_COMPLETED} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stWaReady")}</label>
              <textarea rows={6} value={settings.wa_template_ready ?? ""} onChange={(e) => update("wa_template_ready", e.target.value)}
                className="field font-mono-en text-sm" dir="rtl" placeholder={DEFAULT_WA_READY} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("stWaDelivered")}</label>
              <textarea rows={6} value={settings.wa_template_delivered ?? ""} onChange={(e) => update("wa_template_delivered", e.target.value)}
                className="field font-mono-en text-sm" dir="rtl" placeholder={DEFAULT_WA_DELIVERED} />
            </div>
            <p className="text-[11px] text-gray-400">{t("stWaDefaultHint")}</p>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6">
          <h2 className="text-base font-bold mb-4">{t("financialSettings")}</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("vatRate")}</label>
              <input type="number" step={0.1} min={0} max={100} value={settings.vat_rate || "5"}
                onChange={(e) => update("vat_rate", e.target.value)}
                className="field font-mono-en" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("advancePercent")}</label>
              <input type="number" step={1} min={0} max={100} value={settings.advance_pct || "15"}
                onChange={(e) => update("advance_pct", e.target.value)}
                className="field font-mono-en" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("quoteValidity")}</label>
              <input type="number" min={1} value={settings.quote_validity_days || "30"}
                onChange={(e) => update("quote_validity_days", e.target.value)}
                className="field font-mono-en" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("currencyLabel")}</label>
              <input type="text" value={settings.currency || "ر.ع"} onChange={(e) => update("currency", e.target.value)}
                className="field" />
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-gray-200 dark:border-gray-700">
            <h3 className="text-sm font-bold mb-1">{t("addFeeTitle")}</h3>
            <p className="text-xs text-gray-500 mb-4">{t("addFeeHint")}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("addFeeAmount")}</label>
                <input type="number" step={0.001} min={0} value={settings.additional_fee_amount || "0"}
                  onChange={(e) => update("additional_fee_amount", e.target.value)}
                  className="field font-mono-en" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1.5">{t("addFeeThreshold")}</label>
                <input type="number" step={1} min={0} value={settings.additional_fee_threshold || "0"}
                  onChange={(e) => update("additional_fee_threshold", e.target.value)}
                  className="field font-mono-en" />
              </div>
            </div>
            <p className="text-[11px] text-gray-400 mt-2">{t("addFeeNote")}</p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6 mt-6">
        <h2 className="text-base font-bold mb-4 flex items-center gap-2">
          <ScrollText className="w-4 h-4 text-gray-400" />
          {t("termsTitle")}
        </h2>
        <p className="text-sm text-gray-500 mb-3">{t("termsHint")}</p>
        <textarea
          value={settings.terms_conditions || ""}
          onChange={(e) => update("terms_conditions", e.target.value)}
          rows={8}
          className="field-textarea leading-relaxed"
        />
      </div>

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6 mt-6">
        <h2 className="text-base font-bold mb-4 flex items-center gap-2">
          <Database className="w-4 h-4 text-gray-400" />
          {t("dataManagement")}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <a href="/api/export?type=quotations" download
            className="flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 transition-colors">
            <FileSpreadsheet className="w-4 h-4 text-green-600" />
            {t("exportQuotations")}
          </a>
          <a href="/api/export?type=customers" download
            className="flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 transition-colors">
            <FileSpreadsheet className="w-4 h-4 text-blue-600" />
            {t("exportCustomers")}
          </a>
          <a href="/api/backup" download
            className="flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 transition-colors">
            <Download className="w-4 h-4 text-purple-600" />
            {t("backupData")}
          </a>
          <a href="/api/export/xlsx" download
            className="flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 transition-colors">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            {t("exportExcel")}
          </a>
        </div>

        <div className="mt-6 pt-5 border-t border-gray-100 dark:border-gray-700">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold">{t("autoBackups")}</h3>
            <span className="text-xs text-gray-400">{backups.length}/14</span>
          </div>
          <p className="text-xs text-gray-400 mb-3">{t("autoBackupInfo")}</p>
          {backups.length === 0 ? (
            <p className="text-xs text-gray-400 py-3 text-center">{t("noBackupsYet")}</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {backups.map((b) => (
                <li key={b.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-en text-gray-700 dark:text-gray-300">
                      {new Date(b.createdAt).toLocaleString(dateLocale, { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${b.source === "auto" ? "bg-blue-50 text-blue-600" : "bg-gray-100 text-gray-500"}`}>
                      {b.source === "auto" ? t("backupAuto") : t("backupManual")}
                    </span>
                    <span className="text-xs text-gray-400 font-mono-en">{(b.size / 1024).toFixed(0)} KB</span>
                  </div>
                  <a href={`/api/backup?id=${b.id}`} download
                    className="flex items-center gap-1 text-xs font-bold text-purple-600 hover:underline">
                    <Download className="w-3.5 h-3.5" />
                    {t("downloadLabel")}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Sidebar menu customization (hide + reorder) ─────────────── */
function MenuCustomizer({ settings, setSettings }: { settings: Record<string, string>; setSettings: React.Dispatch<React.SetStateAction<Record<string, string>>> }) {
  const { t } = useI18n();
  const parse = (raw: string | undefined): string[] => {
    if (!raw) return [];
    try { const a = JSON.parse(raw); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; }
  };
  const savedOrder = parse(settings.menu_order);
  const hidden = new Set(parse(settings.menu_hidden));

  // Full ordered list: saved order first, then remaining items in default order.
  const ordered: { href: string; labelKey: TranslationKey }[] = [];
  const seen = new Set<string>();
  for (const h of savedOrder) {
    const it = NAV_ITEMS.find((n) => n.href === h);
    if (it && !seen.has(h)) { ordered.push(it); seen.add(h); }
  }
  for (const it of NAV_ITEMS) if (!seen.has(it.href)) ordered.push(it);

  const commit = (newOrder: string[], newHidden: Set<string>) => {
    setSettings((prev) => ({ ...prev, menu_order: JSON.stringify(newOrder), menu_hidden: JSON.stringify([...newHidden]) }));
  };
  const move = (i: number, dir: -1 | 1) => {
    const arr = ordered.map((o) => o.href);
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    commit(arr, hidden);
  };
  const toggleHide = (href: string) => {
    if (MENU_PROTECTED.has(href)) return;
    const nh = new Set(hidden);
    if (nh.has(href)) nh.delete(href); else nh.add(href);
    commit(ordered.map((o) => o.href), nh);
  };

  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-6 mb-6">
      <h2 className="text-base font-bold mb-1 flex items-center gap-2">
        <Menu className="w-4 h-4 text-gray-400" /> {t("mcTitle")}
      </h2>
      <p className="text-xs text-gray-500 mb-4">{t("mcHint")}</p>
      <ul className="divide-y divide-gray-100 dark:divide-gray-700">
        {ordered.map((it, i) => {
          const isHidden = hidden.has(it.href);
          const prot = MENU_PROTECTED.has(it.href);
          return (
            <li key={it.href} className={cn("flex items-center gap-2 py-2", isHidden && "opacity-50")}>
              <div className="flex flex-col">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="text-gray-400 hover:text-gray-900 disabled:opacity-20 leading-none"><ChevronUp className="w-4 h-4" /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === ordered.length - 1} className="text-gray-400 hover:text-gray-900 disabled:opacity-20 leading-none"><ChevronDown className="w-4 h-4" /></button>
              </div>
              <span className="flex-1 text-sm font-semibold">{t(it.labelKey)}</span>
              {prot ? (
                <span className="text-[11px] text-gray-400">{t("mcFixed")}</span>
              ) : (
                <button type="button" onClick={() => toggleHide(it.href)}
                  className={cn("text-xs font-bold px-2.5 py-1 rounded border transition-colors", isHidden ? "border-gray-200 text-gray-400 bg-gray-50 dark:bg-gray-700" : "border-green-200 text-green-600 bg-green-50")}>
                  {isHidden ? t("mcHidden") : t("mcShown")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
