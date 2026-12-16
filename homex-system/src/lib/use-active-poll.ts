"use client";

import { useEffect, useRef } from "react";

// Runs `fn` on an interval, but ONLY while the tab is visible AND the user has
// interacted within `idleMs`. After `idleMs` with no activity the polling goes
// to sleep (no server calls at all); it wakes — and fires once immediately — on
// the next user interaction or when the tab becomes visible again. This stops a
// device left open on a page all day from querying the database when nobody is
// actually using it, which is the main driver of network-transfer usage.
export function useActivePoll(fn: () => void, intervalMs: number, idleMs = 120000) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let lastActivity = Date.now();

    const isActive = () => !document.hidden && Date.now() - lastActivity < idleMs;

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const tick = () => {
      if (!isActive()) {
        stop(); // fell idle → sleep until the next interaction
        return;
      }
      fnRef.current();
    };

    const wake = () => {
      if (timer || !isActive()) return;
      fnRef.current(); // refresh immediately on wake
      timer = setInterval(tick, intervalMs);
    };

    const onActivity = () => {
      lastActivity = Date.now();
      wake();
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        lastActivity = Date.now();
        wake();
      }
    };

    // Start now if the tab is visible.
    if (!document.hidden) {
      fnRef.current();
      timer = setInterval(tick, intervalMs);
    }

    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, idleMs]);
}
