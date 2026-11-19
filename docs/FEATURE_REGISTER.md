# Feature Register & Vertical Delivery Roadmap — Gym (Task 06)

> This is the authoritative progress ledger. Keep one row per bounded vertical slice. Do not claim status changes without evidence.
> **Specs Approved:** Tasks 01–05 (`ADR-008`, `ADR-009`, `ADR-010`, `USE_CASES.md`, `RBAC_MATRIX.md`, `ERD_BASELINE.md`, `WORKFLOWS.md`, `UI_UX_RULES.md`).

---

## 1. Sprint 0 — Engineering Foundation (Prerequisites before Feature Slices)

| Task ID | Name | Owner | Status | Expected Areas | Prompt File | Lock Gate |
|---|---|---|---|---|---|---|
| `GYM-004` | Shared Package Cleanup & API Hardening | Huy (BE) | `READY_TO_BUILD` | `packages/shared/src/**`, `apps/api/src/app.ts` | `prompts/tasks/S0_GYM-004_SHARED_AND_API_HARDENING.md` | 6-role enum in shared, CORS strict whitelist, standard 404 JSON, `lint/typecheck/test` pass |
| `GYM-002` | Prisma Schema (21 models), Baseline Migration & Seed | Huy (BE) | `READY_TO_BUILD` | `apps/api/src/prisma/{schema.prisma,migrations/**,seed.ts}` | `prompts/tasks/S0_GYM-002_DB_SCHEMA_MIGRATION.md` | `prisma generate` + `migrate` + `seed` (2 branches, 6 roles) pass on local Postgres |
| `GYM-003` | Next.js App Router Bootstrap (Black & Orange) | An (FE) | `READY_TO_BUILD` | `apps/web/**` (backup legacy Vite to branch `archive/legacy-vite-web` first) | `prompts/tasks/S0_GYM-003_NEXTJS_BOOTSTRAP.md` | Next.js dev/build pass, 4 route groups `(public)/(auth)/(member)/(admin)`, Black & Orange tokens, browser verified |

---

## 2. MVP Vertical Feature Slices (Sprints 1–4 — 12 CORE + 8 COMMON)

| Feature ID | Name | Priority | Sprint / Jira | Status | Dependencies | Spec Approved | Tests / Evidence | Locked At | Expected Areas & Notes |
|---|---|---|---|---|---|---|---|---|---|
| `CORE-001` | Authentication & HttpOnly Refresh | CORE | S1 (`GYM-101/102`) | `ACCEPTED_LOCKED` | `GYM-002/003/004` | Yes (T01–05) | `auth.test.ts` (6/6), lint/tsc pass | 2026-12-02 | HttpOnly cookie + rotation + `/login` API wired |
| `CORE-002` | RBAC (6 roles) & Branch Scope | CORE | S1 (`GYM-101/102`) | `ACCEPTED_LOCKED` | `CORE-001`, `CORE-003` | Yes (T01–05) | `rbac.test.ts` (5/5), cross-branch IDOR pass | 2026-12-02 | `roleMiddleware` + `requireBranchScope` |
| `CORE-003` | Branch Foundation & Switcher | CORE | S1 (`GYM-103/104`) | `ACCEPTED_LOCKED` | `GYM-002/003/004` | Yes (T01–05) | `branches.test.ts` (4/4), cross-branch 403 pass | 2026-12-02 | `/api/branches` + Admin Branch Switcher wired |
| `CORE-012` | Audit Trail (Append-only) | CORE | S1 (`GYM-103/104`) | `ACCEPTED_LOCKED` | `CORE-002` | Yes (T01–05) | `rbac.test.ts` append-only & branch scope pass | 2026-12-02 | `GET /api/audit-logs` (no mutate routes) |
| `CORE-004` | Member Management & CSV Import | CORE | S1 (`GYM-105/106`) | `ACCEPTED_LOCKED` | `CORE-001/002/003` | Yes (T01–05) | `members.test.ts` (6/6), 401/403/CSV pass | 2026-12-02 | Legacy open `/members` hole sealed |
| *Checkpoint 1* | **Sprint 1 Integration & Strict QA** | GATE | S1 (`GYM-107`) | `PASSED` | `CORE-001/002/003/004/012` | — | 30/30 API + 2/2 Web + lint/tsc 0 errors | 2026-12-02 | All 5 Sprint 1 CORE features LOCKED |
| `CORE-005` | Membership Plan Catalog | CORE | S2 (`GYM-201/202`) | `ACCEPTED_LOCKED` | `CORE-002/003` | Yes (T01–05) | `plans.test.ts` (6/6) + `/memberships` build pass | 2026-12-02 | Branch-scoped plans, archive-only |
| `CORE-006` | Subscription Lifecycle | CORE | S2 (`GYM-203/205`) | `ACCEPTED_LOCKED` | `CORE-005`, `CORE-007` | Yes (T01–05) | `vouchers-payments.test.ts` + `/checkout` wired | 2026-12-02 | `PENDING_PAYMENT → ACTIVE`, freeze + AuditLog |
| `CORE-007` | Payment Lifecycle & Reconciliation | CORE | S2 (`GYM-203/206`) | `ACCEPTED_LOCKED` | `CORE-002/003` | Yes (T01–05) | Idempotent + Refund 403/200 + `/checkout` pass | 2026-12-02 | VietQR/Cash confirm + ACCOUNTANT refund |
| `COM-008` | Promotion Campaigns | COMMON (MVP) | S2 (`GYM-204/206`) | `ACCEPTED_LOCKED` | `CORE-002/003` | Yes (T01–05) | `/api/vouchers/admin` + `/admin/vouchers` wired | 2026-12-02 | Admin campaign & quota tracking |
| `COM-009` | Voucher Management (Admin) | COMMON (MVP) | S2 (`GYM-204/206`) | `ACCEPTED_LOCKED` | `COM-008` | Yes (T01–05) | Create/issue + AuditLog + `/admin/vouchers` pass | 2026-12-02 | `whitespace-nowrap` badge + live API |
| `CORE-011` | Voucher Wallet & Atomic Redemption | CORE | S2 (`GYM-204/205`) | `ACCEPTED_LOCKED` | `CORE-006/007`, `COM-009` | Yes (T01–05) | 8/8 lock checks + race condition + `/member/vouchers` | 2026-12-02 | Zero loyalty points; atomic PAID-only lock |
| *Checkpoint 2* | **Sprint 2 Integration & Strict QA** | GATE | S2 (`GYM-207`) | `PASSED` | `CORE-005/006/007/011`, `COM-008/009` | — | 37/37 API + 2/2 Web + 17/17 Next build pass | 2026-12-02 | All 6 Sprint 2 features LOCKED |
| `COM-002` | Class Catalog & Categories | COMMON (MVP) | S3 (`GYM-301/304`) | `ACCEPTED_LOCKED` | `CORE-002/003` | Yes (T01–05) | `classes-checkins.test.ts` + `/member/classes` wired | 2026-12-02 | Category filter + API wired |
| `COM-003` | Class Schedules | COMMON (MVP) | S3 (`GYM-301/304`) | `ACCEPTED_LOCKED` | `COM-002` | Yes (T01–05) | `GET /api/classes/sessions` + Next build pass | 2026-12-02 | Branch-scoped schedule |
| `COM-004` | Class Booking & FIFO Waitlist | COMMON (MVP) | S3 (`GYM-302/304`) | `ACCEPTED_LOCKED` | `CORE-006`, `COM-003` | Yes (T01–05) | Race condition + 4h cancel + FIFO + UI wired | 2026-12-02 | Atomic capacity + FIFO promotion |
| `COM-005` | Class Attendance (Trainer/Rec) | COMMON (MVP) | S3 (`GYM-302/304`) | `ACCEPTED_LOCKED` | `COM-004` | Yes (T01–05) | Unassigned trainer 403 pass | 2026-12-02 | Assigned-trainer scope enforced |
| `CORE-008` | QR & Manual Check-in | CORE | S3 (`GYM-303/305`) | `ACCEPTED_LOCKED` | `CORE-004/006` | Yes (T01–05) | 30m cooldown 409 + expired 422 + session decr pass | 2026-12-02 | `/api/checkins/qr` + AuditLog |
| `CORE-009` | Member Portal (100% Real API) | CORE | S3 (`GYM-306`) | `ACCEPTED_LOCKED` | `CORE-006/008/011`, `COM-004` | Yes (T01–05, ADR-011) | 17/17 Next build + API wired | 2026-12-02 | FitCore 0px MemberLayout (`/member`) |
| `COM-006` | Personal Training Booking | COMMON (MVP) | S3–S4 (`GYM-308`) | `ACCEPTED_LOCKED` | `CORE-002/006`, `ADR-011` | Yes (ADR-011) | `GET /api/trainers` + `/member/trainers` wired | 2026-12-02 | FitCore 0px PT catalog |
| `COM-007` | Workout Progress & InBody Metrics | COMMON (MVP) | S3–S4 (`GYM-309`) | `ACCEPTED_LOCKED` | `CORE-004/009`, `ADR-011` | Yes (ADR-011) | `GET/POST /api/progress` + `/member/progress` | 2026-12-02 | FitCore 0px InBody & LineChart |
| *Checkpoint 3* | **Sprint 3 E2E Integration & Strict QA** | GATE | S3 (`GYM-307`) | `PASSED` | `CORE-008/009`, `COM-002..007` | — | 41/41 API + 2/2 Web + 17/17 Next build pass | 2026-12-02 | All 8 Sprint 3 features LOCKED |
| `CORE-010` | Admin Dashboard & Recharts | CORE | S4 (`GYM-401/403`) | `ACCEPTED_LOCKED` | `CORE-007/008` | Yes (T01–05, ADR-011) | `reports-notifications.test.ts` + `/admin` 0px | 2026-12-02 | Branch-scoped KPIs + Recharts |
| `COM-010` | Notifications & Daily Cron Jobs | COMMON (MVP) | S4 (`GYM-402/403`) | `ACCEPTED_LOCKED` | `CORE-006`, `COM-004` | Yes (T01–05) | Dedupe cron + own-only 403/200 pass | 2026-12-02 | `expire-membership` & `reminder` jobs |
| `COM-013` | Operational & Finance Reports | COMMON (MVP) | S4 (`GYM-401/403`) | `ACCEPTED_LOCKED` | `CORE-007/008`, `COM-004` | Yes (T01–05) | RBAC 403 + cross-branch 403 + 200 pass | 2026-12-02 | `/api/reports/overview` |
| *Checkpoint 4* | **Public SEO, Sync Audit (`T10`) & Release (`T12`)** | GATE | S4 (`GYM-404/405`) | `PASSED` | All 22 MVP features | — | 45/45 API + 2/2 Web + 17/17 Next build + `render.yaml` | 2026-12-02 | **RELEASE READY (22/22 LOCKED)** |
| `COM-001` | 2-Tier Staff & Trainer HR Management | COMMON | S5 (`GYM-501`) | `ACCEPTED_LOCKED` | `CORE-002/003` | Yes | `manager-superadmin.test.ts` + `manager-admin-flows.spec.ts` | 2026-12-03 | `/api/staff` + `/admin/staff` (anti-escalation 403) |
| `COM-011` | Finance Reconciliation, CSV Export & Refund Audit | COMMON | S5 (`GYM-502`) | `ACCEPTED_LOCKED` | `CORE-007/012` | Yes | `accountant-finance.test.ts` + `accountant-flows.spec.ts` | 2026-12-03 | `/admin/finance` + UTF-8 BOM CSV + AuditLog |
| `COM-014` | Homepage CMS Banners & Verified Community Reviews | COMMON | S5 (`GYM-503`) | `ACCEPTED_LOCKED` | `CORE-006` | Yes | `banners.test.ts`, `reviews.test.ts`, `manager-admin-flows.spec.ts` | 2026-12-03 | `/admin/banners`, `/community`, `/admin/reviews` |
| *Checkpoint 5* | **6/6 Role Completion, Mobile-First Polish, CSV Import, Password Recovery & Real-Chrome E2E Lock** | GATE | S5 (`GYM-504`) | `PASSED` | All 6 Roles | — | 69/69 API + 2/2 Web + 13/13 Playwright Real-Chrome E2E + CI `.github/workflows/ci.yml` + `0001_init` SQL | 2026-12-03 | **COMMERCIAL PRODUCTION READY (6/6 ROLES VERIFIED)** |

---

## 3. Phase 2 Backlog (Deferred — Do NOT Implement Without CR)
- **COMMON (Phase 2):** `COM-001` (Full HR), `COM-006` (Personal Training), `COM-007` (Workout Progress), `COM-011` (Automated Refund/E-invoice), `COM-012` (Facilities/Equipment), `COM-014` (CMS/FAQ).
- **ADVANCED (Phase 2+):** `ADV-001` through `ADV-012` (Multi-branch transfer, Automated freeze, Recurring billing, Turnstile/RFID, Offline PWA, Fraud detection).

---

## 4. Feature Acceptance Record Template
- Feature ID/name:
- Status before/after:
- Approved spec version/date:
- Changed files:
- Database migration(s):
- API endpoints/contracts:
- Tests executed (commands + results):
- Tests not run:
- Security/permission checks:
- Regression scope/results:
- Known limitations:
- Decision/CR references:
- Acceptance owner/date:
- Lock reference (commit/hash/tag):
