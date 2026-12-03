"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

/** Safety stop: a navigation that never completes (offline, cancelled by the browser) never leaves the bar running. */
const MAX_VISIBLE_MS = 20_000;
/** Fast navigations (cached / prefetched) do not flash the bar. */
const SHOW_DELAY_MS = 120;

function isInternalNavigation(a: HTMLAnchorElement, e: MouseEvent): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if (a.target && a.target !== "_self") return false;
  if (a.hasAttribute("download") || a.dataset.noProgress !== undefined) return false;
  const href = a.getAttribute("href");
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return false;
  const url = new URL(a.href, window.location.href);
  if (url.origin !== window.location.origin) return false;
  // Route handlers (downloads, packages) are not page navigations.
  if (/\/(tai-xuong|xuat)$|^\/kho\/goi$|^\/api\//.test(url.pathname)) return false;
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

const urlKey = (pathname: string, search: string) => `${pathname}?${search}`;

function Bar() {
  const pathname = usePathname();
  const search = useSearchParams();
  const current = urlKey(pathname, search.toString());
  // The URL a navigation started from. When the committed URL differs, the navigation is complete: the bar is hidden
  // by derivation (no effect needed).
  const [startedOn, setStartedOn] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const timers = useRef<{ show?: number; stop?: number }>({});
  const lastKey = useRef(current);
  useEffect(() => {
    lastKey.current = current;
  }, [current]);
  const visible = shown && startedOn !== null && startedOn === current;

  useEffect(() => {
    const clear = () => {
      window.clearTimeout(timers.current.show);
      window.clearTimeout(timers.current.stop);
    };
    const stop = () => {
      clear();
      setStartedOn(null);
      setShown(false);
    };
    const start = (from?: string) => {
      clear();
      setStartedOn(from ?? urlKey(window.location.pathname, new URLSearchParams(window.location.search).toString()));
      setShown(false);
      timers.current.show = window.setTimeout(() => setShown(true), SHOW_DELAY_MS);
      timers.current.stop = window.setTimeout(stop, MAX_VISIBLE_MS);
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (a instanceof HTMLAnchorElement && isInternalNavigation(a, e)) start();
    };
    // GET forms (search / filters) navigate too. Server-action forms (POST) show their own button state.
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if (!e.defaultPrevented && (f.getAttribute("method") ?? "get").toLowerCase() === "get" && !f.hasAttribute("action")) start();
    };
    // Back / forward: the browser URL is already the destination when popstate fires, so the navigation started from
    // the last rendered URL; the bar hides as soon as the destination renders.
    const onPop = () => start(lastKey.current);
    // Leaving the page or a failed / cancelled navigation: nothing will change the URL, so stop on these signals.
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    window.addEventListener("popstate", onPop);
    window.addEventListener("pagehide", stop);
    window.addEventListener("homies:navigation-error", stop);
    return () => {
      clear();
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("homies:navigation-error", stop);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5" aria-hidden={!visible}>
      {visible ? (
        <div role="progressbar" aria-label="Đang chuyển trang" aria-busy="true" className="h-full w-full overflow-hidden bg-primary/15" data-testid="route-progress">
          <div className="homies-progress-bar h-full w-2/5 bg-primary" />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Global top progress for App Router navigations (Next.js 16 has no router events). It is indeterminate: it starts on
 * an internal link click, a GET form submit or back/forward, and stops when the URL changes, on page hide, on a
 * navigation error, or after a safety timeout. Sidebar and layout stay rendered (segment loading.tsx streams content).
 */
export function GlobalRouteProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
