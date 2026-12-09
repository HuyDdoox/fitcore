# FitCore — Hệ Thống Quản Trị Phòng Tập & Đặt Lịch Huấn Luyện

Nền tảng web thương mại quản trị phòng Gym, Yoga, Pilates & PT Studio hiện đại với phân quyền **6 vai trò RBAC**, xác thực **Google OAuth 2.0 (1 chạm cùng Tab) + Gmail SMTP OTP 6 số & Link kích hoạt 24h (`/verify-email`)**, hệ thống **Ví Voucher atomic**, **Check-in QR động 60s**, **Thanh toán VietQR / FitPay Sandbox + Xuất hóa đơn A4/K80**, **Đặt lịch lớp nhóm & PT 1:1 (chuẩn múi giờ Việt Nam `UTC+7`)**, **Khóa mềm (`Soft Delete`) kèm giải trình 3 phần** và **Cổng Cộng đồng**.

## 🌐 Môi Trường Cloud Production Đang Vận Hành

- **Frontend Web (Vercel):** [https://fitcore-huydo2.vercel.app](https://fitcore-huydo2.vercel.app)
- **Backend API (Render — Singapore):** [https://fitcore-api-oylw.onrender.com/api](https://fitcore-api-oylw.onrender.com/api)
- **API Healthcheck:** [https://fitcore-api-oylw.onrender.com/api/health](https://fitcore-api-oylw.onrender.com/api/health)
- **Database:** Supabase Managed PostgreSQL (`ap-southeast-1`, Singapore)

---

## 👥 Thành Viên Thực Hiện & Phân Công (50% – 50%)

| Thành viên | Vai trò chính | Phạm vi phụ trách | Tỷ trọng |
|---|---|---|---|
| **Đỗ Quang Huy** (`HuyDdoox`) | **Quản lý Dự án (PM) & Backend Lead** | Kiến trúc hệ thống, Thiết kế 25 bảng CSDL & Prisma/Supabase, Shared Contracts (`packages/shared`), 14 module Backend REST API (`apps/api`), Bảo mật JWT/RBAC, Google OAuth 2.0 + Gmail OTP 6 số + Kích hoạt 24h, Khóa mềm (`deletedAt`), 122 bài kiểm thử tích hợp Vitest, CI/CD & Triển khai **Render** | **50%** |
| **Mai Thị Vỹ An** (`Vy-An`) | **Frontend & UI/UX Lead** | Thiết kế hệ thống giao diện `0px` Brutalist Athletic viền ngoài tương phản đối nghịch (`Trắng ⇄ Đen ⇄ Cam`) đồng bộ Hover/Active trên mọi nút, menu điều hướng, link, `<label>` & `<select>` (`apps/web`), React `AuthContext`, Trang Public Cuộn Tới Đâu Tải Section Tới Đó (6 trang) & Popup Voucher 2 Tab, Checkout VietQR + In hóa đơn A4/K80, Member / Trainer / Admin / Reception / Finance Portals, 12 Web Unit Tests + 10 Playwright E2E Suites (`21` kịch bản) & Triển khai **Vercel** | **50%** |

---

## 🏗️ Kiến Trúc & Công Nghệ

- **Monorepo:** Turborepo + npm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Frontend (`apps/web`):** Next.js 14 (App Router), TypeScript strict, Tailwind CSS (`0px` Neo-Brutalist Outer-Contrast), **React Context (`AuthContext` / `useAuth`)**, Zustand, TanStack Query, React Hook Form + Zod, Recharts, Framer Motion — Triển khai trên **Vercel**
- **Backend (`apps/api`):** Node.js 20 (ESM), Express.js, TypeScript strict, Prisma ORM 5.22, Zod, JWT + Refresh Token (`SameSite=None; Secure` + Cross-domain fallback), Gmail SMTP Relay + Google OAuth 2.0, `TZ=Asia/Ho_Chi_Minh` — Triển khai trên **Render**
- **Database:** **Supabase PostgreSQL** (`6` gói hội viên trả phí chủ lực chia 2 nhóm Gym/Studio & PT 1:1 + `1` Vé Tập Thử `0₫`, `9` HLV PT 1:1 ảnh `4:3`, `6` lớp nhóm, `6` bài viết cộng đồng, đánh giá kiểm duyệt & hệ tài khoản 6 vai trò)
- **Shared (`packages/shared`):** Roles, Enums, DTOs, Zod Validation Schemas dùng chung giữa API & Web
- **Testing & CI:** **134 Automated Unit/Integration Tests** (`122` API Vitest + Supertest chạy chuẩn `TZ=UTC` + `12` Web Vitest) + **10 bộ Playwright E2E (`21` kịch bản live)** + GitHub Actions CI

---

## 🔐 Tài Khoản Demo 6 Vai Trò (Mật khẩu chung tất cả tài khoản: `12345678`)

| Vai trò | Email | Mật khẩu | Màn hình sau đăng nhập | Phạm vi chính |
|---|---|---|---|---|
| `SUPER_ADMIN` | `admin@gmail.com` | `12345678` | `/admin` | Toàn hệ thống đa chi nhánh, cấu hình SePay/SMTP/Google OAuth/Zalo, nhân sự mọi cấp |
| `BRANCH_MANAGER` | `manager@gmail.com` | `12345678` | `/admin` | Điều hành chi nhánh (`Q1-MAIN`), gói tập, 2 tab lớp & lịch, duyệt đánh giá & CMS |
| `RECEPTIONIST` | `reception@gmail.com` | `12345678` | `/admin/reception` | Quầy Check-in QR/Thủ công (chặn trùng 30p), duyệt VietQR/Tiền mặt, bán gói POS K80 |
| `ACCOUNTANT` | `accountant@gmail.com` | `12345678` | `/admin/finance` | Báo cáo doanh thu Net/Gross, hoa hồng 9 HLV (`35%`), hoàn tiền, xuất CSV & AuditLog |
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

# 3. Kiểm thử Backend (Typecheck + 122 Integration Tests)
npm --prefix apps/api run typecheck
npm --prefix apps/api run test

# 4. Build & Kiểm thử Frontend (Typecheck + 12 Unit Tests + Next.js Build)
npm --prefix apps/web run typecheck
npm --prefix apps/web run test
npm --prefix apps/web run build

# 5. Chạy 10 bộ Playwright E2E (21 kịch bản) trực tiếp lên môi trường Cloud
npx --prefix apps/web playwright test
```
