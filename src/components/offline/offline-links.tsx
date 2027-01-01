"use client";

import { useEffect } from "react";

/**
 * Next.js <Link> fetches an RSC payload on navigation, which cannot work without
 * a connection. While offline, force a normal document navigation so the
 * service worker can serve the cached HTML page instead.
 */
export function OfflineLinks() {
  useEffect(() => {
    let offline = !navigator.onLine;
    const update = () => { offline = !navigator.onLine; };
    const onClick = (e: MouseEvent) => {
      if (!offline || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname && url.hash) return;
      e.preventDefault();
      window.location.assign(url.pathname + url.search + url.hash);
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  return null;
}
