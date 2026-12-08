"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MATERIAL_TABS, type MaterialTabId } from "@/lib/material-tabs";
import { cn } from "@/lib/utils";


/** Material detail tabs: every panel stays mounted (no lost input, no refetch); ?tab= kept in the URL. */
export function MaterialTabs({ initial, panels }: { initial: MaterialTabId; panels: Record<MaterialTabId, ReactNode> }) {
  const [tab, setTab] = useState<MaterialTabId>(initial);
  const go = useCallback((t: MaterialTabId) => {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  return (
    <>
      <div role="tablist" aria-label="Chi tiết chất liệu" className="mb-5 flex flex-wrap gap-1 border-b border-border" data-testid="material-tabs">
        {MATERIAL_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`mtab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`mpanel-${t.id}`}
            onClick={() => go(t.id)}
            className={cn(
              "-mb-px rounded-t-[var(--radius-control)] border border-transparent px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground",
              tab === t.id && "border-border border-b-background bg-background text-foreground",
            )}
            data-testid={`mtab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {MATERIAL_TABS.map((t) => (
        <section key={t.id} role="tabpanel" id={`mpanel-${t.id}`} aria-labelledby={`mtab-${t.id}`} hidden={tab !== t.id} data-testid={`mpanel-${t.id}`}>
          {panels[t.id]}
        </section>
      ))}
    </>
  );
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Debounced autosave (~1 s after the last valid change). Never claims "saved" before the server acknowledged it.
 * `save` returns an error message (string) or null.
 */
export function useAutoSave<T>(value: T, save: (v: T) => Promise<string | null>, opts: { delay?: number; enabled?: boolean; isValid?: (v: T) => boolean } = {}) {
  const { delay = 1000, enabled = true, isValid = () => true } = opts;
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  const serialized = JSON.stringify(value);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!enabled || !isValid(value)) return;
    const t = setTimeout(async () => {
      setStatus("saving");
      const err = await saveRef.current(value).catch(() => "Lỗi mạng hoặc máy chủ.");
      setError(err);
      setStatus(err ? "error" : "saved");
    }, delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the serialized value is the dependency
  }, [serialized, enabled, delay]);
  return { status, error };
}

export function SaveIndicator({ status, error }: { status: SaveStatus; error: string | null }) {
  if (status === "idle") return null;
  return (
    <span className={cn("text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")} role="status" data-testid="autosave-status">
      {status === "saving" ? "Đang lưu…" : status === "saved" ? "Đã lưu" : `Lỗi lưu: ${error ?? ""}`}
    </span>
  );
}
