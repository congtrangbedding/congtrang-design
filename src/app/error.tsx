"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4 py-16">
      <h1 className="text-2xl font-semibold">Đã xảy ra lỗi</h1>
      <p className="max-w-xl text-sm text-muted-foreground">
        Không thể tải dữ liệu. Kiểm tra PostgreSQL đang chạy (<code>pnpm db:up</code>) và thử lại.
        {error.digest ? ` Mã lỗi: ${error.digest}` : ""}
      </p>
      <Button variant="outline" onClick={reset}>
        Thử lại
      </Button>
    </div>
  );
}
