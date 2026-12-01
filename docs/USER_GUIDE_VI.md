# Hướng dẫn sử dụng HOMIES AI Design Studio V1.0

## 1. Đăng nhập và vai trò

- Không có đăng ký công khai. Quản trị cấp tài khoản: Supabase Dashboard → Authentication → Invite user, rồi
  `pnpm supabase:add-member <email> --role FOUNDER|EDITOR|VIEWER`. Không có mật khẩu mặc định; đổi mật khẩu:
  `pnpm supabase:set-password <email>` (gõ ẩn).
- **Nhà sáng lập (FOUNDER):** toàn quyền: kiến thức, cài đặt, đánh giá, phê duyệt, xuất bàn giao.
- **Thiết kế / nhân viên (EDITOR):** tạo dự án, tạo / tải ảnh, yêu cầu chỉnh sửa, chuyển kiểm duyệt.
- **Chỉ xem (VIEWER):** xem; không ghi, không dùng ngân sách AI, không phê duyệt, không xuất.

## 2. Quy trình

1. **Bộ nhớ HOMIES:** tải ảnh gốc tham chiếu (Golden Reference), ghi đánh giá và kinh nghiệm thương mại, duyệt quy tắc.
2. **Phát triển ý tưởng:** tạo dự án (đơn / combo 2 / combo 3), xem kiến thức được truy xuất, tạo ý tưởng (Mock / Thủ
   công / OpenAI / Gemini), chọn ý tưởng, tạo và **duyệt Master Design Brief**, tạo prompt.
3. **Artwork Studio:** bước 2 xác nhận yêu cầu → bước 3 chọn chế độ và xem chi phí → bước 4 tạo ảnh hoặc tải ảnh từ
   ChatGPT / Gemini → bước 5 so sánh, thêm lớp chữ chính xác, chữ ký HOMIES, cắt / thêm viền, chỉnh sửa → bước 6
   **Kiểm duyệt & phê duyệt**: kiểm tra kỹ thuật, kiểm tra bằng mắt (chữ, chữ ký, lỗi), AI đánh giá (tùy chọn), đánh giá
   độc lập của nhà sáng lập, **Duyệt Master Artwork**.
4. **Kho Artwork:** tìm theo dòng sản phẩm / bộ sưu tập / thẻ / điểm / ngày; mở chi tiết; tải bản gốc; đối chiếu
   thông số nhà in; xuất gói bàn giao bộ sưu tập (ZIP hoặc manifest + từng tệp).
5. **Cài đặt:** ngân sách AI tháng (dùng chung), mục tiêu chất lượng, nhà cung cấp AI (model, giá), kiểm duyệt, rubric,
   thông số nhà in, giới hạn ZIP, trạng thái vận hành.

## 2b. Phân tích DNA tham chiếu (V1.0.1)

1. **Thêm tham chiếu:** chọn ảnh → chọn chế độ (Thủ công, OpenAI, Gemini; MOCK chỉ để thử) → **AI phân tích và điền
   thông tin**. Các ô đang trống được điền gợi ý; bạn sửa tuỳ ý (phân loại luôn do bạn chọn) rồi bấm **Lưu tham chiếu**.
2. **Tham chiếu đã có:** mở chi tiết → mục *Phân tích DNA* → phân tích (hoặc **Phân tích lại ảnh**, có tính phí lại) →
   bảng **So sánh thông tin cũ và mới** → tích các trường muốn thay → tích xác nhận → **Áp dụng các đề xuất đã chọn**.
   Mặc định chỉ chọn sẵn các ô đang trống; giá trị bạn đã nhập được giữ nguyên.
3. **Nhiều ảnh:** Thư viện tham chiếu → **Phân tích DNA nhiều ảnh** → chọn ảnh → ước tính tổng chi phí → tích đồng ý →
   chạy lần lượt; có thể huỷ các ảnh còn lại. Phải giữ trang mở trong lúc chạy.
4. **Thủ công (không tốn phí API):** Xuất prompt → dán vào ChatGPT / Gemini **kèm chính ảnh đó** → dán JSON trả về →
   tích xác nhận đã đính kèm ảnh → Nhập kết quả JSON.

Lưu ý: chữ AI đọc được trong ảnh chưa chắc đúng, hãy kiểm tra từng ký tự. Phần “Commercial DNA” chỉ là giả thuyết, không
phải dữ liệu bán hàng. Phân tích không bao giờ đổi điểm / nhận xét của nhà sáng lập, Golden Reference, quy tắc hay ảnh gốc.

## 3. Nguyên tắc cần nhớ

- Không phiên bản nào bị ghi đè; mỗi chỉnh sửa là phiên bản mới và phải kiểm duyệt lại.
- AI không bao giờ tự phê duyệt; chữ tiếng Việt luôn phải được kiểm tra bằng mắt.
- Gói bộ sưu tập chỉ xuất được khi đủ tất cả artwork đã phê duyệt.
- “Đạt QC số” không có nghĩa là sẵn sàng in; chỉ “Mẫu in thử đã duyệt” là đã kiểm tra in thực tế.
- Có phí chỉ khi bạn tích xác nhận chi phí; Thủ công và Mock không tốn phí API.

## 4. Khi gặp lỗi

| Thông báo | Cách xử lý |
|---|---|
| “Không kết nối được máy chủ đăng nhập” | mở `/api/health`; kiểm tra biến môi trường trên máy chủ; dự án Supabase Free bị tạm dừng sau 7 ngày không dùng → Resume trong Dashboard |
| “Không đủ dung lượng lưu trữ” | xem Cài đặt → Lưu trữ; sao lưu rồi lưu trữ ngoài các phương án đã loại (không xóa tự động) |
| “Kết quả chưa rõ: có thể đã bị tính phí” | không gửi lại; đối soát trong bảng điều khiển của nhà cung cấp, rồi ghi nhận ở bước 4 |
| “Vượt ngân sách AI” | chờ tháng mới hoặc tăng ngân sách trong Cài đặt (nhà sáng lập) |
| “Gói … vượt giới hạn tải ZIP” | tải manifest.json rồi tải từng tệp, đối chiếu SHA-256 |
| Phiên đăng nhập hết hạn | đăng nhập lại; dữ liệu đã lưu không mất |
