# FitCore — Hệ Thống Quản Trị Phòng Tập & Đặt Lịch Huấn Luyện

Nền tảng web thương mại quản trị phòng Gym, Yoga, Pilates & PT Studio hiện đại với phân quyền **6 vai trò RBAC**, xác thực **React `AuthContext` (`createContext` / `useContext`) + JWT Cross-Domain**, hệ thống **Ví Voucher atomic**, **Check-in QR động 60s**, **Thanh toán VietQR + Xuất hóa đơn A4/K80**, **Đặt lịch lớp nhóm & PT 1:1 (chuẩn múi giờ Việt Nam `UTC+7`)**, **Xóa mềm (`Soft Delete`)** và **Cổng Cộng đồng**.

## 🌐 Môi Trường Cloud Production Đang Vận Hành

- **Frontend Web (Vercel):** [https://fitcore-huydo2.vercel.app](https://fitcore-huydo2.vercel.app)
- **Backend API (Render — Singapore):** [https://fitcore-api-oylw.onrender.com/api](https://fitcore-api-oylw.onrender.com/api)
- **API Healthcheck:** [https://fitcore-api-oylw.onrender.com/api/health](https://fitcore-api-oylw.onrender.com/api/health)
- **Database:** Supabase Managed PostgreSQL (`ap-southeast-1`, Singapore)

---

## 👥 Thành Viên Thực Hiện & Phân Công (50% – 50%)

| Thành viên | Vai trò chính | Phạm vi phụ trách | Tỷ trọng |
|---|---|---|---|
| **Đỗ Quang Huy** (`HuyDdoox`) | **Quản lý Dự án (PM) & Backend Lead** | Kiến trúc hệ thống, Thiết kế 25 bảng CSDL & Prisma/Supabase, Shared Contracts (`packages/shared`), 14 module Backend REST API (`apps/api`), Bảo mật JWT/RBAC, Xóa mềm (`deletedAt`), 96 bài kiểm thử tích hợp Vitest, CI/CD & Triển khai **Render** | **50%** |
| **Mai Thị Vỹ An** (`Vy-An`) | **Frontend & UI/UX Lead** | Thiết kế hệ thống giao diện `0px` (`apps/web`), React `AuthContext` (`createContext`/`useContext`), 7 trang Public, Bảng giá & Checkout VietQR + In hóa đơn A4/K80, Member Portal, Trainer Portal, Admin/Staff/Finance Portals, 4 Web Unit Tests + 9 Playwright E2E Suites & Triển khai **Vercel** | **50%** |

> Chi tiết bảng phân công RACI, danh mục module và tiến độ 6 Sprint xem tại [docs/TEAM_WORKLOAD.md](./docs/TEAM_WORKLOAD.md).

---

## 🏗️ Kiến Trúc & Công Nghệ

- **Monorepo:** Turborepo + npm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Frontend (`apps/web`):** Next.js 14 (App Router), TypeScript strict, Tailwind CSS, **React Context (`AuthContext` / `useAuth`)**, Zustand, TanStack Query, React Hook Form + Zod, Recharts, Framer Motion — Triển khai trên **Vercel**
- **Backend (`apps/api`):** Node.js 20 (ESM), Express.js, TypeScript strict, Prisma ORM 5.22, Zod, JWT + Refresh Token (`SameSite=None; Secure` + Cross-domain fallback), `TZ=Asia/Ho_Chi_Minh` — Triển khai trên **Render**
- **Database:** **Supabase PostgreSQL** (1 chi nhánh hoạt động `Q1-MAIN`, 9 HLV PT 1:1 ảnh `4:3`, 7 gói tập, 6 lớp nhóm, 6 bài viết cộng đồng, đánh giá kiểm duyệt & 24 tài khoản)
- **Shared (`packages/shared`):** Roles, Enums, DTOs, Zod Validation Schemas dùng chung giữa API & Web
- **Testing & CI:** **100 Automated Unit/Integration Tests** (`96` API Vitest + Supertest chạy chuẩn `TZ=UTC` + `4` Web Vitest) + **9 kịch bản Playwright E2E** + GitHub Actions CI

---

## 🔐 Tài Khoản Demo 6 Vai Trò (Mật khẩu chung tất cả tài khoản: `12345678`)

| Vai trò | Email | Mật khẩu | Màn hình sau đăng nhập | Phạm vi chính |
|---|---|---|---|---|
| `SUPER_ADMIN` | `admin@gmail.com` | `12345678` | `/admin` | Toàn hệ thống đa chi nhánh, cấu hình SePay/SMTP/Zalo, nhân sự mọi cấp |
| `BRANCH_MANAGER` | `manager@gmail.com` | `12345678` | `/admin` | Điều hành chi nhánh (`Q1-MAIN`), gói tập, lịch lớp, duyệt đánh giá & CMS |
| `RECEPTIONIST` | `reception@gmail.com` | `12345678` | `/admin/reception` | Quầy Check-in QR/Thủ công, duyệt VietQR/Tiền mặt, bán gói POS tại quầy |
| `ACCOUNTANT` | `accountant@gmail.com` | `12345678` | `/admin/finance` | Báo cáo doanh thu Net/Gross, hoa hồng 9 HLV, hoàn tiền, xuất CSV & AuditLog |
| `TRAINER` | `trainer@gmail.com` | `12345678` | `/trainer` | Lịch đứng lớp & điểm danh, duyệt/hoàn thành ca PT 1:1, giáo án & đo InBody |
| `MEMBER` | `member@gmail.com` | `12345678` | `/member` | Thẻ QR động 60s, mua gói + Ví Voucher, đặt lớp nhóm/PT 1:1, InBody & hóa đơn |

> *(8 HLV còn lại sử dụng định dạng `<ten>@gmail.com` như `lananh@gmail.com`, `ducthinh@gmail.com`... cùng mật khẩu chung `12345678`.)*

---

## ✅ Lệnh Build & Kiểm Thử (Cloud-Ready)

```bash
# 1. Cài đặt dependencies toàn monorepo
npm install

# 2. Build Production Backend (lệnh chạy trên Render)
npm run build:api

# 3. Kiểm thử Backend (Typecheck + 96 Integration Tests)
npm --prefix apps/api run typecheck
npm --prefix apps/api run test

# 4. Build & Kiểm thử Frontend (Typecheck + 4 Unit Tests + Next.js Build)
npm --prefix apps/web run typecheck
npm --prefix apps/web run test
npm --prefix apps/web run build

# 5. Chạy 9 kịch bản Playwright E2E trực tiếp lên môi trường Cloud
npx --prefix apps/web playwright test
```

---

## 📚 Tài Liệu Dự Án (`docs/`)

- **[Phân Công Nhóm 50/50 & Tiến Độ 6 Sprint](./docs/TEAM_WORKLOAD.md)**
- **[Thiết Kế CSDL (ERD) & Phân Quyền 6 Vai Trò (RBAC)](./docs/ERD_AND_RBAC.md)**
- **[Danh Mục Chức Năng & 7 Luồng Nghiệp Vụ Vận Hành](./docs/PRODUCT_WORKFLOW_GUIDE.md)**
- **[Hướng Dẫn Triển Khai Production Lên Render & Vercel](./docs/DEPLOYMENT_RENDER_VERCEL.md)**
