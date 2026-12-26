"use client";
import { useEffect } from "react";

export function SwRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    (async () => {
      try { await navigator.serviceWorker.register("/sw.js", { scope: "/" }); } catch {}
    })();
  }, []);
  return null;
}