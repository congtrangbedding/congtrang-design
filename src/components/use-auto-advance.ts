"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { canAutoAdvance, type AsyncState, type StepDef, type StepRuntime } from "@/lib/auto-advance";
import type { ActionState } from "@/modules/knowledge/errors";
import { useWorkflowPrefs } from "./workflow-prefs";

/**
 * In-page stepper navigation. When the current step's completion is proven (see canAutoAdvance), the stepper moves to
 * the next step ONCE per completion key. Moving never executes the next step. Going back keeps every result.
 */
export function useAutoAdvanceStep<Id extends string>(steps: readonly StepDef<Id>[], runtimes: Partial<Record<Id, StepRuntime>>, initial: Id) {
  const { autoAdvance } = useWorkflowPrefs();
  const [current, setCurrent] = useState<Id>(initial);
  const advanced = useRef(new Set<string>());

  useEffect(() => {
    const def = steps.find((s) => s.stepId === current);
    if (!def) return;
    const rt = runtimes[current];
    const d = canAutoAdvance(def, rt, autoAdvance);
    const key = `${current}:${rt?.completionKey ?? ""}`;
    if (d.advance && !advanced.current.has(key)) {
      advanced.current.add(key);
      setCurrent(def.nextStepId!);
    }
  }, [steps, runtimes, current, autoAdvance]);

  const goTo = useCallback((id: Id) => setCurrent(id), []);
  return { current, goTo, autoAdvance };
}

/**
 * Route-level auto advance for server-action forms: when an action reports ok AND a `next` URL (the server decides it
 * only after validation and persistence), navigate there once. Off when the founder disabled auto advance.
 */
export function useAdvanceOnSuccess(state: ActionState & { next?: string }) {
  const router = useRouter();
  const { autoAdvance } = useWorkflowPrefs();
  const done = useRef<ActionState | null>(null);
  useEffect(() => {
    if (!autoAdvance || !state.ok || !state.next || done.current === state) return;
    done.current = state;
    router.push(state.next);
  }, [state, autoAdvance, router]);
}

/**
 * Standard async task state (IDLE → LOADING/PROCESSING → SUCCESS | ERROR | CANCELLED). A newer run supersedes an older
 * one: the older result is ignored so it never overwrites newer data. The pending state is always reset (finally).
 */
export function useAsyncTask<T>() {
  const [state, setState] = useState<AsyncState>("IDLE");
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const run = useCallback(async (fn: () => Promise<{ ok: true; data: T } | { ok: false; message: string }>, phase: "LOADING" | "PROCESSING" = "PROCESSING"): Promise<T | null> => {
    const id = ++seq.current;
    setState(phase);
    setError(null);
    let outcome: AsyncState = "ERROR";
    try {
      const r = await fn();
      if (id !== seq.current) return null;
      if (r.ok) {
        outcome = "SUCCESS";
        return r.data;
      }
      setError(r.message);
      return null;
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : "Lỗi không mong muốn.");
      return null;
    } finally {
      if (id === seq.current) setState(outcome);
    }
  }, []);
  const cancel = useCallback(() => {
    seq.current++;
    setState("CANCELLED");
  }, []);
  return { state, error, run, cancel, pending: state === "LOADING" || state === "PROCESSING" };
}
