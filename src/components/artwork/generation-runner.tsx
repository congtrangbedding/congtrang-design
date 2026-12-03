"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useWorkflowPrefs } from "@/components/workflow-prefs";
import type { ActionState } from "@/modules/knowledge/errors";

type Step = { started: number; succeeded: number; failed: number; unknown: number; recoveryPending: number; waiting: number; remaining: number; messages: string[] };

/**
 * Runs a job one bounded step at a time (each step = at most the concurrency limit of provider calls, inside one
 * request). Nothing runs in the background after the page is closed; "Dừng" cancels attempts not yet sent
 * (early stopping) and keeps every finished result.
 */
export function GenerationRunner({
  runStep,
  cancel,
  pending,
  autoStart,
  nextHref,
}: {
  runStep: () => Promise<Step | { error: string }>;
  cancel: () => Promise<ActionState>;
  pending: number;
  autoStart: boolean;
  /** Auto advance target when EVERY attempt of this run succeeded (no failure, no unknown outcome). */
  nextHref?: string;
}) {
  const router = useRouter();
  const { autoAdvance } = useWorkflowPrefs();
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const stopRef = useRef(false);
  const started = useRef(false);

  async function loop() {
    setRunning(true);
    stopRef.current = false;
    let succeeded = 0;
    let problems = 0;
    let finished = false;
    for (let i = 0; i < 20 && !stopRef.current; i++) {
      const r = await runStep();
      if ("error" in r) {
        setLog((l) => [...l, `Lỗi: ${r.error}`]);
        problems++;
        break;
      }
      succeeded += r.succeeded;
      problems += r.failed + r.unknown + r.recoveryPending;
      if (r.remaining === 0) finished = true;
      setLog((l) => [
        ...l,
        `Đã xử lý ${r.started}: ${r.succeeded} thành công, ${r.failed} lỗi, ${r.unknown} chưa rõ kết quả, ${r.recoveryPending} chờ khôi phục${r.waiting ? `, ${r.waiting} đang chờ lượt` : ""}. Còn ${r.remaining}.`,
        ...r.messages,
      ]);
      router.refresh();
      if (r.remaining === 0) break;
      if (r.started === r.waiting) await new Promise((res) => setTimeout(res, 3000));
    }
    setRunning(false);
    // Proven completion only: all attempts finished and succeeded, and the user did not stop the run.
    if (nextHref && autoAdvance && finished && !stopRef.current && succeeded > 0 && problems === 0) router.push(nextHref);
    else router.refresh();
  }

  useEffect(() => {
    if (autoStart && pending > 0 && !started.current) {
      started.current = true;
      void loop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, pending]);

  return (
    <div className="flex flex-col gap-3" data-testid="generation-runner">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={running || pending === 0} onClick={() => void loop()}>
          {running ? "Đang tạo…" : `Tiếp tục tạo (${pending} chờ)`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending === 0 && !running}
          onClick={async () => {
            stopRef.current = true;
            const r = await cancel();
            setMessage(r.message ?? null);
            router.refresh();
          }}
        >
          Dừng (giữ kết quả đã có)
        </Button>
      </div>
      {running ? <p className="text-xs text-muted-foreground">Mỗi lượt có thể mất tới vài phút. Giữ trang này mở trong khi tạo.</p> : null}
      {log.length ? (
        <ul className="space-y-1 text-xs text-muted-foreground" data-testid="runner-log">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
      {message ? <Alert variant="success">{message}</Alert> : null}
    </div>
  );
}
