# Bảng Phân Công Nhóm & Tiến Độ Thực Hiện — FitCore (50% – 50%)

> **Dự án:** Hệ thống Quản trị Phòng tập & Đặt lịch Huấn luyện **FitCore**  
> **Repository:** `https://github.com/HuyDdoox/fitcore`  
> **Production:** Web Vercel (`https://fitcore-huydo2.vercel.app`) • API Render (`https://fitcore-api-oylw.onrender.com/api`) • DB Supabase PostgreSQL  
> **Trạng thái:** Hoàn thành 100% MVP + Mở rộng thương mại (9 HLV, Cổng Cộng đồng, Hóa đơn A4/K80, Real-Time SSE + Optimistic UI, **112 Automated Unit/Integration Tests** + **10 Playwright E2E Suites**)

---

## 1. Phân Chia Vai Trò & Tỷ Trọng Đóng Góp (50% – 50%)

| Hạng mục | **Đỗ Quang Huy** (`HuyDdoox`) — **50%** | **Mai Thị Vỹ An** (`Vy-An`) — **50%** |
|---|---|---|
| **Chức danh** | **Quản lý Dự án (PM) & Backend Lead** | **Frontend & UI/UX Lead** |
| **Thư mục sở hữu** | `apps/api/**`<br>`packages/shared/**`<br>`docs/**`, `README.md`, `render.yaml`, `.github/**` | `apps/web/**`<br>`apps/web/public/images/**`<br>`apps/web/vercel.json`, `apps/web/e2e/**` |
| **Công nghệ phụ trách** | Node.js 20 (ESM), Express.js, TypeScript strict, Prisma ORM, Supabase PostgreSQL, JWT/RBAC, Zod, Vitest + Supertest | Next.js 14 App Router, TypeScript strict, Tailwind CSS, **React Context (`AuthContext`)**, Zustand, TanStack Query, React Hook Form, Recharts, Framer Motion, Playwright |
| **Phạm vi nghiệp vụ** | Quản lý tiến độ, review Pull Request & Git workflow 50/50; Thiết kế 25 bảng ERD & Seed dữ liệu; Xây dựng 15 module REST API + SSE Real-Time, nén Gzip, Micro-Cache, xóa mềm (`Soft Delete`), thanh toán VietQR/Webhook, Ví Voucher atomic, hoa hồng PT, xử lý múi giờ Việt Nam (`UTC+7`), bảo mật 6 vai trò RBAC & 103 API tests | Hệ thống Design System `0px` & bố cục Responsive; React `AuthContext` (`createContext`/`useContext`); Optimistic UI `0ms`, SSE/BroadcastChannel, 7 trang Public chuyển đổi khách; Luồng Checkout VietQR & in hóa đơn A4/K80; Member, Trainer, Admin/Reception/Accountant Portals, 9 Web unit tests & 10 Playwright E2E suites |
| **Triển khai Cloud** | Cấu hình Supabase PostgreSQL, GitHub Actions CI & **Render Web Service** (`fitcore-api`) | Cấu hình tối ưu Next.js Monorepo & **Vercel Deployment** (`huydo2/fitcore`) |

---

## 2. Ma Trận Phân Quyền Trách Nhiệm (RACI)

| Công việc | Đỗ Quang Huy | Mai Thị Vỹ An |
|---|---|---|
| Quản lý kế hoạch Sprint, rà soát PR & tài liệu hệ thống | **Chịu trách nhiệm chính (Owner)** | Tham gia góp ý |
| Thiết kế Database ERD, Migration & Seed dữ liệu chuẩn | **Owner** | Reviewer |
| Định nghĩa Shared DTOs & Zod API Contracts (`packages/shared`) | **Owner** | **Co-owner** |
| Thiết kế UI/UX, bảng màu, Typography & Responsive Mobile/Desktop | Tham gia góp ý | **Owner** |
| Xây dựng 14 module Backend API, Soft Delete & Bảo mật RBAC 6 vai trò | **Owner** | Consumer |
| Xây dựng Website Public (Trang chủ, 9 HLV, Bảng giá, Cộng đồng) | Hỗ trợ API | **Owner** |
| Xây dựng 4 cổng nghiệp vụ (Member, Trainer, Reception/Admin, Finance) | Hỗ trợ API | **Owner** |
| Tích hợp React `AuthContext`, VietQR, Hóa đơn A4/K80 & Cross-domain Auth | **Co-owner (Backend)** | **Co-owner (Frontend)** |
| Kiểm thử tự động (103 API Vitest + 9 Web Vitest + 10 Playwright E2E) | **Owner (API Tests)** | **Owner (Web & E2E)** |
| Triển khai Production (Render Backend + Vercel Frontend) | **Owner (Render + DB)** | **Owner (Vercel)** |

---

## 3. Chi Tiết Bàn Giao Theo 6 Sprint (100% Hoàn Thành)

### Sprint 1 — Nền Tảng Monorepo, Thiết Kế & Xác Thực (DONE ✅)
- [x] **S1.1** Khởi tạo Monorepo Turborepo + npm workspaces (`packages/shared`, `apps/api`, `apps/web`) — *Huy*
- [x] **S1.2** Thiết kế CSDL 25 bảng Prisma trên Supabase PostgreSQL & Seed tài khoản 6 vai trò (`@gmail.com` / `12345678`) — *Huy*
- [x] **S1.3** Thiết kế Design System thương mại (`#0A0A0A`, `#161616`, `#FF5500`, `#F5F5F7`, góc `0px`) & Public Header/Footer — *Vỹ An*
- [x] **S1.4** Auth API (`login`, `register`, `refresh-token`, `logout`, `change-password`, `forgot/reset-password`) + JWT/`SameSite=None` Cookie — *Huy*
- [x] **S1.5** Giao diện Đăng nhập/Đăng ký/Quên mật khẩu, `React.createContext` / `useContext` (`AuthContext`), chống race condition đăng nhập Cloud — *Vỹ An*

### Sprint 2 — Quản Trị Chi Nhánh, Nhân Sự, Hội Viên & Gói Tập (DONE ✅)
- [x] **S2.1** API quản lý Chi nhánh, Nhân sự phân quyền & Hội viên (tìm kiếm, lọc, Soft Delete `deletedAt`, Import CSV) — *Huy*
- [x] **S2.2** Giao diện Admin Layout, Dashboard KPI, Chi nhánh, Nhân sự & Quản lý Hội viên + Modal Import CSV — *Vỹ An*
- [x] **S2.3** API Danh mục 7 gói tập (`DROP_IN`, `WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, `SESSION_PACK`, `PT_PACK`) — *Huy*
- [x] **S2.4** Trang Bảng giá Public `/memberships` và quản lý Gói tập Admin `/admin/plans` — *Vỹ An*

### Sprint 3 — Thanh Toán VietQR, Ví Voucher & Hóa Đơn A4/K80 (DONE ✅)
- [x] **S3.1** API Ví Voucher 2 tầng (`PUBLIC` & `MEMBER_ONLY`), xem trước giảm giá & khấu trừ atomic chống dùng trùng — *Huy*
- [x] **S3.2** API Checkout VietQR, báo đã chuyển khoản (giữ `PENDING` chờ lễ tân/ngân hàng), Webhook SePay/PayOS & Hoàn tiền — *Huy*
- [x] **S3.3** Luồng Checkout `/checkout`, Ví Voucher `/member/vouchers` & Lịch sử thanh toán `/member/billing` — *Vỹ An*
- [x] **S3.4** Modal Hóa đơn 360° in A4/PDF và bill nhiệt K80 + cụm nút thao tác Icon có Tooltip Hover tại `/admin/payments` — *Vỹ An*

### Sprint 4 — Lớp Học Nhóm, Hàng Chờ FIFO, Check-in QR & PT 1:1 (DONE ✅)
- [x] **S4.1** API Lớp nhóm, Lịch ca học, Đặt chỗ + Hàng chờ FIFO, Check-in QR động 60s chống trùng & Đặt lịch PT 1:1 chuẩn múi giờ `UTC+7` — *Huy*
- [x] **S4.2** Quầy Lễ tân `/admin/reception` (quét QR check-in, duyệt hóa đơn VietQR & bán gói POS tại quầy) — *Vỹ An*
- [x] **S4.3** Member Portal (`/member`, `/member/classes`, `/member/trainers`, `/member/progress`, `/member/profile`) — *Vỹ An*
- [x] **S4.4** Trainer Portal (`/trainer`, `/trainer/classes`, `/trainer/pt-bookings`, `/trainer/clients`, `/trainer/profile`) — *Vỹ An*

### Sprint 5 — Đội Ngũ 9 HLV, Cổng Cộng Đồng & Báo Cáo Kế Toán (DONE ✅)
- [x] **S5.1** Mở rộng DB & API **9 Huấn luyện viên** phân cấp giá theo buổi (`400.000₫ – 650.000₫`) + tính hoa hồng PT 35% — *Huy*
- [x] **S5.2** API Cổng Cộng đồng (`CommunityPost` 4 chuyên mục + Kiểm duyệt đánh giá `PENDING → PUBLISHED`) — *Huy*
- [x] **S5.3** Trang Danh bạ 9 HLV lưới 3×3 đồng nhất ảnh Studio `4:3`, 5 bộ lọc chuyên môn & chi tiết HLV `/trainers/[id]` — *Vỹ An*
- [x] **S5.4** Trang Cộng đồng `/community` (bài viết hướng dẫn, dinh dưỡng, người mới, động lực & đánh giá nhiều hội viên) — *Vỹ An*
- [x] **S5.5** Trang Tài chính Kế toán `/admin/finance`, kiểm duyệt đánh giá `/admin/reviews` & CMS Banner `/admin/banners` — *Vỹ An*

### Sprint 6 — Kiểm Thử Tự Động, CI/CD & Triển Khai Cloud Production (DONE ✅)
- [x] **S6.1** Bộ 24 file kiểm thử tích hợp API (**103/103 tests pass dưới `TZ=UTC`**) + GitHub Actions CI + Triển khai **Render** (`fitcore-api`) — *Huy*
- [x] **S6.2** Kiểm thử Frontend (**9/9 Web Vitest** + **10 Playwright E2E Suites**), chuẩn hóa Cloud API & Triển khai **Vercel** (`huydo2/fitcore`) — *Vỹ An*
