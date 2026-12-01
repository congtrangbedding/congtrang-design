"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/knowledge/errors";

type Step = { status: string; message: string; cycles: number };

/** Advances a bounded quality loop one step per request (nothing runs after the page is closed). */
export function LoopRunner({ advance, cancel }: { advance: () => Promise<Step | { error: string }>; cancel: () => Promise<ActionState> }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const stopRef = useRef(false);

  async function loop() {
    setRunning(true);
    stopRef.current = false;
    for (let i = 0; i < 16 && !stopRef.current; i++) {
      const r = await advance();
      if ("error" in r) {
        setLog((l) => [...l, `Lỗi: ${r.error}`]);
        break;
      }
      setLog((l) => [...l, r.message]);
      router.refresh();
      if (r.status !== "RUNNING") break;
    }
    setRunning(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2" data-testid="loop-runner">
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={running} onClick={() => void loop()}>
          {running ? "Đang chạy…" : "Chạy / tiếp tục vòng lặp"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={async () => {
            stopRef.current = true;
            const r = await cancel();
            setLog((l) => [...l, r.message ?? "Đã dừng."]);
            router.refresh();
          }}
        >
          Dừng
        </Button>
      </div>
      {log.length ? (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
