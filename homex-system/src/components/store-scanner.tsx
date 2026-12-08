"use client";

import { useEffect, useRef, useState } from "react";
import { X, Keyboard, CameraOff, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";

// Store product barcode scanner. Reads 1D barcodes (Code128 / EAN) with zxing
// (lazy-loaded), calling onResult with the decoded text. Falls back to manual
// entry when the camera is unavailable — which also lets a USB scanner (keyboard
// wedge) type the code and press Enter.
export function StoreScanner({ onResult, onClose }: { onResult: (code: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"loading" | "scanning" | "error">("loading");
  const [manual, setManual] = useState("");
  const firedRef = useRef(false);

  useEffect(() => {
    let controls: { stop: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        if (cancelled) return;
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          videoRef.current!,
          (result) => {
            if (result && !firedRef.current) {
              firedRef.current = true;
              try { controls?.stop(); } catch { /* noop */ }
              onResult(result.getText());
            }
          },
        );
        if (cancelled) { try { controls?.stop(); } catch { /* noop */ } return; }
        setStatus("scanning");
      } catch {
        setStatus("error");
      }
    })();
    return () => { cancelled = true; try { controls?.stop(); } catch { /* noop */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitManual = () => { const v = manual.trim(); if (v) onResult(v); };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col" onClick={onClose}>
      <div className="flex items-center justify-between p-3 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="font-bold text-sm">{t("stScan")}</span>
        <button onClick={onClose} className="inline-flex items-center gap-1 text-xs font-bold px-3 h-9 rounded-lg bg-white/15 hover:bg-white/25"><X className="w-4 h-4" /> {t("cancel")}</button>
      </div>

      <div className="flex-1 min-h-0 grid place-items-center p-3" onClick={(e) => e.stopPropagation()}>
        {status !== "error" ? (
          <div className="relative w-full max-w-md aspect-[4/3] rounded-2xl overflow-hidden bg-black">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-0 grid place-items-center pointer-events-none">
              <div className="w-[70%] h-[45%] rounded-xl" style={{ boxShadow: "0 0 0 2px #9fb089, 0 0 0 9999px rgba(0,0,0,.35)" }} />
            </div>
            {status === "loading" && <div className="absolute inset-0 grid place-items-center text-white/80"><Loader2 className="w-6 h-6 animate-spin" /></div>}
            <p className="absolute top-3 inset-x-0 text-center text-xs font-bold text-white/90">{t("stScan")} — {t("stBarcode")}</p>
          </div>
        ) : (
          <div className="text-center text-white/80">
            <CameraOff className="w-10 h-10 mx-auto mb-2" />
            <p className="text-sm font-bold">{t("stScanNoCam")}</p>
          </div>
        )}
      </div>

      <div className="p-3 shrink-0" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom,0px))" }}>
        <div className="max-w-md mx-auto flex gap-2">
          <div className="flex-1 flex items-center gap-2 bg-white/10 rounded-xl px-3">
            <Keyboard className="w-4 h-4 text-white/60" />
            <input autoFocus value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submitManual()}
              placeholder={t("stBarcode")} className="flex-1 bg-transparent outline-none text-white py-3 font-mono-en text-sm" dir="ltr" />
          </div>
          <button onClick={submitManual} className="px-4 rounded-xl bg-white text-gray-900 font-bold text-sm">{t("stScan")}</button>
        </div>
      </div>
    </div>
  );
}
