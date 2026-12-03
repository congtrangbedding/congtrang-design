import { PageSkeleton } from "@/components/ui/loading";

/** Streaming loading UI for this segment (the sidebar and layout stay rendered). */
export default function Loading() {
  return <PageSkeleton variant="table" label="Đang tải danh sách phân tích…" />;
}
