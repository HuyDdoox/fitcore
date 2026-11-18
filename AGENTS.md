# Quy tắc phát triển GymPilot cho AI Agent (Antigravity)

1. Luôn dùng TypeScript strict mode.
2. Không dùng `any`. Nếu bắt buộc, phải giải thích lý do.
3. Backend: mỗi module có controller, service, routes, schema validation.
4. Không viết business logic trong controller; controller chỉ nhận request và trả res.
5. Mọi API phải validate input bằng Zod.
6. Mọi lỗi phải trả chuẩn: `{ success: false, message, code, details? }`.
7. Mọi response thành công trả: `{ success: true, data }`.
8. Prisma: luôn dùng relation đúng, tránh N+1 query; dùng include/select khi cần.
9. Không xoá cứng dữ liệu nghiệp vụ; ưu tiên soft delete hoặc status.
10. Frontend: component nhỏ, tái sử dụng, đặt trong đúng thư mục.
11. UI dùng Tailwind, ưu tiên mobile-first.
12. Mọi form phải có validation và thông báo lỗi tiếng Việt.
13. Mỗi task phải có test ít nhất cho service layer.
14. Trước khi hoàn thành, agent phải chạy:
    - npm run lint
    - npm run typecheck
    - npm run test
15. Không tự ý thêm tính năng ngoài PROJECT_BRIEF.md hoặc `docs/FUNCTION_CATALOG.md` đã được duyệt (trạng thái trong `docs/FEATURE_REGISTER.md`).
16. Khi thay đổi schema, phải tạo Prisma migration và cập nhật seed.
17. Commit theo dạng: `feat(module): mô tả ngắn`.
18. Mọi việc được giao cho ai làm phải được duyệt mới làm.

---

## Project Memory — Gym

Tên dự án chuẩn: **Gym**. Ngoài 18 quy tắc trên, agent BẮT BUỘC tuân thủ bộ nhớ dự án:

1. **Rules (tự nạp):** `.agents/rules/00-project-constitution.md` (hiến pháp dự án), `01-technology.md`, `02-business-and-data-integrity.md`, `03-task-quality-lock.md`.
2. **Knowledge (nguồn chuẩn):** `docs/PROJECT_OVERVIEW.md`, `TECHNOLOGY_RULES.md`, `FUNCTION_CATALOG.md`, `USE_CASES.md`, `ERD_BASELINE.md`, `WORKFLOWS.md`, `UI_UX_RULES.md`, `FEATURE_LIFECYCLE.md`, `SYNCHRONIZATION_MATRIX.md`, `FEATURE_REGISTER.md`, `DECISION_LOG.md`, `ACCEPTANCE_TEST_TEMPLATE.md`.
3. **Task prompts (chạy theo yêu cầu, từng cái một):** `prompts/MASTER_PROMPT_START_HERE.md` → `prompts/00…12`. Hướng dẫn: `prompts/README.md`.
4. Vòng đời chức năng: `NOT_STARTED → DISCOVERY → SPEC_READY → READY_TO_BUILD → IMPLEMENTING → INTEGRATION → QA → ACCEPTED_LOCKED`. Chức năng đã khóa chỉ được sửa qua Change Request (`prompts/09`).
5. Xung đột giữa kit và code hiện tại được ghi ở `docs/DECISION_LOG.md` (mục *Open conflicts*). Khi chưa quyết định: giữ nguyên hiện trạng, không tự ý chuyển đổi.
