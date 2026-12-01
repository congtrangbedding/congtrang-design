"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type Result = { ok: boolean; message?: string; previewUrl?: string };

/** Preview-then-save form for deterministic derivatives (text layer, signature, crop/pad). Saving creates a new version. */
export function DerivativeForm({ action, requestKey, children, saveLabel, testId }: { action: (fd: FormData) => Promise<Result>; requestKey: string; children: ReactNode; saveLabel: string; testId?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  async function submit(form: HTMLFormElement, intent: "preview" | "save") {
    const fd = new FormData(form);
    fd.set("intent", intent);
    fd.set("requestKey", requestKey);
    setPending(true);
    try {
      const r = await action(fd);
      setRes(r);
      if (r.previewUrl) setPreview(r.previewUrl);
      if (intent === "save" && r.ok) {
        setPreview(null);
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3" data-testid={testId} noValidate>
      {children}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={(e) => void submit(e.currentTarget.form!, "preview")}>
          Xem trước
        </Button>
        <Button type="button" size="sm" disabled={pending || !preview} onClick={(e) => void submit(e.currentTarget.form!, "save")}>
          {pending ? "Đang xử lý…" : saveLabel}
        </Button>
      </div>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Xem trước phiên bản mới" className="w-full rounded-md border" data-testid="derivative-preview" />
      ) : null}
      {res?.message ? <Alert variant={res.ok ? "success" : "destructive"}>{res.message}</Alert> : null}
    </form>
  );
}
