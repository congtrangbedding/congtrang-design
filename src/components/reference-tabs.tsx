"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { REFERENCE_TABS, type ReferenceTabId } from "@/lib/reference-tabs";
import { useWorkflowPrefs } from "./workflow-prefs";

type Ctx = { tab: ReferenceTabId; go: (t: ReferenceTabId) => void; advance: (t: ReferenceTabId) => boolean };
const TabsCtx = createContext<Ctx | null>(null);
/** Null outside the reference detail page (e.g. the region editor on the creation form). */
export const useReferenceTabs = () => useContext(TabsCtx);

/**
 * Reference detail tabs (Phase 05.2 hotfix). Every panel stays MOUNTED (only hidden), so switching tabs never loses
 * unsaved input, never refetches and never calls an API. The URL keeps ?tab= (replaceState, no navigation) so a reload
 * reopens the same tab. `advance` moves to a tab after a proven success only when auto advance is on; it never runs
 * anything on the destination tab (no paid AI call).
 */
export function ReferenceTabs({ initial, panels }: { initial: ReferenceTabId; panels: Record<ReferenceTabId, ReactNode> }) {
  const { autoAdvance } = useWorkflowPrefs();
  const [tab, setTab] = useState<ReferenceTabId>(initial);
  const go = useCallback((t: ReferenceTabId) => {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const router = useRouter();
  /**
   * After a saved step: show the next tab and navigate the router to ?tab= (a router navigation, so a concurrent
   * refresh can never restore the old URL; it also reloads the saved data — no API call, client state kept).
   * Returns false when auto advance is off (the caller refreshes the data itself).
   */
  const advance = useCallback(
    (t: ReferenceTabId) => {
      if (!autoAdvance) return false;
      setTab(t);
      const url = new URL(window.location.href);
      url.searchParams.set("tab", t);
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
      return true;
    },
    [autoAdvance, router],
  );
  return (
    <TabsCtx.Provider value={{ tab, go, advance }}>
      <div role="tablist" aria-label="Chi tiết tham chiếu" className="mb-5 flex flex-wrap gap-1 border-b border-border" data-testid="reference-tabs">
        {REFERENCE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => go(t.id)}
            className={cn(
              "-mb-px rounded-t-[var(--radius-control)] border border-transparent px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground",
              tab === t.id && "border-border border-b-background bg-background text-foreground",
            )}
            data-testid={`tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {REFERENCE_TABS.map((t) => (
        <section key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={tab !== t.id} data-testid={`panel-${t.id}`}>
          {panels[t.id]}
        </section>
      ))}
    </TabsCtx.Provider>
  );
}
