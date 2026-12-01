export const STUDIO_STEPS = [
  { step: 1, label: "Chọn brief đã duyệt" },
  { step: 2, label: "Xác nhận yêu cầu" },
  { step: 3, label: "Chế độ & chi phí" },
  { step: 4, label: "Tạo / tải ảnh" },
  { step: 5, label: "So sánh & chỉnh sửa" },
  { step: 6, label: "Kiểm duyệt & phê duyệt" },
] as const;

export const JOB_STATUS_LABEL: Record<string, string> = {
  PENDING: "Đang chờ",
  RUNNING: "Đang chạy",
  SUCCEEDED: "Hoàn tất",
  PARTIALLY_SUCCEEDED: "Hoàn tất một phần",
  FAILED: "Lỗi",
  CANCELLED: "Đã dừng",
  UNKNOWN_PROVIDER_STATUS: "Kết quả chưa rõ",
};

export const ATTEMPT_STATUS_LABEL: Record<string, string> = {
  PENDING: "Chờ gửi",
  RUNNING: "Đang tạo",
  SUCCEEDED: "Thành công",
  FAILED: "Lỗi",
  CANCELLED: "Đã hủy (chưa gửi)",
  UNKNOWN_PROVIDER_STATUS: "Chưa rõ kết quả — cần đối soát",
  RECOVERY_PENDING: "Đã nhận ảnh — chờ khôi phục lưu trữ",
};

export const CANDIDATE_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Đang xem xét",
  SHORTLISTED: "Danh sách chọn",
  REJECTED: "Đã loại",
  ARCHIVED: "Đã lưu trữ",
  SELECTED_FOR_REVIEW: "Chờ kiểm duyệt",
};

export const VERSION_KIND_LABEL: Record<string, string> = {
  GENERATED: "Tạo bằng API",
  MANUAL_IMPORT: "Nhập thủ công",
  PROVIDER_EDIT: "Chỉnh sửa bằng API",
  MANUAL_REVISION: "Chỉnh sửa thủ công",
  TEXT_LAYER: "Lớp chữ chính xác",
  SIGNATURE: "Chữ ký HOMIES",
  CROP_PAD: "Cắt / thêm viền",
};

export const CHECK_STATUS_LABEL: Record<string, string> = { PASSED: "Đạt kiểm tra cơ bản", WARNING: "Có cảnh báo", FAILED: "Không đạt" };

export const TYPOGRAPHY_MODE_LABEL: Record<string, string> = {
  AI_TEXT: "A — Chữ nghệ thuật do AI vẽ (phải kiểm tra chữ thủ công)",
  TEXT_LAYER: "B — Lớp chữ chính xác (AI để trống vùng chữ, hệ thống vẽ chữ)",
};
