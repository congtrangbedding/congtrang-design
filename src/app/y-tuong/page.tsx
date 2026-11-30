import { NotImplemented } from "@/components/not-implemented";

export const metadata = { title: "Phát triển ý tưởng" };

export default function Page() {
  return (
    <NotImplemented
      title="Phát triển ý tưởng"
      phase="02"
      phaseName="AI Creative Director"
      scope={[
        "Chọn dòng sản phẩm, chủ đề, chữ tiếng Việt chính xác, loại sản phẩm",
        "Truy xuất tham chiếu và quy tắc chuyên gia liên quan",
        "Phát triển ý tưởng, Master Design Brief và prompt tạo ảnh",
        "Đề xuất quy tắc từ phản hồi (cần nhà sáng lập phê duyệt)",
      ]}
    />
  );
}
