"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Workflow preferences for the signed-in browser: server defaults (Cài đặt → Quy trình) with an optional local override
 * from the stepper toggle. They only affect navigation and display; approvals, cost confirmations and budgets are
 * enforced on the server regardless of these values.
 */
type Prefs = { autoAdvance: boolean; showProcessingStatus: boolean; setAutoAdvance: (v: boolean) => void };
const KEY = "homies.autoAdvance";
const Ctx = createContext<Prefs>({ autoAdvance: true, showProcessingStatus: true, setAutoAdvance: () => {} });

export function WorkflowPrefsProvider({ autoAdvance, showProcessingStatus, children }: { autoAdvance: boolean; showProcessingStatus: boolean; children: ReactNode }) {
  const [local, setLocal] = useState<boolean | null>(null);
  useEffect(() => {
    const v = window.localStorage.getItem(KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading a browser-only preference after hydration
    if (v === "on" || v === "off") setLocal(v === "on");
  }, []);
  const setAutoAdvance = useCallback((v: boolean) => {
    setLocal(v);
    window.localStorage.setItem(KEY, v ? "on" : "off");
  }, []);
  return <Ctx.Provider value={{ autoAdvance: local ?? autoAdvance, showProcessingStatus, setAutoAdvance }}>{children}</Ctx.Provider>;
}

export const useWorkflowPrefs = () => useContext(Ctx);
