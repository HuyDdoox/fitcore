# RBAC & Branch Scope Matrix — Gym (`ADR-008`, `ADR-010`)

> **Status:** Draft from Task 02 — awaiting Product Owner approval.
> **Enforcement rule:** Every permission and branch scope below MUST be enforced at the Express API and Prisma query boundary. UI hiding is never authorization. Never trust a client-supplied `branchId` without verifying the actor's `UserBranchRole` grants.

---

## 1. Role Definitions & Scope Levels

| Role | Code | Default Scope | Legacy Mapping (`ADR-008`) |
|---|---|---|---|
| Super Admin | `SUPER_ADMIN` | `GLOBAL` (all branches) | `OWNER` |
| Branch Manager | `BRANCH_MANAGER` | `ASSIGNED_BRANCH` (1..N assigned branches) | New |
| Receptionist | `RECEPTIONIST` | `ASSIGNED_BRANCH` (assigned branch(es)) | `STAFF` |
| Accountant | `ACCOUNTANT` | `ASSIGNED_BRANCH` or `GLOBAL` (per grant) | New |
| Trainer / PT | `TRAINER` | `ASSIGNED_CLASS` (assigned branch + own sessions) | `TRAINER` |
| Member | `MEMBER` | `OWN_RECORD` (own profile/subscriptions/bookings/vouchers) | `MEMBER` |
| Guest | `GUEST` | `PUBLIC` (unauthenticated read of published catalog + auth endpoints) | — |
| System / Webhook | `SYSTEM` | Verified signature / internal cron context | — |

### Scope Legend
- **`G`** = Global (all branches)
- **`B`** = Assigned Branch(es) only (`branchId ∈ actor.branchIds`)
- **`A`** = Assigned Classes / Members only (for `TRAINER`)
- **`O`** = Own record only (`userId === actor.id` or `memberId === actor.memberId`)
- **`P`** = Public published records only (`isActive = true`, non-sensitive fields)
- **`—`** = Denied (`403 Forbidden` or `401 Unauthorized` for Guest)

---

## 2. Action-Level Role–Permission Matrix

| Resource / Module | Action | `SUPER_ADMIN` | `BRANCH_MANAGER` | `RECEPTIONIST` | `ACCOUNTANT` | `TRAINER` | `MEMBER` | `GUEST` |
|---|---|---|---|---|---|---|---|---|
| **Branches (`CORE-003`)** | View list / detail | G | B | B | B/G | B | P | P |
| | Create / Archive branch | G | — | — | — | — | — | — |
| | Update branch profile/hours | G | B | — | — | — | — | — |
| **Users & Role Grants (`CORE-002`)** | View staff list | G | B | — | — | — | — | — |
| | Assign `SUPER_ADMIN` / `ACCOUNTANT` | G | — | — | — | — | — | — |
| | Assign `RECEPTIONIST` / `TRAINER` to branch | G | B | — | — | — | — | — |
| | Deactivate staff account | G | B (non-admin) | — | — | — | — | — |
| **Members (`CORE-004`)** | List / Search / View detail | G | B | B | B/G (billing view) | A (class roster) | O | — |
| | Create / Update member | G | B | B | — | — | O (self profile) | — |
| | Soft-delete / Suspend member | G | B | — | — | — | — | — |
| | Import CSV / Export CSV | G | B | B (import only) | B/G (export only) | — | — | — |
| **Plans (`CORE-005`)** | View active catalog | G | B | B | B/G | B | P | P |
| | Create / Update / Publish / Archive plan | G | B (branch plan) | — | — | — | — | — |
| **Subscriptions (`CORE-006`)** | View subscriptions | G | B | B | B/G | — | O | — |
| | Create purchase / renewal (`PENDING_PAYMENT`) | G | B | B | — | — | O | — |
| | Manual Freeze / Cancel (with AuditLog, `ADR-010`) | G | B | — | — | — | — | — |
| **Payments & Invoices (`CORE-007`)** | View payments / invoices | G | B | B (own branch) | B/G | — | O | — |
| | Record Cash / Bank Transfer payment | G | B | B | B/G | — | — | — |
| | Confirm / Reconcile payment (`PAID`) | G | B | B (cash/VietQR) | B/G | — | — | — |
| | Process Manual Refund (with AuditLog, `ADR-010`) | G | — | — | B/G | — | — | — |
| | Export financial CSV | G | B | — | B/G | — | — | — |
| **Promotions & Vouchers (`CORE-011`, `COM-008/009`)** | View promotions / admin vouchers | G | B | B (read-only) | B/G | — | — | — |
| | Create / Edit / Publish / Deactivate | G | B (branch promo) | — | — | — | — | — |
| | Issue `MemberVoucher` to member | G | B | B (eligible promo) | — | — | — | — |
| | View Member Voucher Wallet | G | B | B | B/G | — | O | — |
| | Apply voucher at checkout (preview) | G | B | B | — | — | O | — |
| | Mark `VoucherRedemption` (`USED`) | **SYSTEM / Payment TX only** (never direct client call) | — | — | — | — | — | — |
| **Classes & Schedules (`COM-002/003`)** | View classes & schedule | G | B | B | — | B | P | P |
| | Create / Update / Cancel session | G | B | — | — | — | — | — |
| **Bookings & Attendance (`COM-004/005`)** | Book / Cancel class (4h rule, `ADR-010`) | G | B | B | — | — | O | — |
| | View session roster | G | B | B | — | A | — | — |
| | Mark class attendance (`ATTENDED`/`NO_SHOW`) | G | B | B | — | A | — | — |
| **Check-in (`CORE-008`)** | Scan QR / Manual check-in | G | B | B | — | — | — | — |
| | View own QR code & check-in history | G | B | B | — | — | O | — |
| **Reports (`CORE-010`, `COM-013`)** | Operational KPIs (members/classes/check-ins) | G | B | — | B/G | — | — | — |
| | Financial & Voucher impact reports | G | B | — | B/G | — | — | — |
| **Notifications (`COM-010`)** | View / Mark own notifications read | O | O | O | O | O | O | — |
| **Personal Training 1:1 (`COM-006`)** | Book / Cancel own PT slot | G | B | — | — | A (confirm/complete own) | O | — |
| **Trainer Portal (`/api/trainer/*`)** | View own sessions, clients, log InBody progress | G | B | — | — | A (assigned clients/sessions) | O (read own progress) | — |
| **Staff HR (`/api/staff/*`)** | Create/Update `SUPER_ADMIN`/`BRANCH_MANAGER`/`ACCOUNTANT` | G | — (`403`) | — | — | — | — | — |
| | Create/Update `RECEPTIONIST`/`TRAINER` in branch | G | B | — | — | — | — | — |
| **Homepage CMS & Reviews (`COM-014`)** | Manage banners & moderate reviews (`PUBLISHED`/`HIDDEN`/`isFeatured`) | G | B | — | — | — | P (post verified review) | P (read) |
| **Audit Trail (`CORE-012`)** | View audit logs | G | B | — | B/G (finance) | — | — | — |
| | Modify / Delete audit logs | **NEVER (append-only)** | — | — | — | — | — | — |

---

## 3. Sensitive Fields Access Policy

| Field / Data | Visible To | Never Exposed To | Notes |
|---|---|---|---|
| `User.passwordHash`, refresh tokens | Server only | All API responses & logs | Never select in Prisma DTOs |
| `Member.qrToken` | `MEMBER` (own), `RECEPTIONIST` / `BRANCH_MANAGER` / `SUPER_ADMIN` (verification) | `TRAINER`, `ACCOUNTANT`, `GUEST`, other members | Rotatable / validated server-side |
| `Member.phone`, `email`, `dateOfBirth`, `notes` | `SUPER_ADMIN`, `BRANCH_MANAGER`, `RECEPTIONIST`, `MEMBER` (own) | `GUEST`; `TRAINER` sees `fullName` + fitness notes only | Mask/omit PII in trainer roster DTO |
| `Payment` webhook payload & `idempotencyKey` | `SUPER_ADMIN`, `ACCOUNTANT`, server | `MEMBER`, `TRAINER`, `RECEPTIONIST`, `GUEST` | Raw provider payloads stay server-side |
| `AuditLog` (`beforeJson`, `afterJson`, `ipAddress`) | `SUPER_ADMIN` (G), `BRANCH_MANAGER` (B), `ACCOUNTANT` (finance B/G) | `MEMBER`, `TRAINER`, `RECEPTIONIST`, `GUEST` | Append-only; never expose secrets inside JSON |

---

## 4. Mandatory API & Data Boundary Security Tests (Sprint 1 Gate)

Every protected endpoint MUST pass automated tests for:
1. **Unauthenticated (`401`):** Missing/expired/malformed Bearer token returns `401 UNAUTHORIZED` (specifically fixes legacy open `/api/v1/members/*`).
2. **Wrong Role (`403`):** `MEMBER` calling `/admin/*` or `POST /plans`, `RECEPTIONIST` calling `POST /payments/:id/refund` or `POST /branches`, `TRAINER` calling `POST /members` -> `403 FORBIDDEN`.
3. **Cross-Branch IDOR (`403` / `404`):** `BRANCH_MANAGER` or `RECEPTIONIST` assigned to Branch A attempting to read/update/check-in/record payment for a Member or Session in Branch B (even if passing `branchId=B` in body/query) -> rejected at backend.
4. **Cross-Member IDOR (`403`):** Member A requesting Member B's `/subscriptions`, `/vouchers`, `/payments`, `/bookings`, or applying Member B's `MemberVoucher` -> `403 FORBIDDEN`.
5. **Privilege Escalation Prevention:** `BRANCH_MANAGER` attempting to create/promote a `SUPER_ADMIN` or assign themselves to an unassigned branch -> `403 FORBIDDEN`.
6. **Direct Voucher Redemption Block:** No public/member endpoint may directly set `MemberVoucher.status = USED`; only the server-side payment confirmation transaction can transition it.
