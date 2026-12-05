"use client";

import { useRef, useState } from "react";
import { RotateCw, RotateCcw, Check, Loader2, ImageOff } from "lucide-react";
import { useI18n } from "@/lib/i18n";

// Lightweight image editor for document scans: rotate in 90° steps and drag a
// crop box, then apply. Rotation is baked into a working image first (so crop
// always operates on the upright image), which keeps the maths simple and
// robust on both mouse and touch (pointer events).
type Frac = { x: number; y: number; w: number; h: number };

export function ImageEditor({ src, onApply, onUseOriginal }: {
  src: string; onApply: (dataUrl: string) => void; onUseOriginal: () => void;
}) {
  const { t } = useI18n();
  const [working, setWorking] = useState(src);
  const [crop, setCrop] = useState<Frac>({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

  // Rotate the working image by ±90° via canvas, then reset the crop.
  const rotate = (dir: 1 | -1) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalHeight; c.height = img.naturalWidth;
      const ctx = c.getContext("2d"); if (!ctx) return;
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((dir * 90 * Math.PI) / 180);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      setWorking(c.toDataURL("image/jpeg", 0.9));
      setCrop({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
    };
    img.src = working;
  };

  // Drag: mode "move" shifts the box, a corner resizes it. Fractions keep it
  // resolution-independent.
  const startDrag = (e: React.PointerEvent, mode: "move" | "nw" | "ne" | "sw" | "se") => {
    e.preventDefault(); e.stopPropagation();
    const box = boxRef.current; if (!box) return;
    const rect = box.getBoundingClientRect();
    const start = { px: e.clientX, py: e.clientY, ...crop };
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.px) / rect.width;
      const dy = (ev.clientY - start.py) / rect.height;
      setCrop(() => {
        let { x, y, w, h } = start;
        if (mode === "move") { x = clamp(start.x + dx, 0, 1 - start.w); y = clamp(start.y + dy, 0, 1 - start.h); }
        else {
          const east = mode === "ne" || mode === "se";
          const south = mode === "sw" || mode === "se";
          if (east) w = clamp(start.w + dx, 0.1, 1 - start.x);
          else { const nx = clamp(start.x + dx, 0, start.x + start.w - 0.1); w = start.w + (start.x - nx); x = nx; }
          if (south) h = clamp(start.h + dy, 0.1, 1 - start.y);
          else { const ny = clamp(start.y + dy, 0, start.y + start.h - 0.1); h = start.h + (start.y - ny); y = ny; }
        }
        return { x, y, w, h };
      });
    };
    const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const apply = () => {
    setBusy(true);
    const img = new Image();
    img.onload = () => {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      let sx = crop.x * nw, sy = crop.y * nh, sw = crop.w * nw, sh = crop.h * nh;
      // Downscale very large crops so the upload stays within limits.
      const MAX = 2200;
      let dw = sw, dh = sh;
      if (Math.max(dw, dh) > MAX) { const r = MAX / Math.max(dw, dh); dw = Math.round(dw * r); dh = Math.round(dh * r); }
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(dw)); c.height = Math.max(1, Math.round(dh));
      const ctx = c.getContext("2d"); if (!ctx) { setBusy(false); return; }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      onApply(c.toDataURL("image/jpeg", 0.85));
      setBusy(false);
    };
    img.onerror = () => { setBusy(false); onUseOriginal(); };
    img.src = working;
  };

  const handle = "absolute w-4 h-4 bg-white border-2 border-gray-900 rounded-full touch-none";

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onUseOriginal}>
      <div className="bg-white dark:bg-gray-800 rounded-xl p-4 max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
        <div className="relative mx-auto select-none" ref={boxRef} style={{ maxWidth: 420 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={working} alt="" className="w-full rounded-lg block pointer-events-none" draggable={false} />
          {/* dim overlay + crop window */}
          <div
            onPointerDown={(e) => startDrag(e, "move")}
            className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] cursor-move touch-none"
            style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
          >
            <div className={handle} style={{ left: -8, top: -8, cursor: "nwse-resize" }} onPointerDown={(e) => startDrag(e, "nw")} />
            <div className={handle} style={{ right: -8, top: -8, cursor: "nesw-resize" }} onPointerDown={(e) => startDrag(e, "ne")} />
            <div className={handle} style={{ left: -8, bottom: -8, cursor: "nesw-resize" }} onPointerDown={(e) => startDrag(e, "sw")} />
            <div className={handle} style={{ right: -8, bottom: -8, cursor: "nwse-resize" }} onPointerDown={(e) => startDrag(e, "se")} />
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 mt-4">
          <button onClick={() => rotate(-1)} className="w-10 h-10 grid place-items-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"><RotateCcw className="w-4 h-4" /></button>
          <button onClick={() => rotate(1)} className="w-10 h-10 grid place-items-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"><RotateCw className="w-4 h-4" /></button>
          <button onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })} className="px-3 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">{t("ieReset")}</button>
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={apply} disabled={busy} className="flex-1 inline-flex items-center justify-center gap-1.5 h-11 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t("ieApply")}
          </button>
          <button onClick={onUseOriginal} className="inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300">
            <ImageOff className="w-4 h-4" /> {t("ieSkip")}
          </button>
        </div>
      </div>
    </div>
  );
}
