# FitCore — Hệ Thống Quản Trị Phòng Tập & Đặt Lịch Huấn Luyện

Nền tảng web thương mại quản trị chuỗi phòng Gym, Yoga, Pilates & PT Studio hiện đại với phân quyền **6 vai trò RBAC**, hệ thống **Ví Voucher atomic**, **Check-in QR**, **Thanh toán VietQR + Xuất hóa đơn A4/K80**, **Đặt lịch lớp nhóm & PT 1:1** và **Cổng Cộng đồng (Bài viết kiến thức + Đánh giá xác thực)**.

## 🌐 Môi Trường Production Đã Triển Khai

- **Website (Vercel):** [https://fitcore.vercel.app](https://fitcore.vercel.app)
- **Backend API (Render):** [https://fitcore-api-oylw.onrender.com/api/health](https://fitcore-api-oylw.onrender.com/api/health)
- **Database:** Supabase Managed PostgreSQL (`ap-southeast-1`)

---

## 👥 Thành Viên Thực Hiện & Phân Công (50% – 50%)

| Thành viên | Vai trò chính | Phạm vi phụ trách | Tỷ trọng |
|---|---|---|---|
| **Đỗ Quang Huy** (`huyqddoox@gmail.com`) | **Quản lý Dự án (PM) & Backend Lead** | Kiến trúc hệ thống, Thiết kế CSDL & Prisma/Supabase, Shared Contracts (`packages/shared`), 14 module Backend REST API (`apps/api`), Bảo mật JWT/RBAC, 93 bài kiểm thử tích hợp Vitest, CI/CD & Triển khai **Render** | **50%** |
| **Mai Thị Vỹ An** (`maithivyan@gmail.com`) | **Frontend & UI/UX Lead** | Thiết kế hệ thống giao diện (`apps/web`), 7 trang thương mại Public, Bảng giá & Checkout VietQR + In hóa đơn A4/K80, Member Portal, Trainer Portal, Admin/Staff Portals, Kiểm thử UI/E2E & Triển khai **Vercel** | **50%** |

> Chi tiết bảng phân công RACI, danh mục module và tiến độ 6 Sprint xem tại [docs/TEAM_WORKLOAD.md](./docs/TEAM_WORKLOAD.md).

---

## 🏗️ Kiến Trúc & Công Nghệ

- **Monorepo:** Turborepo + npm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Frontend (`apps/web`):** Next.js 14 (App Router), TypeScript strict, Tailwind CSS, Zustand, TanStack Query, React Hook Form + Zod, Recharts, Framer Motion — Triển khai trên **Vercel**
- **Backend (`apps/api`):** Node.js 20, Express.js, TypeScript strict, Prisma ORM 5.22, Zod, JWT + Refresh Token (`HttpOnly Cookie` + Cross-domain fallback) — Triển khai trên **Render**
- **Database:** **Supabase PostgreSQL** (Managed Cloud PostgreSQL 16)
- **Shared (`packages/shared`):** Roles, Enums, DTOs, Zod Validation Schemas dùng chung giữa API & Web
- **Testing & CI:** Vitest + Supertest (`93` API tests + `2` Web unit tests), Playwright E2E, GitHub Actions CI

---

## 🔐 Tài Khoản Demo 6 Vai Trò (Mật khẩu chung: `12345678`)

| Vai trò | Email | Màn hình sau đăng nhập | Phạm vi chính |
|---|---|---|---|
| `SUPER_ADMIN` | `admin@gmail.com` | `/admin` | Toàn hệ thống đa chi nhánh, cấu hình tích hợp SePay/SMTP/Zalo, nhân sự mọi cấp |
| `BRANCH_MANAGER` | `manager@gmail.com` | `/admin` | Điều hành chi nhánh (`Q1-MAIN`), gói tập, lịch lớp, duyệt bài đánh giá & CMS |
| `RECEPTIONIST` | `reception@gmail.com` | `/admin/reception` | Quầy Check-in QR/Thủ công, duyệt hóa đơn VietQR/Tiền mặt, bán gói POS tại quầy |
| `ACCOUNTANT` | `accountant@gmail.com` | `/admin/finance` | Báo cáo doanh thu Net/Gross, hoa hồng 9 HLV, hoàn tiền, xuất CSV & Audit Trail |
| `TRAINER` | `trainer@gmail.com` | `/trainer` | Lịch đứng lớp & điểm danh, duyệt/hoàn thành ca PT 1:1, gán giáo án & đo InBody |
| `MEMBER` | `member@gmail.com` | `/member` | Thẻ QR cá nhân, mua gói + Ví Voucher, đặt lớp nhóm/PT 1:1, tiến độ InBody & hóa đơn |

---

## 🛠️ Hướng Dẫn Cài Đặt & Chạy Local

```bash
# 1. Cài đặt dependencies toàn monorepo
npm install

# 2. Tạo file biến môi trường từ mẫu
cp .env.example .env

# 3. Build gói dùng chung, sinh Prisma Client và đồng bộ CSDL
npm --prefix packages/shared run build
npx prisma generate --schema=apps/api/src/prisma/schema.prisma
npx prisma db push --schema=apps/api/src/prisma/schema.prisma
npm --prefix apps/api run db:seed

# 4. Khởi chạy API (:5000) và Web (:3000)
npm --prefix apps/api run dev
npm --prefix apps/web run dev
```

---

## ✅ Lệnh Kiểm Thử & Chất Lượng Mã Nguồn

```bash
# Build Production Backend (dùng trên Render)
npm run build:api

# Backend: Typecheck + Lint + 93 Integration Tests
npm --prefix apps/api run typecheck
npm --prefix apps/api run lint
npm --prefix apps/api run test

# Frontend: Typecheck + Lint + Unit Tests
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run test
```

---

## 📚 Tài Liệu Dự Án

- **[Phân Công Nhóm 50/50 & Tiến Độ Sprint](./docs/TEAM_WORKLOAD.md)**
- **[Thiết Kế CSDL (ERD) & Phân Quyền 6 Vai Trò (RBAC)](./docs/ERD_AND_RBAC.md)**
- **[Danh Mục Chức Năng & 7 Luồng Nghiệp Vụ Vận Hành](./docs/PRODUCT_WORKFLOW_GUIDE.md)**
- **[Hướng Dẫn Triển Khai Production Lên Render & Vercel](./docs/DEPLOYMENT_RENDER_VERCEL.md)**
- **[Bộ Mockup Giao Diện Thiết Kế (`docs/design/`)](./docs/design)**
