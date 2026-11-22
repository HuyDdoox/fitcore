# UI/UX Specification & Information Architecture — Gym (Task 05)

> **Status:** Approved (Task 05 + `ADR-011` FITCORE Swiss Architectural `0px`). Reference designs saved in `docs/design/01_design_system.jpg` → `12_admin_vouchers.jpg`.
> **Stack (`ADR-009`):** Next.js (App Router) + TypeScript + Tailwind CSS + `shadcn/ui` + `lucide-react` + `Recharts` + React Hook Form + Zod + TanStack Query + Zustand.
> **Visual Direction (`ADR-011`):** **FITCORE Swiss Architectural (`border-radius: 0px` / `--radius: 0rem` / `rounded-none` everywhere)** — Obsidian `#0A0A0A`, Graphite `#161616`, Ember Orange `#FF5500`, Alabaster `#F5F5F7`, Pure White `#FFFFFF`, Hairlines `#262626`/`#E4E4E7`, Font **`Plus Jakarta Sans`**. Zero Loyalty Points (`ADR-004`).

---

## 1. Design Tokens & Component Primitives (`ADR-011` — 0px Swiss Architectural)

| Token | Value | Usage |
|---|---|---|
| `--radius` | `0rem` (`0px` EVERYWHERE) | Strictly `rounded-none` on buttons, cards, inputs, tables, badges, modals, chart bars, avatars, tabs |
| `--bg-obsidian` | `#0A0A0A` | Public Website background, Member & Admin fixed dark sidebar |
| `--surface-graphite` | `#161616` | Dark cards, dark hover states, active sidebar item background |
| `--brand-ember` | `#FF5500` (hover `#E04B00`) | Primary CTA, 3px left active sidebar bar, 3px top KPI accent bar |
| `--bg-alabaster` | `#F5F5F7` | Member Portal & Admin main workspace canvas, Public Pricing & Checkout canvas |
| `--bg-white` | `#FFFFFF` | Light cards, tables, modals on Alabaster canvas |
| `--border-dark` / `--border-light` | `#262626` / `#E4E4E7` | 1px hairline borders only — never thick black borders |
| `--status-success` / `--status-error` | `#16A34A` / `#DC2626` | Active status, PAID, error validation |
| Typography | `Plus Jakarta Sans` (`next/font/google`) | Bold uppercase tight headings (`font-bold uppercase tracking-tight`), `tabular-nums` for numbers |

**Reusable `shadcn/ui` + Shared Primitives (`apps/web/src/components/ui/`):**
`Button`, `Input`, `Select`, `Textarea`, `Form`, `Badge` (always icon + text, never color alone), `Card`, `Dialog`/`AlertDialog`, `Sheet` (mobile drawer), `DataTable` (search/filter/sort/pagination), `Tabs`, `Toast`/`Sonner`, `Skeleton`, `EmptyState`, `ErrorState`, `BranchSwitcher`, `NotificationBell`.

---

## 2. Next.js App Router Sitemap (3 Connected Surfaces)

### A. `(public)` — Public Website (Dark, Editorial, SSR/ISR SEO)
- `/` — Landing Page (Hero, Brand Proof, Featured Plans, Branches Preview, CTA)
- `/branches` — Danh sách chi nhánh, địa chỉ, giờ mở cửa (`CORE-003`)
- `/plans` — So sánh gói tập theo chi nhánh & CTA mua gói (`CORE-005`)
- `/classes` — Lịch lớp công khai theo tuần & chi nhánh (`COM-002/003`)

### B. `(auth)` — Authentication Surface
- `/login`, `/register`, `/forgot-password`, `/reset-password` (`CORE-001`)
- `/403` — Trang từ chối truy cập (Permission Denied) (`CORE-002`)

### C. `(member)` — Member Portal (Light SaaS, Mobile-First, Bottom/Drawer Nav)
- `/member/dashboard` — Tổng quan gói tập, số ngày/buổi còn lại, **Thẻ QR Check-in**, lịch sắp tới, shortcut Ví Voucher (`CORE-009`, `CORE-008`)
- `/member/membership` — Chi tiết gói hiện tại, mua/gia hạn gói, chọn & preview Voucher, hướng dẫn VietQR (`CORE-006`, `CORE-011`)
- `/member/vouchers` — **Ví Voucher** 3 tab: `Khả dụng` / `Đã dùng` / `Hết hạn` — **không có tích điểm** (`CORE-011`)
- `/member/classes` — Lịch lớp tuần, đặt lớp / vào Waitlist / hủy lớp theo luật 4 tiếng (`COM-004`)
- `/member/payments` — Lịch sử giao dịch & xem hóa đơn (`CORE-007`)
- `/member/profile` — Hồ sơ cá nhân & đổi mật khẩu (`CORE-001`, `CORE-009`)

### D. `(admin)` — Admin Dashboard (Dark Persistent Sidebar `#111111` + Light Canvas `#FFFFFF` + Topbar `BranchSwitcher`)
- `/admin/dashboard` — KPI Cards + Biểu đồ doanh thu & check-in (`Recharts`) + Hội viên sắp hết hạn (`CORE-010`)
- `/admin/branches` — Quản lý chi nhánh (`CORE-003`)
- `/admin/staff` — Quản lý nhân sự & gán Role/Chi nhánh (`CORE-002`)
- `/admin/members` & `/admin/members/[id]` — Danh sách hội viên, lọc/tìm kiếm, tạo/sửa, Import CSV, lịch sử gói/thanh toán/check-in (`CORE-004`) *(Gỡ hoàn toàn route công khai `/members` cũ)*
- `/admin/plans` — Quản lý gói tập theo chi nhánh (`CORE-005`)
- `/admin/payments` — Thu tiền tại quầy, xác nhận chuyển khoản, đối soát, hoàn tiền (`ACCOUNTANT`/`SUPER_ADMIN`), xuất CSV (`CORE-007`)
- `/admin/vouchers` — Quản lý chiến dịch khuyến mãi & phát hành Voucher (`COM-008/009`, `CORE-011`)
- `/admin/classes` — Quản lý loại lớp, lịch tuần, phân công HLV & điểm danh lớp (`COM-002..005`)
- `/admin/check-in` — Quét QR Camera / Nhập mã + Check-in thủ công + Banner xanh/đỏ realtime (`CORE-008`)
- `/admin/reports` — Báo cáo doanh thu, tỷ lệ lấp đầy lớp, hiệu quả voucher theo chi nhánh (`COM-013`)
- `/admin/audit-logs` — Nhật ký kiểm toán chỉ đọc, lọc theo chi nhánh/tác nhân/hành động (`CORE-012`)

---

## 3. Screen Inventory Matrix (Key MVP Screens)

| Route | Feature / UC | Allowed Roles | Primary Action | API Dependency | Responsive Behavior |
|---|---|---|---|---|---|
| `/`, `/plans`, `/branches` | `CORE-003/005` | `GUEST`, All | Chọn gói → Đăng ký / Mua | `GET /branches`, `GET /plans` | Desktop 3-col grid → Mobile 1-col stack |
| `/login`, `/register` | `CORE-001` | `GUEST` | Đăng nhập / Tạo tài khoản | `POST /auth/{login,register}` | Centered split card → Mobile full form |
| `/member/dashboard` | `CORE-009/008` | `MEMBER` | Mở mã QR / Đặt lớp nhanh | `GET /member/dashboard` | Mobile-first cards + sticky bottom nav |
| `/member/membership` | `CORE-006/011` | `MEMBER` | Áp Voucher → Tạo đơn VietQR | `POST /vouchers/preview`, `POST /subscriptions/checkout` | 2-col summary → Mobile sticky checkout bar |
| `/member/vouchers` | `CORE-011` | `MEMBER` | Sao chép mã / Dùng ngay | `GET /vouchers/wallet` | 2-col ticket cards → Mobile 1-col |
| `/member/classes` | `COM-004` | `MEMBER` | Đặt lớp / Vào Waitlist / Hủy | `GET /sessions`, `POST /bookings`, `PATCH /bookings/:id/cancel` | Week calendar → Mobile day-tabs list |
| `/admin/members` | `CORE-004` | `SA`, `BM`, `REC` | Thêm hội viên / Import CSV | `CRUD /members`, `POST /members/import*` | DataTable → Mobile condensed cards |
| `/admin/payments` | `CORE-007` | `SA`, `BM`, `REC`, `ACC` | Xác nhận `PAID` / Hoàn tiền (`ACC`/`SA`) | `GET /payments`, `POST /payments/:id/{confirm,refund}` | Filter bar + table + confirm `AlertDialog` |
| `/admin/vouchers` | `COM-008/009` | `SA`, `BM`, `ACC` (view) | Tạo chiến dịch / Phát hành Voucher | `CRUD /admin/{promotions,vouchers}` | Tabs Promotions/Vouchers + drawer form |
| `/admin/check-in` | `CORE-008` | `SA`, `BM`, `REC` | Quét QR / Check-in thủ công | `POST /checkins/{qr,manual}`, `GET /checkins` | Split scanner + recent feed → Mobile camera-first |
| `/admin/classes` | `COM-002..005` | `SA`, `BM`, `TRN` (own) | Tạo lịch lớp / Điểm danh (`TRN`) | `CRUD /classes`, `CRUD /sessions`, `PATCH /bookings/:id/attendance` | Calendar + Roster modal (`TRAINER` sees own only) |
| `/admin/dashboard` & `/reports` | `CORE-010`, `COM-013` | `SA`, `BM`, `ACC` | Đổi chi nhánh / Lọc ngày / Export | `GET /reports/*` | 4-KPI row + responsive `Recharts` |
| `/admin/audit-logs` | `CORE-012` | `SA`, `BM`, `ACC` (fin) | Lọc & xem diff `before/after` | `GET /audit-logs` | Dense read-only table + JSON diff modal |

---

## 4. Mandatory Interaction, State & Pattern Rules

1. **8 Trạng thái UI bắt buộc trên mọi màn hình:** `Loading` (Skeleton đúng bố cục), `Empty` (thông điệp + CTA tạo mới), `Error` (nút thử lại + mã lỗi rõ ràng), `Success` (Toast sau khi **backend xác nhận**, không optimistic fake success cho thao tác tài chính), `Validation` (lỗi từng field bằng tiếng Việt từ Zod), `Disabled` (khóa nút submit khi đang gửi để chống double-click), `Permission Denied` (ẩn menu không đủ quyền + chặn ở `middleware.ts` → `/403`), `Confirmation` (`AlertDialog` nêu rõ hệ quả cho mọi thao tác tài chính/xóa mềm/freeze/refund).
2. **Không có nút "chết" (Zero Inert Controls):** Mọi nút bấm, bộ lọc, ô tìm kiếm, nút export hiển thị trên UI đều phải nối API thật hoặc loại bỏ khỏi màn hình.
3. **Minh bạch tài chính trước khi xác nhận:** Màn hình checkout & xác nhận thanh toán luôn hiển thị bảng breakdown từ server: `Giá gốc (VND) - Giảm giá Voucher (VND) = Thành tiền (VND)`.
4. **Branch Switcher Context:** `SUPER_ADMIN` chọn "Tất cả chi nhánh" hoặc 1 chi nhánh; `BRANCH_MANAGER`/`RECEPTIONIST` chỉ thấy các chi nhánh được gán; đổi chi nhánh tự động invalidate TanStack Query cache.
5. **Accessibility & Localization:** Đạt tương phản WCAG AA trên cả nền tối (`#111111`) và sáng (`#FFFFFF`), hỗ trợ điều hướng bàn phím & focus ring cam (`#F97316`), định dạng ngày `dd/MM/yyyy HH:mm` (`Asia/Ho_Chi_Minh`) và tiền `1.200.000 ₫`.
6. **Mockup-First Gate (Product Owner Rule):** Trước khi viết code Next.js cho bất kỳ màn hình UI/UX mới nào, bắt buộc vẽ bản mockup trực quan đầy đủ bố cục, màu sắc và trạng thái để Product Owner xem và duyệt trước.
