"use client";

import { useState, useEffect } from "react";
import { initials } from "@/lib/workers";
import { cn } from "@/lib/utils";

// Shows a worker's profile photo (face-cropped, served privately through
// /api/workers/[id]/avatar). Falls back to coloured initials when there is no
// photo or the image fails to load.
export function WorkerAvatar({ id, name, color, hasPhoto, size = 40, ver, className }: {
  id: string; name: string; color: string; hasPhoto?: boolean; size?: number; ver?: string; className?: string;
}) {
  const [err, setErr] = useState(false);
  // Reset the error flag if the photo source changes (e.g. after setting one).
  useEffect(() => { setErr(false); }, [id, ver, hasPhoto]);

  if (hasPhoto && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/workers/${id}/avatar${ver ? `?v=${encodeURIComponent(ver)}` : ""}`}
        alt={name}
        onError={() => setErr(true)}
        className={cn("rounded-xl object-cover shrink-0 bg-gray-100 dark:bg-gray-700", className)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span className={cn("grid place-items-center rounded-xl font-black shrink-0", className)}
      style={{ width: size, height: size, background: color, color: "#0c0c0e", fontSize: size * 0.4 }}>
      {initials(name)}
    </span>
  );
}
