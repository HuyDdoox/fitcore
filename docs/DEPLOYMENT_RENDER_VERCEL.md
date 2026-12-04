# Hướng Dẫn Triển Khai Production Lên Render (Backend) & Vercel (Frontend)

> **Kiến trúc triển khai Cloud miễn phí & tối ưu độ trễ cho Việt Nam:**
> - **Database:** **Supabase PostgreSQL** (`ap-southeast-1` Singapore — đã nạp sẵn 9 HLV, 7 gói tập, 6 lớp nhóm, 6 bài viết, đánh giá và 6 tài khoản demo).
> - **Backend API (`apps/api`):** **Render Web Service** (Region `Singapore`, dùng sẵn `render.yaml`).
> - **Frontend Web (`apps/web`):** **Vercel** (Next.js 14 App Router, dùng sẵn `apps/web/vercel.json`).

---

## Phần 1: Triển Khai Backend API Lên Render

### Cách A (Khuyến nghị — 1 Click bằng Blueprint `render.yaml`)
1. Đăng nhập [https://dashboard.render.com](https://dashboard.render.com) bằng tài khoản GitHub.
2. Bấm **New + → Blueprint** → chọn repository **`HuyDdoox/fitcore`** (nhánh `main`).
3. Render tự đọc file [`render.yaml`](../render.yaml) với đầy đủ lệnh:
   - **Region:** `Singapore` (cùng vùng máy chủ với Supabase để giảm độ trễ DB xuống thấp nhất)
   - **Build Command:** `npm install --include=dev && npm run build:api`
   - **Start Command:** `npm --prefix apps/api run start`
   - **Health Check Path:** `/api/health`
4. Điền **3 biến môi trường bắt buộc** Render hỏi (các biến còn lại đã tự điền/tự sinh):

| Biến môi trường | Giá trị nhập |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối Supabase Pooler (cổng `6543` hoặc `5432` lấy từ file `.env` local hoặc Supabase Dashboard) |
| `DIRECT_URL` | Chuỗi kết nối trực tiếp Supabase Direct (lấy từ `.env` local hoặc Supabase Dashboard) |
| `CLIENT_URL` | Tạm điền `https://fitcore.vercel.app` (sau khi có link Vercel thật ở Phần 2 thì quay lại cập nhật đúng link) |

5. Bấm **Apply** → chờ 2–4 phút. Khi trạng thái chuyển **Live**, mở thử:
   `https://<ten-service-cua-ban>.onrender.com/api/health`
   → Trả về `{ "success": true, "data": { "status": "ok", ... } }` là Backend đã chạy thành công!

*(Nếu dùng cách thủ công **New + → Web Service**: giữ trống **Root Directory**, nhập đúng **Build Command**, **Start Command** và toàn bộ các biến `NODE_ENV=production`, `NODE_VERSION=20.18.0`, `PORT=5000`, `DATABASE_URL`, `DIRECT_URL`, `CLIENT_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`.)*

---

## Phần 2: Triển Khai Frontend Next.js Lên Vercel

1. Đăng nhập [https://vercel.com](https://vercel.com) bằng tài khoản GitHub.
2. Bấm **Add New… → Project** → chọn repository **`HuyDdoox/fitcore`**.
3. Tại màn hình cấu hình Project (rất quan trọng cho Monorepo):
   - **Framework Preset:** `Next.js`
   - **Root Directory:** bấm **Edit** → chọn **`apps/web`** (Vercel sẽ tự động đọc file [`apps/web/vercel.json`](../apps/web/vercel.json) để cài đặt npm workspaces và build gói `@gympilot/shared` trước khi build Next.js!)
4. Mở mục **Environment Variables**, thêm đúng **1 biến duy nhất**:

| Key | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://<ten-service-cua-ban>.onrender.com/api` *(nhớ có đuôi `/api` và không có dấu `/` thừa ở cuối)* |

5. Bấm **Deploy** → chờ ~2 phút nhận đường link chính thức (VD: `https://fitcore-web.vercel.app`).

---

## Phần 3: Nối CORS & Kiểm Tra Thông Luồng Sau Deploy

1. Quay lại **Render Dashboard → Service `fitcore-api` → Environment** → cập nhật `CLIENT_URL` bằng chính xác đường link Vercel vừa tạo (VD: `https://fitcore-web.vercel.app`, hỗ trợ nhiều domain cách nhau bởi dấu phẩy). Lưu lại để Render reload (~30 giây).
2. Kiểm tra nhanh 4 điểm trước giờ bảo vệ:
   - Mở `https://<link-vercel>/trainers` → hiện đủ **9 HLV** với ảnh Studio `4:3` sắc nét.
   - Mở `https://<link-vercel>/community` → hiện đủ **6 bài viết cẩm nang** và đánh giá từ nhiều hội viên.
   - Đăng nhập thử `member@gmail.com` / `12345678`, nhấn **`F5`** tải lại trang → vẫn giữ nguyên trạng thái đăng nhập (đã cấu hình `SameSite=None; Secure` + cơ chế dự phòng Cross-domain token).
   - **Lưu ý gói Free của Render:** Render Free sẽ tự ngủ sau 15 phút không có truy cập; trước khi vào phòng bảo vệ ~2 phút, hãy mở 1 tab gọi `https://<link-render>/api/health` để làm ấm máy chủ!
