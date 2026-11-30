import { NotImplemented } from "@/components/not-implemented";

export const metadata = { title: "Artwork Studio" };

export default function Page() {
  return (
    <NotImplemented
      title="Artwork Studio"
      phase="03–04"
      phaseName="Premium Artwork Engine · Quality Control & Approval"
      scope={[
        "Chế độ MANUAL / SINGLE / PREMIUM (OpenAI, Gemini)",
        "So sánh ứng viên, lịch sử phiên bản, giới hạn ngân sách",
        "Đánh giá AI độc lập, đánh giá nhà sáng lập, kiểm soát chất lượng 5 lớp",
        "Phê duyệt cuối cùng bởi con người",
      ]}
    />
  );
}
