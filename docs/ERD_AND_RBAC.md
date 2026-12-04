# Thiết Kế Cơ Sở Dữ Liệu (ERD) & Phân Quyền 6 Vai Trò (RBAC) — FitCore

> **Phiên bản:** Production Cloud v2.6 (Đồng bộ 100% với `apps/api/src/prisma/schema.prisma` trên **Supabase PostgreSQL `ap-southeast-1`**, API **Render** và Web **Vercel**)

---

## 1. Sơ Đồ Thực Thể Liên Kết (ERD)

```mermaid
erDiagram
    Branch ||--o{ UserBranchRole : scopes
    User ||--o{ UserBranchRole : has_grants
    User ||--o| Member : member_profile
    User ||--o| Trainer : trainer_profile

    Branch ||--o{ Member : home_branch
    Branch ||--o{ Trainer : assigned_branch
    Branch ||--o{ Plan : offers
    Branch ||--o{ GymClass : hosts
    Branch ||--o{ CheckIn : records
    Branch ||--o{ Payment : settles

    Member ||--o{ Membership : subscribes
    Plan ||--o{ Membership : defines
    Membership ||--o{ SubscriptionEvent : history
    Membership ||--o{ Payment : billed_by
    Payment ||--o{ Refund : reversed_by

    Promotion ||--o{ Voucher : issues
    Voucher ||--o{ MemberVoucher : assigned_to
    Member ||--o{ MemberVoucher : holds
    MemberVoucher ||--o| VoucherRedemption : consumed_in
    Payment ||--o| VoucherRedemption : applies

    ClassCategory ||--o{ GymClass : categorizes
    GymClass ||--o{ ClassSession : schedules
    Trainer ||--o{ ClassSession : instructs
    ClassSession ||--o{ Booking : receives
    Member ||--o{ Booking : books

    Member ||--o{ PtBooking : books_1on1
    Trainer ||--o{ PtBooking : coaches_1on1
    Member ||--o{ WorkoutPlan : follows
    Trainer ||--o{ WorkoutPlan : prescribes

    Member ||--o{ Review : writes
    Trainer ||--o{ Review : receives_rating
    User ||--o{ Notification : receives
    User ||--o{ AuditLog : performs
```

---

## 2. Từ Điển Các Bảng Dữ Liệu Chính & Quy Ước Production

> **Quy ước chuẩn hóa dữ liệu & vận hành thực tế:**
> - **Khóa chính:** `cuid()` (`String @id @default(cuid())`).
> - **Tiền tệ & Múi giờ:** Lưu số nguyên `Int` (VNĐ, `>= 0`); toàn bộ kiểm tra giờ làm việc HLV & thông báo quy đổi theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`, `UTC+7`).
> - **Xóa mềm (Soft Delete):** Không xóa cứng dữ liệu nghiệp vụ/tài chính; áp dụng `deletedAt` (`User`, `Member`, `Trainer`, `Plan`, `GymClass`, `Voucher`, `HomeBanner`, `CommunityPost`) hoặc trạng thái (`INACTIVE` / `CANCELLED` / `REFUNDED`) và `onDelete: Restrict`.
> - **Dữ liệu Production đang vận hành:** **1 chi nhánh hoạt động** (`Q1-MAIN`, chi nhánh `Q7-PMH` ở trạng thái lưu trữ `INACTIVE`), **9 HLV PT 1:1** ảnh Studio `4:3`, **7 gói tập**, **6 lớp nhóm**, **6 bài viết cộng đồng** và **24 tài khoản** đồng bộ mật khẩu demo `12345678` (`admin@gmail.com`, `manager@gmail.com`, `reception@gmail.com`, `accountant@gmail.com`, `trainer@gmail.com`, `member@gmail.com`).
> - **Xác thực Cross-Domain:** Frontend quản lý phiên qua **React `AuthContext` (`createContext` / `useContext`)**, backend cấp JWT + Refresh Cookie `HttpOnly; SameSite=None; Secure` kết hợp dự phòng Refresh Token cho trình duyệt chặn third-party cookie.

| Nhóm | Bảng dữ liệu | Trường khóa & nghiệp vụ trọng tâm |
|---|---|---|
| **A. Định danh & Phân quyền** | `Branch`, `User`, `UserBranchRole`, `Member`, `Trainer` | `Branch.code` (`Q1-MAIN`), `User.role` (6 vai trò), `Member.qrToken` (QR động 60s), `Trainer.pricePerSession` (`400.000₫–650.000₫`), `workStartHour/EndHour`, `offDays` |
| **B. Gói tập & Hội viên** | `Plan`, `Membership`, `SubscriptionEvent`, `WorkoutPlan` | `PlanType` (`DROP_IN`, `WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, `SESSION_PACK`, `PT_PACK`), `priceSnapshot`, `sessionsLeft`, giáo án tập luyện |
| **C. Thanh toán & Khuyến mãi** | `Payment`, `Refund`, `Promotion`, `Voucher`, `MemberVoucher`, `VoucherRedemption` | `invoiceCode` (`INV-...`), `idempotencyKey`, `VoucherVisibility` (`PUBLIC` / `MEMBER_ONLY`), khấu trừ voucher theo giao dịch atomic |
| **D. Lớp học, PT & Điểm danh** | `ClassCategory`, `GymClass`, `ClassSession`, `Booking`, `PtBooking`, `CheckIn` | `bookedCount/capacity`, hàng chờ `WAITLISTED` FIFO, hủy lớp trước 4h, tự động trừ buổi PT khi HLV xác nhận `COMPLETED` |
| **E. Cộng đồng, CMS & Vận hành** | `HomeBanner`, `Review`, `CommunityPost`, `Notification`, `AuditLog`, `SystemSetting`, `MessageDelivery` | `Review.status` (`PENDING` → `PUBLISHED`/`HIDDEN`), `CommunityPost.category` (`WORKOUT_GUIDE`, `NUTRITION`, `BEGINNER`, `MOTIVATION`), nhật ký kiểm toán append-only |

---

## 3. Ma Trận Phân Quyền 6 Vai Trò (RBAC)

- **`G`**: Toàn hệ thống đa chi nhánh • **`B`**: Chi nhánh được gán (`Q1-MAIN`) • **`A`**: Lớp/học viên được phân công • **`O`**: Dữ liệu cá nhân • **`P`**: Dữ liệu công khai • **`—`**: Từ chối (`403 Forbidden`)

| Module / Chức năng | `SUPER_ADMIN` | `BRANCH_MANAGER` | `RECEPTIONIST` | `ACCOUNTANT` | `TRAINER` | `MEMBER` | `GUEST` |
|---|---|---|---|---|---|---|---|
| **Chi nhánh (Xem / Tạo & Lưu trữ)** | G / G | B / — | B / — | B / — | B / — | P / — | P / — |
| **Nhân sự (Quản lý cấp cao / Lễ tân & HLV)** | G / G | — / B | — / — | — / — | — / — | — / — | — / — |
| **Hội viên & Import CSV** | G | B | B | B (xem bill) | A (học viên) | O (hồ sơ riêng) | — |
| **Gói tập (`Plan`) & Quản trị giá** | G | B | B (xem) | B (xem) | B (xem) | P | P |
| **Thanh toán VietQR / Xác nhận `PAID` / In hóa đơn** | G | B | B | B | — | O (tạo & xem) | — |
| **Hoàn tiền (`Refund`) & Báo cáo Tài chính CSV** | G | — / B | — | G/B | — (xem hoa hồng cá nhân) | — | — |
| **Khuyến mãi & Ví Voucher** | G | B | B (xem) | B (xem) | — | O (săn & áp dụng) | — |
| **Lớp nhóm, Lịch học & Đặt chỗ FIFO** | G | B | B | — | A (điểm danh) | O (đặt/hủy) | P |
| **Quầy Check-in QR & Thủ công** | G | B | B | — | — | O (thẻ QR) | — |
| **PT 1:1, Giáo án tập & Đo InBody** | G | B | — | — | A (duyệt/dạy) | O (đặt & xem) | — |
| **Cổng Cộng đồng (Bài viết & Duyệt Đánh giá)** | G | B (tạo/duyệt) | — | — | — | P (xem & đánh giá) | P (xem) |
| **Cấu hình Tích hợp SePay/SMTP/ZNS & AuditLog** | G | B (Audit) | — | B (Audit) | — | — | — |
