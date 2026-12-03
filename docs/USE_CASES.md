# Use Case Specification — Gym (`CORE-001` to `CORE-012`)

> **Status:** Expanded in Task 02 (aligned with `ADR-008` 6 roles + multi-branch, `ADR-009` Next.js, `ADR-010` 5 policies). See full action-level permissions in `docs/RBAC_MATRIX.md`.

---

## 1. Actors
- **Guest (`GUEST`):** Unauthenticated visitor on Public Website.
- **Member (`MEMBER`):** Authenticated gym customer using Member Portal.
- **Receptionist (`RECEPTIONIST`):** Branch-scoped front desk staff (members, check-in, counter sales).
- **Trainer / PT (`TRAINER`):** Assigned-class instructor (schedule, roster, class attendance).
- **Accountant (`ACCOUNTANT`):** Finance & reconciliation role (payments, invoices, refunds, financial reports).
- **Branch Manager (`BRANCH_MANAGER`):** Branch-scoped operations manager.
- **Super Admin (`SUPER_ADMIN`):** Global administrator across all branches.
- **External Payment Provider (`SYSTEM`):** Future Phase 2 webhook actor (idempotent interface ready in MVP).
- **Background Job (`SYSTEM`):** Scheduled expiry & reminder jobs.

---

## 2. Detailed CORE Use Cases

### UC-CORE-001 — Authentication & Session Management (`CORE-001`)
- **Goal:** Allow users to register (Member), sign in, refresh sessions securely, reset password, and sign out.
- **Actors:** Primary: Guest, All Authenticated Roles. Supporting: Email/Notification service.
- **Trigger:** User submits `/login`, `/register`, `/forgot-password`, `/reset-password`, or `/logout`.
- **Preconditions:** Active account (`isActive = true`, `deletedAt = null`) for login; unique email for registration.
- **Postconditions:** Access JWT (short-lived, carries `userId`, `role`, `branchIds`) returned in memory/response; Refresh token set in `HttpOnly; SameSite=Lax; Secure` cookie (`ADR-010`); login/reset events logged.
- **Main Flow:**
  1. User submits credentials validated by Zod.
  2. Backend verifies bcrypt password hash, active status, and loads `UserBranchRole` grants.
  3. Backend issues access JWT + HttpOnly refresh cookie and returns user profile DTO (excluding `passwordHash`).
  4. Next.js middleware/client routes user to surface matching role (`(member)` vs `(admin)`).
- **Alternate / Exception Flows:**
  - Invalid credentials -> `401 INVALID_CREDENTIALS` (generic message, no email enumeration).
  - Inactive/suspended account -> `403 ACCOUNT_INACTIVE`.
  - Expired access token -> silent refresh via `POST /api/v1/auth/refresh` using HttpOnly cookie; if refresh fails -> clear session & redirect `/login`.
- **Business Rules:** Passwords ≥ 8 chars; bcrypt hash; never store refresh token in `localStorage`.
- **Data Touched:** `User`, `UserBranchRole`, `AuditLog`.
- **API / UI:** `POST /api/v1/auth/{register,login,refresh,logout,forgot-password,reset-password}`, `GET /api/v1/auth/me`; Next.js `/login`, `/register`, `/forgot-password`.
- **AC & Tests:** Unit/supertest for register duplicate email, login valid/invalid/inactive, HttpOnly cookie refresh rotation, logout revocation.

---

### UC-CORE-002 — RBAC & Branch Scope Enforcement (`CORE-002`)
- **Goal:** Ensure every API request and data query is authorized by role and assigned branch(es).
- **Actors:** Primary: `SUPER_ADMIN`, `BRANCH_MANAGER`. Supporting: All roles.
- **Trigger:** Any protected API request or staff role/branch assignment.
- **Preconditions:** Authenticated user with valid JWT.
- **Postconditions:** Unauthorized role/branch access blocked with `403`; role/branch grant mutations recorded in `AuditLog`.
- **Main Flow:**
  1. `authMiddleware` verifies JWT and attaches `req.user` (`id`, `role`, `branchIds`).
  2. `requireRole(...)` checks role membership against `docs/RBAC_MATRIX.md`.
  3. `requireBranchScope()` resolves target `branchId` from resource/header and verifies `branchId ∈ req.user.branchIds` (bypassed only for `SUPER_ADMIN`).
- **Exception Flows:**
  - Client passes forged `branchId` not in actor's grants -> `403 FORBIDDEN_BRANCH_SCOPE` + security audit entry.
  - `BRANCH_MANAGER` attempts to assign `SUPER_ADMIN` -> `403 FORBIDDEN`.
- **Business Rules:** Backend is sole authority; UI guards are convenience only.
- **Data Touched:** `User`, `UserBranchRole`, `Branch`, `AuditLog`.
- **API / UI:** `GET/POST/PUT/DELETE /api/v1/staff-grants`; Next.js `middleware.ts`, Admin Role/Branch Guard & 403 page.
- **AC & Tests:** Automated matrix test covering all 6 roles × cross-branch IDOR × privilege escalation.

---

### UC-CORE-003 — Branch Management (`CORE-003`)
- **Goal:** Create, configure, and archive gym branches and scope operational records to branches.
- **Actors:** Primary: `SUPER_ADMIN`, `BRANCH_MANAGER`. Supporting: Guest/Member (public read).
- **Trigger:** Admin manages branches in `/admin/branches` or selects active branch in Topbar.
- **Preconditions:** `SUPER_ADMIN` (create/archive) or `BRANCH_MANAGER` (update own branch).
- **Postconditions:** Branch created/updated/archived; active branch context filters Admin views.
- **Main Flow:**
  1. `SUPER_ADMIN` creates branch (name, code, address, phone, openTime, closeTime, timezone, status).
  2. Branch becomes selectable in Branch Switcher and Public Website `/branches`.
- **Exception Flows:**
  - Archiving a branch with active subscriptions/upcoming classes -> block or require reassignment (soft-status `INACTIVE`, never hard delete).
- **Business Rules:** Unique branch code; default timezone `Asia/Ho_Chi_Minh`.
- **Data Touched:** `Branch`, `AuditLog`.
- **API / UI:** `GET/POST /api/v1/branches`, `GET/PUT/PATCH /api/v1/branches/:id`; `/admin/branches`, Public `/branches`.
- **AC & Tests:** Only `SUPER_ADMIN` can create/archive; `BRANCH_MANAGER` cannot edit another branch.

---

### UC-CORE-004 — Member Management & CSV Import (`CORE-004`)
- **Goal:** Create, search, update, soft-delete, and bulk-import members within authorized branch scope.
- **Actors:** Primary: `RECEPTIONIST`, `BRANCH_MANAGER`, `SUPER_ADMIN`.
- **Trigger:** Staff manages `/admin/members` or uploads CSV file.
- **Preconditions:** Authenticated staff with branch grant.
- **Postconditions:** `User(MEMBER)` + `Member` record created/updated under staff's authorized `branchId`; `AuditLog` written.
- **Main Flow:**
  1. Staff enters member info (fullName, email, phone, DOB, gender, homeBranchId, notes).
  2. Backend validates with Zod, verifies `homeBranchId` grant, creates `User` + `Member` + `qrToken` in transaction.
  3. For CSV import: preview validates row-by-row and returns valid/invalid rows before commit.
- **Exception Flows:**
  - Unauthenticated call -> `401` (fixes legacy security bug).
  - Duplicate email -> `409 EMAIL_EXISTS` (or row error in CSV).
  - Hard delete requested -> rejected; perform soft-delete (`deletedAt` + `status = CANCELLED`).
- **Business Rules:** Members belong to a home branch; financial/check-in history is never hard deleted.
- **Data Touched:** `User`, `Member`, `AuditLog`.
- **API / UI:** `GET/POST/PUT/DELETE /api/v1/members`, `POST /api/v1/members/import-preview`, `POST /api/v1/members/import`; `/admin/members`.
- **AC & Tests:** 401/403 tests, cross-branch isolation test, CSV malformed row test, soft-delete verification.

---

### UC-CORE-005 — Membership Plan Catalog (`CORE-005`)
- **Goal:** Publish and manage membership plans (Monthly, Quarterly, Session Pack, Drop-in) per branch or globally.
- **Actors:** Primary: `SUPER_ADMIN`, `BRANCH_MANAGER`. Supporting: `GUEST`, `MEMBER` (read).
- **Trigger:** Admin creates/updates plan or Guest/Member browses `/plans`.
- **Preconditions:** Valid price (> 0), valid `durationDays` (time-based) or `totalSessions` (session pack).
- **Postconditions:** Published plans appear on Public Website and checkout; archived plans hidden from new purchases while preserving existing subscriptions.
- **Exception Flows:** Deleting a plan referenced by existing subscriptions -> soft-archive (`isActive = false`), never hard delete.
- **Data Touched:** `Plan`, `AuditLog`.
- **API / UI:** `GET /api/v1/plans`, `POST/PUT/PATCH /api/v1/plans(/:id)`; `/admin/plans`, Public `/plans`.
- **AC & Tests:** Validation by `PlanType`, branch visibility filtering, archive preserves old subscriptions.

---

### UC-CORE-006 — Membership Subscription Lifecycle (`CORE-006`)
- **Goal:** Purchase, renew, activate, expire, and (manually) freeze/cancel member subscriptions.
- **Actors:** Primary: `MEMBER`, `RECEPTIONIST`, `BRANCH_MANAGER`. Supporting: `SYSTEM` (payment confirmation & expiry job).
- **Trigger:** Member/Receptionist initiates checkout or renewal.
- **Preconditions:** Active member, active plan available at target branch.
- **Postconditions:** Subscription created as `PENDING_PAYMENT`, transitions to `ACTIVE` ONLY after payment reaches `PAID`, with backend-computed `startDate`, `endDate`, `sessionsLeft`.
- **Alternate / Exception Flows:**
  - Renewal while active -> extends `endDate` from current `endDate` (or adds `sessionsLeft`).
  - Manual Freeze/Cancel (`ADR-010`) -> only `SUPER_ADMIN`/`BRANCH_MANAGER`, requires reason, writes `AuditLog`.
  - Payment fails/cancelled -> subscription remains `PENDING_PAYMENT` or `CANCELLED`, never `ACTIVE`.
- **Business Rules:** Never trust client-supplied dates/sessions/prices; expiry cron marks past-due subscriptions `EXPIRED`.
- **Data Touched:** `Membership`, `Payment`, `AuditLog`.
- **API / UI:** `POST /api/v1/subscriptions/checkout`, `GET /api/v1/subscriptions`, `PATCH /api/v1/subscriptions/:id/{freeze,cancel}`; `/member/membership`, `/admin/members/:id`.
- **AC & Tests:** Pending-to-active transition test, renewal date extension test, unauthorized freeze blocked (403).

---

### UC-CORE-007 — Payment Lifecycle & Reconciliation (`CORE-007`)
- **Goal:** Create payment orders, confirm VietQR/Cash payments (and future gateway webhooks idempotently), issue receipts, and handle manual refunds.
- **Actors:** Primary: `RECEPTIONIST`, `ACCOUNTANT`, `SUPER_ADMIN`, `MEMBER`, `SYSTEM` (webhook).
- **Trigger:** Checkout creates `PENDING` payment; staff confirms receipt or provider posts webhook.
- **Preconditions:** Valid `PENDING` payment record with unique `idempotencyKey`.
- **Postconditions:** Inside one DB transaction: `Payment → PAID` (`paidAt`, `confirmedById`), `Membership → ACTIVE`, `MemberVoucher → USED` + `VoucherRedemption` created (if voucher applied), `AuditLog` written.
- **Alternate / Exception Flows:**
  - Duplicate confirmation / duplicate webhook with same `idempotencyKey` -> return existing `PAID` result without re-running activation or voucher redemption.
  - Refund (`ADR-010`) -> `ACCOUNTANT` or `SUPER_ADMIN` only; requires reason; sets `Payment → REFUNDED`; writes `AuditLog`.
- **Business Rules:** Backend computes `subtotal`, `discountAmount`, `finalAmount`; integer VND (no float rounding bugs).
- **Data Touched:** `Payment`, `Membership`, `MemberVoucher`, `VoucherRedemption`, `AuditLog`.
- **API / UI:** `POST /api/v1/payments/:id/confirm`, `POST /api/v1/payments/webhook`, `POST /api/v1/payments/:id/refund`, `GET /api/v1/payments`; `/admin/payments`, `/member/payments`.
- **AC & Tests:** Idempotency test (2x confirm/webhook), RBAC test (`RECEPTIONIST` cannot refund), failed payment leaves subscription pending & voucher available.

---

### UC-CORE-008 — Check-in & Attendance (`CORE-008`)
- **Goal:** Validate member eligibility and record gym entry via QR scan or manual receptionist check-in.
- **Actors:** Primary: `RECEPTIONIST`, `BRANCH_MANAGER`, `SUPER_ADMIN`. Supporting: `MEMBER` (presents QR).
- **Trigger:** Receptionist scans member QR or selects member for manual check-in at `/admin/check-in`.
- **Preconditions:** Member has `ACTIVE` subscription valid for current branch and (if session pack) `sessionsLeft > 0`.
- **Postconditions:** `CheckIn` recorded with `branchId`, `method`, `checkedInById`; if session-based, `sessionsLeft` decremented atomically by 1.
- **Exception Flows:**
  - Expired/frozen/missing subscription -> `422 MEMBERSHIP_INACTIVE`.
  - Wrong branch -> `403 BRANCH_NOT_ELIGIBLE`.
  - Duplicate check-in within cooldown window (e.g., 30 minutes) -> `409 DUPLICATE_CHECKIN`.
  - Session pack with `sessionsLeft === 0` -> `422 NO_SESSIONS_LEFT`.
- **Data Touched:** `CheckIn`, `Membership`.
- **API / UI:** `POST /api/v1/checkins/qr`, `POST /api/v1/checkins/manual`, `GET /api/v1/checkins`; `/admin/check-in`, `/member/dashboard` (QR card).
- **AC & Tests:** Expired member blocked, duplicate within cooldown blocked, concurrent check-in never makes `sessionsLeft < 0`.

---

### UC-CORE-009 — Member Portal Foundation (`CORE-009`)
- **Goal:** Provide authenticated members a self-service dashboard backed 100% by real APIs.
- **Actors:** Primary: `MEMBER`.
- **Trigger:** Member opens `/member/*`.
- **Preconditions:** Authenticated `MEMBER`.
- **Postconditions:** Member views only own active plan, remaining days/sessions, QR code, upcoming bookings, voucher wallet, payment history, and notifications.
- **Business Rules:** Zero loyalty points screens/data (`ADR-004`); zero hardcoded mock data in production build.
- **API / UI:** `GET /api/v1/member/dashboard`, `/member/{dashboard,membership,vouchers,classes,payments,profile}`.
- **AC & Tests:** Member A cannot view Member B data; loading/empty/error states verified.

---

### UC-CORE-010 — Admin Operational Foundation (`CORE-010`)
- **Goal:** Provide branch-aware Admin Dashboard shell, navigation per role, and real operational metrics.
- **Actors:** Primary: `SUPER_ADMIN`, `BRANCH_MANAGER`, `RECEPTIONIST`, `ACCOUNTANT`, `TRAINER`.
- **Trigger:** Staff opens `/admin/*`.
- **Preconditions:** Authenticated non-member role.
- **Postconditions:** Navigation hides unauthorized sections; Branch Switcher scopes all API calls; Recharts visualizations render real aggregated data.
- **API / UI:** `GET /api/v1/reports/overview`; `/admin/dashboard`, `/admin/reports`.
- **AC & Tests:** Role-specific sidebar rendering, branch switcher invalidates queries, KPIs match DB totals.

---

### UC-CORE-011 — Voucher Wallet & Redemption (`CORE-011`, plus `COM-008/009`)
- **Goal:** Manage promotions/vouchers, display member voucher wallet, preview discount at checkout, and redeem atomically only on verified payment.
- **Actors:** Primary: `MEMBER`, `SUPER_ADMIN`, `BRANCH_MANAGER`, `ACCOUNTANT`. Supporting: `SYSTEM` (payment TX).
- **Trigger:** Admin issues voucher; Member views wallet or applies voucher at checkout.
- **Preconditions:** Promotion & Voucher active, within validity dates, eligible for selected plan & branch, usage limit not exceeded, `MemberVoucher.status === AVAILABLE`.
- **Postconditions:** Preview returns backend-calculated discount without consuming voucher; on `Payment → PAID`, atomic transaction sets `MemberVoucher → USED`, increments `Voucher.usedCount` (guarded by `usedCount < maxUses`), and inserts `VoucherRedemption`.
- **Exception Flows:**
  - Expired / wrong plan / wrong branch / already used / quota reached -> `422 VOUCHER_INELIGIBLE` with clear Vietnamese reason.
  - Stacking > 1 voucher -> rejected (`ADR-010`: max 1 voucher/order).
  - Concurrent redemption of last voucher slot -> DB lock / conditional update ensures only 1 succeeds; second gets `409 VOUCHER_EXHAUSTED`.
  - Payment fails -> voucher stays `AVAILABLE`.
- **Business Rules:** Completely replaces Loyalty Points (`ADR-004`).
- **Data Touched:** `Promotion`, `Voucher`, `MemberVoucher`, `VoucherRedemption`, `Payment`.
- **API / UI:** `GET /api/v1/vouchers/wallet`, `POST /api/v1/vouchers/preview`, `CRUD /api/v1/admin/{promotions,vouchers}`; `/member/vouchers`, `/admin/vouchers`.
- **AC & Tests:** All 8 mandatory QA lock checks (expired, wrong plan, quota limit, 2-user race condition, failed payment preservation, duplicate callback idempotency, unauthorized API 403, UI-DB parity).

---

### UC-CORE-012 — Audit Trail (`CORE-012`)
- **Goal:** Record immutable, queryable audit logs for all security-sensitive and financial actions.
- **Actors:** Primary: `SUPER_ADMIN`, `BRANCH_MANAGER`, `ACCOUNTANT`. Supporting: `SYSTEM` (internal logger).
- **Trigger:** Role/branch grant change, branch create/archive, member create/soft-delete, plan price change, payment confirm/refund, manual subscription freeze/cancel, voucher campaign edit, denied cross-branch access.
- **Preconditions:** Triggering mutation executed.
- **Postconditions:** Append-only `AuditLog` row persisted (`actorId`, `actorRole`, `branchId`, `action`, `entityType`, `entityId`, `beforeJson`, `afterJson`, `outcome`, `createdAt`).
- **Business Rules:** Append-only — no update/delete API endpoints exist for `AuditLog`.
- **API / UI:** `GET /api/v1/audit-logs` (filter by branch, actor, action, date range); `/admin/audit-logs`.
- **AC & Tests:** Verify log written on sensitive actions; verify `BRANCH_MANAGER` only sees own branch logs; verify no delete/edit route exists.

---

## 3. MVP COMMON Use Cases Summary (Expanded in Sprint 2–4 Specs)
- **`COM-002/003` (Classes & Schedules):** `SUPER_ADMIN`/`BRANCH_MANAGER` manage class categories and branch schedules; prevent trainer/room overlap.
- **`COM-004/005` (Class Booking & Attendance):** `MEMBER`/`RECEPTIONIST` book within active plan & atomic capacity; auto-`WAITLISTED` when full; free cancel ≥ 4h before start with FIFO waitlist promotion (`ADR-010`); `TRAINER`/`RECEPTIONIST` record attendance for assigned sessions.
- **`COM-010` (Notifications):** Automated expiry & class reminders (deduplicated daily cron) + in-app notification bell.
- **`COM-013` (Operational Reports):** Branch-scoped revenue, member health, class utilization, and voucher impact reports.
