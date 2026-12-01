"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4 py-16">
      <h1 className="text-2xl font-semibold">Đã xảy ra lỗi</h1>
      <p className="max-w-xl text-sm text-muted-foreground">
        Không thể tải dữ liệu từ Supabase. Thử lại; nếu vẫn lỗi, mở <code>/api/health</code> để xem kết nối và cấu hình.
        {error.digest ? ` Mã lỗi: ${error.digest}` : ""}
      </p>
      <Button variant="outline" onClick={reset}>
        Thử lại
      </Button>
    </div>
  );
}
