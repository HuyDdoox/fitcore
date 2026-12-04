# Hướng Dẫn & Thông Tin Triển Khai Production — Render, Vercel & Supabase

> **Hệ thống FitCore đang chạy trực tiếp trên Cloud (Region Singapore — độ trễ thấp cho Việt Nam):**
> - **Frontend Web (Vercel):** `https://fitcore-huydo2.vercel.app` *(Project `huydo2/fitcore`, Next.js 14 App Router, dùng sẵn `apps/web/vercel.json`)*
> - **Backend API (Render):** `https://fitcore-api-oylw.onrender.com/api` *(Service `fitcore-api`, Node.js 20 ESM, Region `Singapore`, `TZ=Asia/Ho_Chi_Minh`, dùng sẵn `render.yaml`)*
> - **Database (Supabase):** Managed PostgreSQL 16 (`ap-southeast-1` — 1 chi nhánh hoạt động `Q1-MAIN`, 9 HLV, 7 gói tập, 6 lớp nhóm, 6 bài viết, đánh giá và 24 tài khoản đồng bộ mật khẩu `12345678`)

---

## Phần 1: Backend API Trên Render (`render.yaml`)

1. Kết nối repository **`HuyDdoox/fitcore`** (nhánh `main`) qua **Blueprint (`render.yaml`)** tại [https://dashboard.render.com](https://dashboard.render.com).
2. Cấu hình tự động đọc từ [`render.yaml`](../render.yaml):
   - **Region:** `Singapore`
   - **Timezone:** `TZ=Asia/Ho_Chi_Minh` (đồng bộ giờ Việt Nam `UTC+7` cho đặt lịch PT 1:1 & thông báo)
   - **Build Command:** `npm install --include=dev && npm run build:api`
   - **Start Command:** `npm --prefix apps/api run start`
   - **Health Check Path:** `/api/health`
3. **3 biến môi trường khai báo trên Render Dashboard:**

| Biến môi trường | Giá trị thực tế |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối Supabase Pooler (`:6543?pgbouncer=true`) |
| `DIRECT_URL` | Chuỗi kết nối trực tiếp Supabase Direct (`:5432`) |
| `CLIENT_URL` | `https://fitcore-huydo2.vercel.app` *(hỗ trợ nhiều domain cách nhau bởi dấu phẩy; CORS tự động chấp nhận `*.vercel.app`)* |

4. Kiểm tra API sống tại: [https://fitcore-api-oylw.onrender.com/api/health](https://fitcore-api-oylw.onrender.com/api/health) → trả về `{ "success": true, "data": { "status": "ok" } }`.

---

## Phần 2: Frontend Next.js Trên Vercel (`apps/web/vercel.json`)

1. Import repository **`HuyDdoox/fitcore`** trên [https://vercel.com](https://vercel.com) (Project `huydo2/fitcore`).
2. Cấu hình Monorepo:
   - **Framework Preset:** `Next.js`
   - **Root Directory:** **`apps/web`** *(tự động chạy lệnh trong [`apps/web/vercel.json`](../apps/web/vercel.json) để cài workspaces & build `@gympilot/shared` trước `next build`)*
3. Biến môi trường trên Vercel:

| Key | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://fitcore-api-oylw.onrender.com/api` *(code trong `apps/web/src/lib/api.ts` cũng tự chuẩn hóa thêm `/api` nếu thiếu)* |

> **Lưu ý domain:** Dự án triển khai tại **`https://fitcore-huydo2.vercel.app`** (không nhầm với domain `fitcore.vercel.app` của bên thứ ba trên Vercel).

---

## Phần 3: Checklist Kiểm Tra Trước Giờ Bảo Vệ / Demo

1. **Làm ấm Render Free (~1 phút trước khi demo):** Mở [https://fitcore-api-oylw.onrender.com/api/health](https://fitcore-api-oylw.onrender.com/api/health) để đánh thức container Render Free nếu quá 15 phút không có truy cập.
2. **Kiểm tra trang Public:**
   - `/trainers` hiển thị đủ **9 HLV** ảnh Studio `4:3` cân đối, phân cấp giá `400.000₫ – 650.000₫`.
   - `/community` hiển thị **6 bài viết cẩm nang** và đánh giá xác thực của nhiều hội viên.
3. **Kiểm tra đăng nhập 6 vai trò (Mật khẩu chung `12345678`):**
   - `admin@gmail.com` (`/admin`), `manager@gmail.com` (`/admin`), `reception@gmail.com` (`/admin/reception`), `accountant@gmail.com` (`/admin/finance`), `trainer@gmail.com` (`/trainer`), `member@gmail.com` (`/member`).
   - Nhấn **`F5`** tải lại trang sau khi đăng nhập → phiên vẫn được giữ ổn định nhờ `SameSite=None; Secure` + Cross-domain Refresh Token fallback.
