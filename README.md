# FitCore (GymPilot v2.0) 🏋️‍♂️

Nền tảng web thương mại quản trị chuỗi phòng Gym, Yoga, Pilates & PT Studio đa chi nhánh với phân quyền **6 vai trò RBAC** (`ADR-008`), hệ thống **Ví Voucher atomic** (`ADR-004`), **Check-in QR**, **Thanh toán VietQR + Webhook** và giao diện kiến trúc **0px Swiss Architectural (`ADR-011`)**.

## 🚀 Kiến trúc & Công nghệ

- **Monorepo:** Turborepo + npm workspaces
- **Frontend (`apps/web`):** Next.js 14 (App Router), TypeScript strict, Tailwind CSS, Zustand, TanStack Query, React Hook Form + Zod, Recharts, Framer Motion (`http://localhost:3000`)
- **Backend (`apps/api`):** Node.js 20+, Express.js, TypeScript strict, Prisma ORM 5.22, Zod, JWT + HttpOnly Refresh Cookie (`http://localhost:5000`)
- **Database:** Supabase PostgreSQL (hoặc PostgreSQL 16 qua Docker)
- **Shared (`packages/shared`):** Roles, Enums, DTOs, Zod Schemas dùng chung
- **Automated Testing:** Vitest + Supertest (`apps/api` & `apps/web`) + Playwright Real-Chrome E2E (`apps/web/e2e`)

## 👥 Tài khoản Demo 6 Vai trò (Mật khẩu chung: `Gym@123456`)

| Vai trò | Email | Trang đích sau đăng nhập | Phạm vi chính |
|---|---|---|---|
| `SUPER_ADMIN` | `superadmin@gym.vn` | `/admin` | Toàn hệ thống đa chi nhánh, tạo/lưu trữ chi nhánh, nhân sự mọi cấp |
| `BRANCH_MANAGER` | `manager.q1@gym.vn` | `/admin` | Điều hành chi nhánh được gán (`Q1-MAIN`), gói tập, lịch lớp, HLV/Lễ tân |
| `RECEPTIONIST` | `reception.q1@gym.vn` | `/admin/reception` | Quầy Check-in QR/Thủ công, bán gói POS tại quầy, hồ sơ hội viên |
| `ACCOUNTANT` | `accountant@gym.vn` | `/admin/finance` | Báo cáo doanh thu Net/Gross, Hoàn tiền, Xuất Excel CSV, Audit Trail |
| `TRAINER` | `trainer.q1@gym.vn` | `/trainer` | Ca dạy nhóm & điểm danh, duyệt/hoàn thành lịch PT 1:1, ghi chỉ số InBody |
| `MEMBER` | `member@gym.vn` | `/member` | Thẻ QR cá nhân, mua gói + Ví Voucher, đặt lớp/PT 1:1, biểu đồ InBody |

## 🛠️ Cài đặt & Chạy Local

```bash
# 1. Cài dependencies toàn monorepo
npm install

# 2. Cấu hình môi trường (từ .env.example)
cp .env.example .env

# 3. Sinh Prisma Client & nạp dữ liệu mẫu 6 vai trò
npx --prefix apps/api prisma generate --schema src/prisma/schema.prisma
npx --prefix apps/api prisma db push --schema src/prisma/schema.prisma
npx --prefix apps/api tsx src/prisma/seed.ts

# 4. Khởi chạy API (:5000) & Web (:3000)
npm --prefix apps/api run dev
npm --prefix apps/web run dev
```

## ✅ Kiểm thử & Chất lượng Mã nguồn

```bash
# Backend: Typecheck + Lint + Unit/Integration Tests
npm --prefix apps/api run typecheck
npm --prefix apps/api run lint
npm --prefix apps/api run test

# Frontend: Typecheck + Lint + Unit Tests
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run test

# Playwright Real-Chrome E2E (yêu cầu API :5000 và Web :3000 đang chạy)
npm --prefix apps/web run test:e2e
```

## 📖 Tài liệu Nghiệp vụ & Vận hành

- **[Bản Đồ Chức Năng & 7 Luồng Workflow Vận Hành Toàn Diện](./docs/PRODUCT_WORKFLOW_GUIDE.md)**
- [Feature Register](./docs/FEATURE_REGISTER.md) • [RBAC Matrix](./docs/RBAC_MATRIX.md) • [ERD Baseline](./docs/ERD_BASELINE.md) • [Decision Log](./docs/DECISION_LOG.md) • [Deployment Guide](./docs/deployment.md)
