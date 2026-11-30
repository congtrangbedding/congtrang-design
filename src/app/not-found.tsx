import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-4 py-16">
      <h1 className="text-2xl font-semibold">Không tìm thấy trang</h1>
      <p className="text-sm text-muted-foreground">Nội dung bạn tìm không tồn tại hoặc đã bị di chuyển.</p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        Về Tổng quan
      </Link>
    </div>
  );
}
