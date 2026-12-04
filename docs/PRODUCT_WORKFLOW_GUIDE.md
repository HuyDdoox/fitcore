# 📘 FITCORE (GYMPILOT v2.0) — DANH MỤC CHỨC NĂNG & WORKFLOW VẬN HÀNH TOÀN HỆ THỐNG

> Tài liệu mô tả toàn bộ bề mặt sản phẩm, ma trận quyền hạn **Khách vãng lai + 6 Vai trò**, **7 Luồng Nghiệp Vụ (Workflows) khép kín từ A–Z**, và **Lộ trình Thương mại hóa (SaaS / Nhượng quyền)**.

---

## 1. Kiến trúc Tổng thể Hệ thống

```mermaid
flowchart LR
  Guest[Khách vãng lai / SEO] --> Web[Next.js 14 App Router :3000]
  Member[6 Vai trò RBAC] --> Web
  Web -->|JWT Bearer + HttpOnly Cookie| Api[Express TypeScript API :5000]
  Bank[Ngân hàng / SePay / PayOS] -->|Webhook x-webhook-secret| Api
  Api -->|Prisma ORM 5.22| DB[(Supabase PostgreSQL)]
  Api -->|Append-only| Audit[(AuditLog)]
```

---

## 2. Danh mục Chức năng Theo Vai trò (Public + 6 Roles)

### 🌐 A. Khách vãng lai (Public Website — Chuyển đổi & Bán gói)
| Đường dẫn | Chức năng chính | API liên kết |
|---|---|---|
| `/` | Trang chủ 1-page Interactive Showcase (Slide tự động đồng bộ CMS Banner, chuyển đổi nhanh 4 không gian nổi bật & modal xem nhanh) | `GET /api/home` |
| `/spaces` | Trưng bày Không gian Studio toàn màn hình + địa chỉ & giờ mở cửa chi nhánh thật | `GET /api/home` |
| `/equipment` | Trưng bày Hệ thống Thiết bị Olympic & InBody toàn màn hình | Static + CTA `/memberships` |
| `/trainers` | Danh bạ 9 HLV PT 1:1 phân cấp giá theo buổi, 5 bộ lọc chuyên môn (`TĂNG CƠ`, `GIẢM MỠ`, `YOGA`, `BOXING`, `PHỤC HỒI`) & trang chi tiết `/trainers/[id]` | `GET /api/trainers`, `GET /api/trainers/:id` |
| `/memberships` | Bảng giá 7 gói hội viên lọc theo chu kỳ (`DROP_IN`, `WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, `SESSION_PACK`, `PT_PACK`) | `GET /api/plans`, `GET /api/branches` |
| `/community` | Cổng Cộng đồng gồm **Bài viết cẩm nang chính thức** (Hướng dẫn tập, Dinh dưỡng, Người mới, Động lực) & **Đánh giá xác thực** từ nhiều hội viên | `GET /api/posts`, `GET/POST /api/reviews` |
| `/checkout` | Chọn gói, chi nhánh, áp dụng Ví Voucher (công khai & độc quyền hội viên), tạo mã VietQR, báo đã chuyển khoản chờ lễ tân/ngân hàng xác nhận & in hóa đơn A4/K80 | `POST /api/vouchers/preview`, `POST /api/payments/checkout`, `POST /api/payments/:id/report-qr-scanned`, `GET /api/payments/:id/status` |
| `/login` | 3 chế độ liền mạch: **Đăng nhập**, **Đăng ký Hội viên mới** (tự tạo hồ sơ + thẻ QR), **Quên & Đặt lại mật khẩu** | `POST /api/auth/{login,register,forgot-password,reset-password,refresh-token,logout}` |

### 🏃 B. Hội viên (`MEMBER` — `member@gmail.com`)
| Đường dẫn | Chức năng chính |
|---|---|
| `/member` | Dashboard tổng quan: Trạng thái gói (`ACTIVE`), số ngày/buổi còn lại, lượt check-in, Voucher khả dụng, **Thẻ QR nhanh**, lịch lớp sắp tới và **Hộp thư Thông báo** (đánh dấu đã đọc) |
| `/member/profile` | Thẻ Hội viên QR phóng to, cập nhật hồ sơ cá nhân/ghi chú sức khỏe, **Đổi mật khẩu**, lịch sử check-in gần nhất |
| `/member/classes` | Xem lịch lớp theo bộ môn, đặt chỗ 1 chạm (tự động vào **Hàng chờ FIFO** nếu hết chỗ), xem lịch đã đặt & hủy miễn phí trước ≥ 4 tiếng |
| `/member/trainers` | Danh sách HLV thật kèm điểm đánh giá trung bình, **Đặt lịch PT 1:1** theo khung giờ & hủy lịch hẹn |
| `/member/progress` | Biểu đồ đường Recharts theo dõi cân nặng, % mỡ cơ thể, khối lượng cơ (đồng bộ trực tiếp số liệu InBody từ HLV) |
| `/member/vouchers` | **Ví Voucher** (`AVAILABLE / USED / EXPIRED`), nhập mã săn ưu đãi (`POST /api/vouchers/claim`), bấm dùng ngay chuyển sang `/checkout?voucherId=...` |
| `/member/billing` | Lịch sử hóa đơn, mã hóa đơn `INV-...`, trạng thái thanh toán (`PENDING / PAID / REFUNDED`) |

### 💪 C. Huấn luyện viên (`TRAINER` — `trainer@gmail.com`)
| Đường dẫn | Chức năng chính |
|---|---|
| `/trainer` | Tổng quan ca dạy hôm nay, yêu cầu PT 1:1 chờ duyệt (`PENDING`), tổng số học viên đang kèm |
| `/trainer/classes` | Danh sách lớp được phân công, mở bảng **Điểm danh học viên** (`ATTENDED` / `NO_SHOW`) — chặn 403 nếu điểm danh lớp HLV khác |
| `/trainer/pt-bookings` | Xác nhận (`CONFIRMED`), hoàn thành (`COMPLETED`) hoặc hủy (`CANCELLED`) lịch PT 1:1 — tự động đẩy Thông báo sang Member Portal |
| `/trainer/clients` | Danh sách học viên đang phụ trách, ghi nhận số đo **InBody / Tiến độ tập** đẩy thẳng lên biểu đồ của Hội viên |
| `/trainer/profile` | Cập nhật chuyên môn, tiểu sử HLV và xem điểm đánh giá cộng đồng từ học viên |

### 🛎️ D. Lễ tân (`RECEPTIONIST` — `reception@gmail.com`)
| Đường dẫn | Chức năng chính |
|---|---|
| `/admin/reception` | **Quầy Check-in & POS tích hợp:** Quét/nhập mã QR hoặc Check-in Thủ công (chặn gói hết hạn `422`, chặn trùng 30 phút `409`, tự trừ buổi gói `SESSION_PACK`), **Bán gói POS thu tiền mặt kích hoạt ngay (`autoConfirmCash`)**, đặt lớp hộ khách |
| `/admin/members` | Tạo hội viên mới, **Import CSV hàng loạt 3 bước**, chỉnh sửa hồ sơ, xem **Hồ sơ 360°** (QR + gói + hóa đơn + check-in) & **Tặng Voucher tại quầy** (ẩn nút Xóa/Đóng băng) |
| `/admin/payments` | Xác nhận thu tiền hóa đơn `PENDING` (tiền mặt/chuyển khoản), kiểm tra nhật ký QR check-in (ẩn nút Hoàn tiền `403`) |

### 💰 E. Kế toán (`ACCOUNTANT` — `accountant@gmail.com`)
| Đường dẫn | Chức năng chính |
|---|---|
| `/admin/finance` | **Trung tâm Tài chính & Kiểm toán:** KPI Gross / Discount / Refunded / **Net Revenue** / Pending, biểu đồ dòng tiền theo ngày & phương thức, bảng hoàn tiền, **Xuất báo cáo Excel CSV (UTF-8 BOM)**, tra cứu **Nhật ký kiểm toán tài chính (`AuditLog`)** |
| `/admin/payments` | Đối soát toàn bộ hóa đơn, lọc trạng thái/phương thức, xử lý **Hoàn tiền (`PAID → REFUNDED`)** bắt buộc nhập lý do & tự động ghi `AuditLog` |
| `/admin/vouchers` | Đối soát hiệu quả sử dụng Voucher toàn hệ thống (chế độ chỉ đọc — ẩn nút Tạo/Phát hành) |
| `/admin` | Xem báo cáo tổng quan điều hành & cơ cấu gói tập |

### 🏢 F. Quản lý Chi nhánh (`BRANCH_MANAGER` — `manager@gmail.com`) & Tổng quản trị (`SUPER_ADMIN` — `admin@gmail.com`)
| Đường dẫn | `BRANCH_MANAGER` (Phạm vi chi nhánh được gán) | `SUPER_ADMIN` (Toàn chuỗi) |
|---|---|---|
| `/admin` | KPI & biểu đồ gói tập theo chi nhánh mình phụ trách | Toàn bộ chi nhánh + **Branch Switcher (`ALL` hoặc từng cơ sở)** |
| `/admin/branches` | Cập nhật thông tin, hotline, giờ mở cửa chi nhánh mình (chặn đổi trạng thái `403`) | **Tạo chi nhánh mới**, sửa thông tin, **Lưu trữ (`INACTIVE`) / Kích hoạt lại (`ACTIVE`)** |
| `/admin/staff` | Tạo/sửa/khóa chỉ `RECEPTIONIST` & `TRAINER` thuộc chi nhánh mình (chặn leo thang quyền `403`) | Toàn quyền tạo/phân công mọi vai trò (`SUPER_ADMIN`, `BRANCH_MANAGER`, `ACCOUNTANT`, `RECEPTIONIST`, `TRAINER`) |
| `/admin/plans` | Tạo/sửa/tạm ngưng gói tập | Toàn quyền quản lý danh mục gói tập toàn chuỗi |
| `/admin/classes` | Tạo môn học mới, xếp lịch ca dạy, phân công HLV, **Hủy buổi học** (tự động gửi thông báo cho học viên đã đặt) | Toàn quyền mọi chi nhánh |
| `/admin/members` | Full quyền + **Đóng băng (`FROZEN`) / Mở lại (`ACTIVE`) / Hủy (`CANCELLED`) gói hội viên** có lý do & AuditLog + Import CSV | Toàn quyền mọi chi nhánh |
| `/admin/vouchers` | Tạo mã Voucher mới & phát hành trực tiếp vào ví Hội viên | Toàn quyền |
| `/admin/banners` | Quản trị CMS Banner Trang chủ (thứ tự, ảnh, tiêu đề, nguồn dữ liệu động) | Toàn quyền |
| `/admin/reviews` | Kiểm duyệt đánh giá hội viên: **Ẩn/Hiện** & **Ghim nổi bật Trang chủ** | Toàn quyền |

---

## 3. 7 Luồng Nghiệp Vụ (Workflows) Khép Kín từ A–Z

### Workflow 1: Mua Gói Online + Ví Voucher + VietQR Tự động
```mermaid
flowchart LR
  A[Chọn gói /memberships] --> B[/checkout: Chọn Chi nhánh & 1 Voucher]
  B --> C[Preview giảm giá Backend]
  C --> D[Tạo đơn PENDING_PAYMENT + Invoice INV-xxx]
  D -->|VietQR| E[Quét QR chuyển khoản]
  E --> F[Webhook xác thực x-webhook-secret]
  D -->|Tiền mặt tại quầy| G[Lễ tân bấm Xác nhận PAID]
  F --> H[Transaction Atomic: Payment=PAID + Membership=ACTIVE + Voucher=USED]
  G --> H
```
- **Luật bảo vệ:** Chống đặt trùng bằng `idempotencyKey`; không cho cộng dồn >1 voucher; thanh toán thất bại (`FAILED`) **giữ nguyên Voucher `AVAILABLE`**; chỉ khi `PAID` mới chốt `VoucherRedemption`.

### Workflow 2: Check-in Cửa Tập (QR & Thủ công)
1. Hội viên mở thẻ QR tại `/member` hoặc `/member/profile`.
2. Lễ tân quét mã QR (hoặc chọn Check-in Thủ công) tại `/admin/reception`.
3. Backend kiểm tra tuần tự: Tài khoản hợp lệ → Có gói `ACTIVE` thuộc chi nhánh → Không trùng check-in trong **30 phút gần nhất (`409`)** → Nếu là `SESSION_PACK` phải còn `sessionsLeft > 0` (`422`).
4. Thành công: Lưu `CheckIn`, trừ 1 buổi (nếu gói buổi), trả Banner xanh hiển thị số ngày/buổi còn lại.

### Workflow 3: Bán Gói Trực Tiếp Tại Quầy (Counter POS)
1. Khách mới đến phòng tập → Lễ tân tạo nhanh hồ sơ tại `/admin/members` (hoặc Import CSV cho nhóm công ty).
2. Lễ tân mở `/admin/reception` → chọn Hội viên, chọn Gói, chọn Tiền mặt + bật **Xác nhận thu tiền & kích hoạt ngay** (`autoConfirmCash: true`).
3. Hệ thống tạo Hóa đơn `PAID` + Gói `ACTIVE` trong 1 thao tác duy nhất → Khách check-in vào tập ngay sau 5 giây.

### Workflow 4: Lớp Nhóm, Hàng Chờ FIFO & Hủy Lớp Có Thông Báo
1. Manager xếp lịch ca dạy tại `/admin/classes` (chọn Môn học, Phòng, HLV, Khung giờ, Sĩ số).
2. Hội viên đặt chỗ tại `/member/classes`: còn chỗ → `BOOKED`; hết chỗ → tự động vào `WAITLISTED` có số thứ tự FIFO.
3. Hội viên hủy lớp trước ≥ 4 tiếng → trạng thái `CANCELLED` và **người đầu hàng chờ tự động được đẩy lên `BOOKED`** (hủy < 4 tiếng bị chặn `422`).
4. HLV điểm danh `ATTENDED`/`NO_SHOW` tại `/trainer/classes`; nếu Manager hủy ca dạy → tất cả học viên đã đặt tự động nhận `Notification`.

### Workflow 5: Đồng Bộ 2 Chiều Hội Viên ↔ HLV (PT 1:1 & InBody)
1. Hội viên chọn HLV & đặt khung giờ PT 1:1 tại `/member/trainers` (`PENDING`).
2. HLV nhận lịch tại `/trainer/pt-bookings` → bấm **Xác nhận (`CONFIRMED`)** → Hội viên nhận Thông báo ngay tại `/member`.
3. Sau buổi tập, HLV bấm **Hoàn thành (`COMPLETED`)** và vào `/trainer/clients` nhập số đo InBody (cân nặng, % mỡ, cơ xương) → Biểu đồ `/member/progress` của Hội viên cập nhật tức thì.

### Workflow 6: Kế Toán Đối Soát, Hoàn Tiền & Nhật Ký Kiểm Toán Bất Biến
1. Kế toán mở `/admin/finance`, lọc theo chi nhánh/ngày/phương thức để xem **Doanh thu Ròng (Net = Gross - Refund)** và xuất file `.csv` chuẩn UTF-8 BOM mở trực tiếp trên Excel.
2. Khi cần hoàn tiền, Kế toán vào `/admin/payments` → bấm **Hoàn tiền** trên hóa đơn `PAID` → nhập lý do bắt buộc → lưu bản ghi `Refund` + chuyển hóa đơn sang `REFUNDED`.
3. Mọi thao tác nhạy cảm (`PAYMENT_REFUNDED`, `SUBSCRIPTION_FROZEN/UNFROZEN/CANCELLED`, `STAFF_CREATED`, `BRANCH_STATUS_CHANGE_DENIED`) đều ghi vào `AuditLog` **chỉ ghi thêm (append-only)**, không có API sửa/xóa.

### Workflow 7: Quản Trị Đa Chi Nhánh & Phân Quyền 2 Tầng
- `SUPER_ADMIN`: Chọn `Tất cả chi nhánh` hoặc từng cơ sở trên Sidebar; tạo chi nhánh mới, lưu trữ/kích hoạt chi nhánh; cấp tài khoản mọi vai trò.
- `BRANCH_MANAGER`: Sidebar tự động khóa về chi nhánh được phân công; chỉ được sửa thông tin/giờ mở cửa chi nhánh mình; chỉ được tạo/sửa `RECEPTIONIST` & `TRAINER` trong phạm vi chi nhánh (cố tạo `SUPER_ADMIN` hoặc gán chi nhánh khác bị chặn `403` + ghi `AuditLog DENIED`).

---

## 4. Hướng dẫn Cắm SePay Thật (`my.sepay.vn`), Email SMTP & Zalo ZNS Trong 2 Phút

1. **Cấu hình Tài khoản Nhận tiền VietQR & SePay:**
   - Đăng nhập `superadmin@gym.vn` → vào **`/admin/integrations`** (`Cổng SePay & Email/ZNS`).
   - Chọn **Ngân hàng SePay** (MBBank, Vietcombank, ACB, Techcombank...), điền **Số tài khoản thật**, **Tên chủ tài khoản**, và đặt **SePay Webhook API Key** → bấm **Lưu toàn bộ cấu hình**.
   - Trên **`my.sepay.vn` → Tích hợp Webhooks → Thêm Webhook**:
     - URL Webhook: `<API_DOMAIN>/api/payments/webhook/sepay`
     - Chứng thực: **API Key** (nhập trùng với `SePay Webhook API Key` ở trên — SePay sẽ gửi `Authorization: Apikey <key>`).
     - Sự kiện: **Chỉ tiền vào (`in`)**.
   - Trên **`my.sepay.vn` → Cấu hình công ty → Nhận diện mã thanh toán**: Tiền tố **`INV`** (hệ thống tự sinh nội dung chuyển khoản chuẩn không dấu gạch `INVxxxxxxXX` và tự đối chiếu dù ngân hàng bỏ ký tự đặc biệt).
2. **Bật Email Tự động thật (Gmail App Password hoặc Resend):**
   - Trong Card B của `/admin/integrations`, nhập Gmail (`SMTP User`) + **App Password 16 ký tự** của Google (hoặc dán `RESEND_API_KEY`) → bấm **Lưu** → bấm **Gửi Email Thử** để xác nhận trạng thái **`SENT`** trong Nhật ký Giao vận.
3. **Bật Zalo OA ZNS thật:**
   - Trong Card C của `/admin/integrations`, bật checkbox kích hoạt, dán **Zalo OA Access Token** và 3 **Template ID** (Biên lai / Lịch tập / Nhắc gia hạn) → hệ thống tự chuẩn hóa SĐT `09... → 849...` khi gửi.

---

## 5. Lộ Trình Nâng Cấp Thương Mại (Để Bán SaaS / Nhượng Quyền Cho Chủ Phòng Gym)

Hiện tại sản phẩm đã **chạy thật, bán gói thật và vận hành trọn vẹn 6 vai trò** cho một chuỗi phòng Gym thực tế. Nếu anh muốn đóng gói bán **SaaS nhiều khách hàng (Multi-tenant)** hoặc nâng tầm giá bán, các tính năng nên cân nhắc tiếp theo:

1. **Cổng Thanh toán & Email/Zalo Tự động Thật (Production Integrations):**
   - Nối trực tiếp API **SePay / PayOS** (đã có sẵn `/api/payments/webhook`), gửi Email/Zalo ZNS tự động khi cấp mã Reset Password, xuất hóa đơn, nhắc sắp hết hạn gói tập (3–7 ngày).
2. **Quản lý Cơ sở vật chất & Bảo trì Thiết bị (`COM-012`):**
   - Theo dõi danh mục máy tập theo chi nhánh, lịch bảo trì định kỳ, báo hỏng thiết bị từ HLV/Lễ tân.
3. **Bán Gói PT Riêng & Tính Hoa Hồng HLV (Payroll / Commission):**
   - Tách riêng gói buổi PT 1:1, tự động cộng buổi hoàn thành (`COMPLETED`) thành bảng tính hoa hồng cuối tháng cho Kế toán duyệt lương HLV.
4. **Hợp đồng Điện tử, Hóa đơn PDF & Tự động Đóng băng (`ADV-002`):**
   - Xuất biên lai/hợp đồng hội viên PDF có chữ ký số; cho hội viên gửi yêu cầu bảo lưu gói tập ngay trên Member Portal để Quản lý duyệt 1 chạm.
5. **Tích hợp Cổng Từ / Máy Quét Barcode & Ứng dụng PWA:**
   - Cài đặt PWA trên điện thoại (Add to Home Screen) cho Hội viên quẹt mã QR nhanh không cần tải App Store, và kết nối đầu đọc QR USB tại quầy Lễ tân.
