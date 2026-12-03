"use client";

import Link from "next/link";
import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/loading";

/** Route error recovery inside the studio layout: the sidebar stays usable, the route progress is stopped. */
export default function StudioError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    window.dispatchEvent(new Event("homies:navigation-error"));
  }, [error]);
  return (
    <ErrorState
      title="Không tải được trang này"
      description={
        <>
          Dữ liệu chưa bị thay đổi. Thử tải lại; nếu vẫn lỗi, kiểm tra kết nối hoặc mở <code>/api/health</code>.{error.digest ? ` Mã lỗi: ${error.digest}` : ""}
        </>
      }
      onRetry={reset}
      retryLabel="Tải lại trang"
      action={
        <Link href="/" className={buttonVariants({ variant: "ghost" })}>
          Về Tổng quan
        </Link>
      }
    />
  );
}
