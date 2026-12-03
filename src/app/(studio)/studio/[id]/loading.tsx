import { PageSkeleton } from "@/components/ui/loading";

/** Streaming loading UI for this segment (the sidebar and layout stay rendered). */
export default function Loading() {
  return <PageSkeleton variant="detail" label="Đang tải Artwork Studio…" />;
}
