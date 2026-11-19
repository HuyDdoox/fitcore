# ERD, Data Dictionary & Database Design — Gym (Task 03)

> **Status:** Design specification (Task 03) — awaiting Product Owner approval. **No migrations or `schema.prisma` changes have been executed yet.**
> **Aligned with:** `ADR-003` (Supabase PostgreSQL + Prisma 5.22), `ADR-004` (Voucher replaces Loyalty), `ADR-008` (6 roles + multi-branch), `ADR-010` (MVP scope & 5 policies), `docs/RBAC_MATRIX.md`.
> **Legacy reference:** Replaces single-gym 12-model layout in `apps/api/src/prisma/schema.prisma` and `docs/erd.md`.

---

## 1. Conceptual ERD (21 MVP Entities)

```mermaid
erDiagram
    Branch ||--o{ UserBranchRole : scopes
    User ||--o{ UserBranchRole : has_grants
    User ||--o| Member : profile
    User ||--o| Trainer : profile
    Branch ||--o{ Member : home_branch
    Branch ||--o{ Plan : offers
    Branch ||--o{ GymClass : hosts
    Branch ||--o{ CheckIn : records
    Branch ||--o{ Payment : settles

    Member ||--o{ Membership : subscribes
    Plan ||--o{ Membership : defines
    Membership ||--o{ SubscriptionEvent : history
    Membership ||--o{ Payment : billed_by
    Payment ||--o{ Refund : reversed_by

    Promotion ||--o{ Voucher : issues
    Voucher ||--o{ MemberVoucher : assigned_to
    Member ||--o{ MemberVoucher : holds
    MemberVoucher ||--o| VoucherRedemption : consumed_in
    Payment ||--o| VoucherRedemption : applies

    ClassCategory ||--o{ GymClass : groups
    GymClass ||--o{ ClassSession : schedules
    Trainer ||--o{ ClassSession : instructs
    ClassSession ||--o{ Booking : receives
    Member ||--o{ Booking : books
    Member ||--o{ CheckIn : checks_in
    Member ||--o{ Notification : receives
    User ||--o{ AuditLog : performs
```

---

## 2. Data Dictionary & Deletion Policy

> **Global Conventions:**
> - **Primary keys:** `String @id @default(cuid())` (consistent with existing Prisma schema).
> - **Money:** Integer VND (`Int`, `>= 0`) — zero floating-point rounding drift.
> - **Timestamps:** PostgreSQL `TIMESTAMPTZ` (stored UTC; rendered in `Branch.timezone`, default `Asia/Ho_Chi_Minh`).
> - **Deletion policy:** **NO `onDelete: Cascade`** on financial, attendance, voucher, or audit tables (fixes legacy data-loss risk). Business entities use soft-delete (`deletedAt DateTime?`) or status (`ARCHIVED` / `INACTIVE`).

### A. Identity, 6-Role RBAC & Multi-Branch
| Entity | Key Columns & Types | Constraints / Delete Policy |
|---|---|---|
| `Branch` | `id`, `code` (unique), `name`, `address`, `phone?`, `openTime?`, `closeTime?`, `timezone` (`Asia/Ho_Chi_Minh`), `status` (`ACTIVE\|INACTIVE`), `deletedAt?`, `createdAt`, `updatedAt` | `@@unique([code])`; Soft-delete / `RESTRICT` |
| `User` | `id`, `email` (unique), `passwordHash`, `fullName`, `phone?`, `role` (`Role` 6-enum), `isActive`, `refreshTokenHash?`, `deletedAt?`, `createdAt`, `updatedAt` | `@@unique([email])`; Soft-delete (`isActive=false`, `deletedAt`) |
| `UserBranchRole` | `id`, `userId` (FK→`User`), `branchId` (FK→`Branch`), `role` (`Role`), `createdAt` | `@@unique([userId, branchId])`; `RESTRICT` |
| `Member` | `id`, `userId` (unique FK→`User`), `homeBranchId` (FK→`Branch`), `dateOfBirth?`, `gender?`, `notes?`, `status` (`MemberStatus`), `qrToken` (unique), `joinedAt`, `deletedAt?`, `updatedAt` | `@@unique([userId])`, `@@unique([qrToken])`; Soft-delete |
| `Trainer` | `id`, `userId` (unique FK→`User`), `branchId` (FK→`Branch`), `specialty?`, `bio?`, `isActive`, `deletedAt?`, `createdAt`, `updatedAt` | `@@unique([userId])`; Soft-delete |

### B. Membership & Subscriptions
| Entity | Key Columns & Types | Constraints / Delete Policy |
|---|---|---|
| `Plan` | `id`, `branchId?` (FK→`Branch`, `null` = all branches), `name`, `type` (`PlanType`), `price` (Int VND), `durationDays?`, `totalSessions?`, `description?`, `isActive`, `deletedAt?`, `createdAt`, `updatedAt` | Index `[branchId, isActive]`; Archive only (`RESTRICT`) |
| `Membership` | `id`, `memberId` (FK→`Member`), `planId` (FK→`Plan`), `branchId` (FK→`Branch`), `priceSnapshot` (Int), `startDate`, `endDate?`, `sessionsLeft?`, `status` (`MembershipStatus`), `createdAt`, `updatedAt` | Index `[memberId, status]`, `[branchId, status, endDate]`; `RESTRICT` |
| `SubscriptionEvent` | `id`, `membershipId` (FK→`Membership`), `type` (`CREATED\|ACTIVATED\|RENEWED\|FROZEN\|UNFROZEN\|EXPIRED\|CANCELLED`), `actorId?` (FK→`User`), `reason?`, `metaJson?`, `createdAt` | Append-only; `RESTRICT` |

### C. Commerce, Payments & Refunds
| Entity | Key Columns & Types | Constraints / Delete Policy |
|---|---|---|
| `Payment` | `id`, `invoiceCode` (unique), `membershipId` (FK→`Membership`), `branchId` (FK→`Branch`), `memberId` (FK→`Member`), `subtotalAmount` (Int), `discountAmount` (Int default 0), `finalAmount` (Int), `method` (`PaymentMethod`), `status` (`PaymentStatus`), `idempotencyKey` (unique), `providerRef?` (unique), `appliedMemberVoucherId?` (FK→`MemberVoucher`), `createdById` (FK→`User`), `confirmedById?` (FK→`User`), `paidAt?`, `note?`, `createdAt`, `updatedAt` | Fixes legacy missing FK on `createdById`; `@@unique([idempotencyKey])`, `@@unique([invoiceCode])`; `RESTRICT` |
| `Refund` | `id`, `paymentId` (FK→`Payment`), `amount` (Int), `reason`, `status` (`PENDING\|COMPLETED\|REJECTED`), `processedById` (FK→`User`), `processedAt?`, `createdAt` | Append-only financial record; `RESTRICT` |

### D. Promotions & Voucher System (Replaces Loyalty Points — `ADR-004`)
| Entity | Key Columns & Types | Constraints / Delete Policy |
|---|---|---|
| `Promotion` | `id`, `branchId?` (FK→`Branch`, `null` = global), `name`, `description?`, `startsAt`, `endsAt`, `isActive`, `deletedAt?`, `createdAt`, `updatedAt` | Index `[branchId, isActive, startsAt, endsAt]` |
| `Voucher` | `id`, `promotionId` (FK→`Promotion`), `code` (unique), `discountType` (`PERCENT\|FIXED`), `discountValue` (Int), `maxDiscountAmount?` (Int), `minOrderAmount` (Int default 0), `eligiblePlanIds` (`String[]`), `maxUses` (Int), `usedCount` (Int default 0), `perMemberLimit` (Int default 1), `validFrom`, `validTo`, `isActive`, `createdAt`, `updatedAt` | `@@unique([code])`; check `usedCount <= maxUses` via atomic conditional update |
| `MemberVoucher` | `id`, `voucherId` (FK→`Voucher`), `memberId` (FK→`Member`), `status` (`AVAILABLE\|USED\|EXPIRED\|REVOKED`), `assignedAt`, `expiresAt`, `usedAt?` | Index `[memberId, status]`; max 1 active voucher applied per payment (`ADR-010`) |
| `VoucherRedemption` | `id`, `memberVoucherId` (unique FK→`MemberVoucher`), `voucherId` (FK→`Voucher`), `paymentId` (unique FK→`Payment`), `memberId` (FK→`Member`), `discountApplied` (Int), `redeemedAt` | `@@unique([memberVoucherId])` & `@@unique([paymentId])` — **DB-level guarantee against double redemption**; `RESTRICT` |

### E. Classes, Bookings, Check-ins & Cross-Cutting
| Entity | Key Columns & Types | Constraints / Delete Policy |
|---|---|---|
| `ClassCategory` | `id`, `name` (unique), `description?`, `isActive`, `createdAt` | Soft-archive |
| `GymClass` | `id`, `branchId` (FK→`Branch`), `categoryId?` (FK→`ClassCategory`), `name`, `description?`, `capacity`, `durationMin`, `requiresSession` (Bool), `isActive`, `deletedAt?`, `createdAt`, `updatedAt` | Index `[branchId, isActive]` |
| `ClassSession` | `id`, `branchId` (FK→`Branch`), `classId` (FK→`GymClass`), `trainerId?` (FK→`Trainer`), `room?`, `startsAt`, `endsAt`, `capacity`, `bookedCount` (Int default 0), `status` (`SCHEDULED\|CANCELLED\|COMPLETED`), `createdAt`, `updatedAt` | Index `[branchId, startsAt]`, `[trainerId, startsAt]` |
| `Booking` | `id`, `memberId` (FK→`Member`), `sessionId` (FK→`ClassSession`), `status` (`BOOKED\|WAITLISTED\|ATTENDED\|NO_SHOW\|CANCELLED`), `waitlistPosition?` (Int), `cancelledAt?`, `attendanceMarkedById?` (FK→`User`), `createdAt`, `updatedAt` | `@@unique([memberId, sessionId])`; Index `[sessionId, status, waitlistPosition]` |
| `CheckIn` | `id`, `memberId` (FK→`Member`), `branchId` (FK→`Branch`), `membershipId` (FK→`Membership`), `method` (`QR\|MANUAL`), `checkedInById?` (FK→`User`), `note?`, `createdAt` | **Drops broken legacy `@@unique([memberId, createdAt])`**; adds index `[memberId, createdAt]` + service-level cooldown check (30 min) inside transaction |
| `Notification` | `id`, `userId` (FK→`User`), `type` (`NotificationType`), `title`, `content`, `dedupeKey?` (unique), `isRead` (Bool), `sentAt` | `@@unique([dedupeKey])` prevents duplicate daily cron reminders |
| `AuditLog` | `id`, `actorId?` (FK→`User`), `actorRole?`, `branchId?` (FK→`Branch`), `action`, `entityType`, `entityId?`, `outcome` (`SUCCESS\|DENIED\|FAILED`), `beforeJson?`, `afterJson?`, `ipAddress?`, `createdAt` | Append-only; Index `[branchId, createdAt]`, `[entityType, entityId]` |

---

## 3. Status Enums & Allowed State Transitions

- **`Role`:** `SUPER_ADMIN | BRANCH_MANAGER | RECEPTIONIST | TRAINER | ACCOUNTANT | MEMBER`
- **`MembershipStatus`:** `PENDING_PAYMENT → ACTIVE → EXPIRED | FROZEN | CANCELLED`; `FROZEN → ACTIVE | CANCELLED`; `PENDING_PAYMENT → CANCELLED`.
- **`PaymentStatus`:** `PENDING → PAID | FAILED | CANCELLED`; `PAID → REFUNDED` (`ACCOUNTANT`/`SUPER_ADMIN` only).
- **`MemberVoucherStatus`:** `AVAILABLE → USED` (Payment TX only) `| EXPIRED | REVOKED`.
- **`BookingStatus`:** `BOOKED → ATTENDED | NO_SHOW | CANCELLED`; `WAITLISTED → BOOKED` (FIFO auto-promotion) `| CANCELLED`.

---

## 4. Concurrency, Idempotency & Supabase RLS Strategy

1. **Payment Confirmation & Voucher Redemption (Single `prisma.$transaction`):**
   - Check `Payment.status`: if already `PAID` with matching `idempotencyKey`, return existing result (idempotent).
   - Conditional atomic update on `Voucher`: `UPDATE "Voucher" SET "usedCount" = "usedCount" + 1 WHERE id = $1 AND "usedCount" < "maxUses"` (0 rows affected → rollback `409 VOUCHER_EXHAUSTED`).
   - Conditional update on `MemberVoucher`: `WHERE id = $1 AND status = 'AVAILABLE'` → `USED`.
   - Insert `VoucherRedemption` (unique on `memberVoucherId` & `paymentId`), set `Payment → PAID`, set `Membership → ACTIVE`, write `SubscriptionEvent` + `AuditLog`.
2. **Class Booking Atomic Capacity:** `UPDATE "ClassSession" SET "bookedCount" = "bookedCount" + 1 WHERE id = $1 AND "bookedCount" < capacity`; if 0 rows affected → create `Booking(WAITLISTED)` with next `waitlistPosition`.
3. **Supabase RLS & Prisma Connections:**
   - Enable RLS on all business tables with **default-deny for `anon` / `authenticated` PostgREST roles** so browser clients can never bypass Express.
   - Express connects via Prisma using `DATABASE_URL` (Supabase Transaction/Session Pooler) at runtime and `DIRECT_URL` (direct port 5432) exclusively for `prisma migrate deploy` in Dev/Staging.
   - Never expose Supabase `service_role` key to Next.js client bundles.

---

## 5. Legacy → Target Migration & Rollback Plan

| Legacy Table / Field | Target Transform | Risk & Mitigation |
|---|---|---|
| `Gym` (single tenant) | Migrate each `Gym` row into a default `Branch` (`code = 'MAIN'`) | Preserve `id` so existing FKs map cleanly |
| `User.role` (`OWNER`, `STAFF`) | Map `OWNER → SUPER_ADMIN`, `STAFF → RECEPTIONIST`; insert `UserBranchRole` rows for existing staff | Run inside single transactional SQL migration |
| `Member.gymId`, `Plan.gymId`, `GymClass.gymId` | Rename/backfill to `homeBranchId` / `branchId` | Verify zero NULL/orphan rows before `NOT NULL` |
| `Payment.createdById` (raw String) | Backfill/verify against `User.id`, then add FK constraint | Check orphans before adding FK; abort if orphan found |
| `CheckIn @@unique([memberId, createdAt])` | Drop unique index; replace with composite index `[memberId, createdAt]` | Non-destructive index swap |
| New tables (`Branch`, `UserBranchRole`, `Promotion`, `Voucher`, `MemberVoucher`, `VoucherRedemption`, `Refund`, `SubscriptionEvent`, `ClassCategory`, `AuditLog`) | Purely additive `CREATE TABLE` | Zero impact on existing data |
| Commercial extension tables (`HomeBanner`, `Review`, `PtBooking`) | Purely additive `CREATE TABLE` (recorded in `0001_init/migration.sql`) | Powers Homepage CMS, verified buyer reviews (`SERVICE`/`TRAINER`), and 1:1 PT scheduling with 2-way Member↔Trainer sync |

**Safe Execution & Rollback:**
1. Backup current Postgres DB (`pg_dump`) before any migration.
2. Create baseline migration + upgrade migration on **local Docker Postgres & Staging Supabase** first; never run `migrate dev` or destructive reset on Production.
3. Rollback plan: restore snapshot on Dev/Staging or apply forward-fix down script (never drop financial/audit tables once live).
