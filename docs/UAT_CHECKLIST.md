# Kiểm thử chấp nhận (UAT) — V1.0

Thực hiện trên môi trường production (SUPPER-APP) với **ảnh và đánh giá thật**. Không dùng dữ liệu Mock cho kết luận
chất lượng. Đánh dấu ✅ / ❌ và ghi chú.

## A. Nhà sáng lập làm được

| # | Việc | Kết quả |
|---|---|---|
| 1 | Tải ảnh gốc thật cho HM-GOLDEN-SEASONAL-001 (Bộ nhớ HOMIES) | |
| 2 | Ghi đánh giá / kinh nghiệm thương mại cho một tham chiếu mới | |
| 3 | Tạo dự án mới, xem kiến thức truy xuất, tạo ý tưởng (Thủ công hoặc AI) | |
| 4 | Duyệt Master Design Brief | |
| 5 | Tạo ảnh (API, có xác nhận chi phí) hoặc tải ảnh từ ChatGPT / Gemini | |
| 6 | So sánh phương án (ẩn danh), thêm lớp chữ / chữ ký nếu cần | |
| 7 | Chạy kiểm tra kỹ thuật, kiểm tra bằng mắt | |
| 8 | Yêu cầu chỉnh sửa, so sánh trước / sau | |
| 9 | Đánh giá độc lập (ẩn điểm AI) | |
| 10 | Phê duyệt đúng phiên bản | |
| 11 | Tìm artwork trong Kho Artwork (lọc theo dòng sản phẩm, tìm theo chữ) | |
| 12 | Tải bản gốc; `sha256sum` khớp SHA-256 hiển thị | |
| 13 | Xuất gói một combo đã đủ artwork; mở manifest.json và README.md | |
| 14 | Tài khoản VIEWER không phê duyệt / không tạo ảnh được | |
| 15 | (V1.0.1) Thêm tham chiếu: AI / Thủ công phân tích DNA, ô trống được điền, sửa được, lưu | |
| 16 | (V1.0.1) Tham chiếu có sẵn: so sánh cũ / mới, áp dụng từng trường; điểm NSL và Golden không đổi | |
| 17 | (V1.0.1) Một lần phân tích AI thật: chi phí ghi nhận khớp bảng điều khiển nhà cung cấp | |

## B. Thẩm định ban đầu với 10 dự án thật

Không phải bằng chứng thống kê; mục tiêu là đánh giá quy trình. Ghi cho mỗi dự án:

| Dự án | Dòng SP | Nhà cung cấp ảnh | Số lần chỉnh sửa | Lỗi kỹ thuật lần đầu (có/không) | Điểm thẩm mỹ NSL | Điểm thương mại NSL | Phê duyệt (có/không) | Chi phí AI thực tế (VND) | Nhà cung cấp ưa thích |
|---|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | | |
| … | | | | | | | | | |
| 10 | | | | | | | | | |

Tổng hợp (lấy từ Tổng quan, không tự tính tay): tỉ lệ lỗi lần đầu, tỉ lệ phê duyệt, điểm trung bình, chi phí trung
bình / artwork đã duyệt, độ khớp AI ↔ nhà sáng lập (cần ≥ 5 cặp). Mục tiêu 95–100 điểm **chưa được coi là đạt** cho đến
khi có đánh giá thật của nhà sáng lập.

## C. Chấp nhận

- [ ] MANUAL_PRODUCTION_READY: mục A1–A14 đạt trên production (Thủ công).
- [ ] AI_PRODUCTION_READY: thêm 1 lần tạo ảnh + 1 lần đánh giá thật mỗi nhà cung cấp, chi phí khớp bảng điều khiển.
- [ ] BUSINESS_VALIDATED: nhà sáng lập chấp nhận quy trình sau 10 dự án.
