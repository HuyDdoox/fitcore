# End-to-End Workflows & State Machines — Gym (Task 04)

> **Status:** Design specification (Task 04) — awaiting Product Owner approval. **No code edits.**
> **Cross-checked against:** `docs/USE_CASES.md`, `docs/RBAC_MATRIX.md`, `docs/ERD_BASELINE.md`, `ADR-008` (6 roles + multi-branch), `ADR-010` (5 policies).

---

## 1. Core State Machines (Allowed & Forbidden Transitions)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PENDING_PAYMENT: Checkout
    PENDING_PAYMENT --> ACTIVE: Payment PAID (TX)
    PENDING_PAYMENT --> CANCELLED: Timeout / Cancel
    ACTIVE --> EXPIRED: Daily Cron (endDate passed / 0 sessions)
    ACTIVE --> FROZEN: Manual Freeze (BM/SA + AuditLog)
    FROZEN --> ACTIVE: Manual Unfreeze (BM/SA + AuditLog)
    ACTIVE --> CANCELLED: Manual Cancel (BM/SA + AuditLog)
    FROZEN --> CANCELLED: Manual Cancel (BM/SA + AuditLog)
```

| Entity | Allowed Transitions | Explicitly Forbidden Transitions |
|---|---|---|
| **`MembershipStatus`** | `PENDING_PAYMENT → ACTIVE \| CANCELLED`; `ACTIVE → EXPIRED \| FROZEN \| CANCELLED`; `FROZEN → ACTIVE \| CANCELLED` | `PENDING_PAYMENT → FROZEN`; `EXPIRED → ACTIVE` (must create renewal); `CANCELLED → *` |
| **`PaymentStatus`** | `PENDING → PAID \| FAILED \| CANCELLED`; `PAID → REFUNDED` (`ACCOUNTANT`/`SUPER_ADMIN` only) | `PAID → PENDING`; `FAILED → PAID` (create new payment); `REFUNDED → *` |
| **`MemberVoucherStatus`** | `AVAILABLE → USED` (Payment `PAID` TX only); `AVAILABLE → EXPIRED` (cron); `AVAILABLE → REVOKED` (Admin) | `USED → AVAILABLE` (without approved Phase 2 restoration); `EXPIRED/REVOKED → USED`; direct client call setting `USED` |
| **`BookingStatus`** | `BOOKED → ATTENDED \| NO_SHOW \| CANCELLED`; `WAITLISTED → BOOKED` (FIFO) `\| CANCELLED` | `CANCELLED → BOOKED`; `ATTENDED → CANCELLED`; `NO_SHOW → ATTENDED` (except Manager/Trainer correction with `AuditLog`) |

---

## 2. Detailed Core Workflows

### WF-001 — Registration, Authentication & HttpOnly Refresh (`CORE-001`, `CORE-002`)
- **Trigger & Actors:** `GUEST` registers/logs in; any authenticated role refreshes or logs out.
- **Preconditions:** Unique email for register; `User.isActive = true` & `deletedAt = null` for login.
- **Main Path:**
  1. Client submits Zod-validated credentials to `POST /api/v1/auth/login` (or `/register`).
  2. Express verifies bcrypt hash, loads `UserBranchRole[]`, generates short-lived Access JWT (`15m`, contains `userId`, `role`, `branchIds`) + Refresh Token (`7d`), hashes refresh token in `User.refreshTokenHash`, sets `HttpOnly; Secure; SameSite=Lax` cookie (`ADR-010`).
  3. Next.js receives user DTO and redirects: `MEMBER → /member/dashboard`, staff roles → `/admin/dashboard`.
- **Exceptions / Recovery:** Expired Access JWT → Axios/Fetch interceptor calls `POST /api/v1/auth/refresh` once (mutex queue prevents parallel refresh storms); if refresh fails → clear memory state + redirect `/login`. Invalid credentials → `401 INVALID_CREDENTIALS`.
- **Transaction & Audit:** Register creates `User` + `Member` + `qrToken` in 1 `$transaction`; login failure/role change writes `AuditLog`.
- **Negative Tests:** Tampered JWT, inactive user login (`403`), refresh token reuse after logout (`401`).

---

### WF-002 — Membership Purchase & Checkout with Optional Voucher (`CORE-005`, `CORE-006`, `CORE-011`)
- **Trigger & Actors:** `MEMBER` (Member Portal/Public) or `RECEPTIONIST`/`BRANCH_MANAGER` (counter sale).
- **Preconditions & Scope:** Active member, active `Plan` valid for `branchId`; staff must hold grant for `branchId`.
- **Main Path:**
  1. Client selects `planId`, `branchId`, optional `memberVoucherId` (max 1 — `ADR-010`), and generates client `idempotencyKey` (UUID).
  2. `POST /api/v1/vouchers/preview` validates voucher eligibility server-side and returns `subtotal`, `discountAmount`, `finalAmount` (read-only, **does NOT mark voucher `USED`**).
  3. `POST /api/v1/subscriptions/checkout` re-validates plan & voucher on server and creates in **1 `$transaction`**:
     - `Membership(status = PENDING_PAYMENT, priceSnapshot = plan.price)`
     - `Payment(status = PENDING, subtotalAmount, discountAmount, finalAmount, appliedMemberVoucherId, idempotencyKey, invoiceCode)`
     - `SubscriptionEvent(type = CREATED)`
  4. UI renders VietQR / payment instructions or counter payment confirmation prompt.
- **Exceptions / Timeout / Retry:** Duplicate submit with same `idempotencyKey` returns existing `PENDING` Payment. Unpaid order expires after 24h (cron marks `Payment → CANCELLED`, `Membership → CANCELLED`; voucher remains `AVAILABLE`).
- **Negative Tests:** Client tampers `finalAmount = 0` (ignored, server recomputes); applying 2 vouchers (`400`); applying another member's voucher (`403`).

---

### WF-003 — Payment Confirmation, Subscription Activation & Atomic Voucher Redemption (`CORE-006`, `CORE-007`, `CORE-011`)
- **Trigger & Actors:** `RECEPTIONIST`/`ACCOUNTANT`/`BRANCH_MANAGER`/`SUPER_ADMIN` confirms Cash/VietQR (`POST /api/v1/payments/:id/confirm`), OR Phase 2 `SYSTEM` webhook (`POST /api/v1/payments/webhook` with verified HMAC signature).
- **Preconditions & Scope:** `Payment` exists in actor's authorized `branchId`; `Payment.status === PENDING` (or already `PAID` for idempotent retry).
- **Atomic Transaction Boundary (Single `prisma.$transaction`):**
  1. **Idempotency check:** If `Payment.status === PAID` → immediately return `200` with existing receipt (zero side effects).
  2. **Voucher lock & redemption (if `appliedMemberVoucherId` present):**
     - Conditional update: `Voucher.usedCount = usedCount + 1 WHERE id = ? AND usedCount < maxUses AND isActive = true AND now BETWEEN validFrom AND validTo`. If 0 rows → rollback `409 VOUCHER_EXHAUSTED`.
     - Conditional update: `MemberVoucher.status = USED, usedAt = now WHERE id = ? AND status = 'AVAILABLE'`. If 0 rows → rollback `409 VOUCHER_ALREADY_USED`.
     - Insert `VoucherRedemption(memberVoucherId, voucherId, paymentId, memberId, discountApplied)` (DB unique on `memberVoucherId` & `paymentId`).
  3. **Payment finalize:** Update `Payment(status = PAID, paidAt = now, confirmedById)`.
  4. **Subscription activate:** Compute `startDate = now`, `endDate = startDate + plan.durationDays` (or `sessionsLeft = plan.totalSessions`), update `Membership(status = ACTIVE)`, insert `SubscriptionEvent(ACTIVATED)`.
  5. **Audit & Notification:** Insert `AuditLog(PAYMENT_CONFIRMED)` and queue `Notification(PAYMENT_RECEIPT)`.
- **Exceptions / Failure:** Any step failing rolls back the entire transaction — payment stays `PENDING`, subscription stays `PENDING_PAYMENT`, voucher stays `AVAILABLE`.
- **Negative Tests:** Double confirmation / double webhook call (idempotent); 2 users racing for last voucher slot (1 succeeds, 1 gets `409`); `RECEPTIONIST` attempting refund (`403`); failed payment leaves voucher `AVAILABLE`.

---

### WF-004 — Membership Renewal, Manual Freeze/Cancel & Daily Expiry (`CORE-006`, `COM-010`)
- **Renewal:** Follows `WF-002` + `WF-003`. If member already has `ACTIVE` subscription on same plan type, backend extends `endDate` from existing `endDate` (or adds `sessionsLeft`) inside `WF-003` TX + logs `SubscriptionEvent(RENEWED)`. Failed payment leaves existing subscription untouched.
- **Manual Freeze / Cancel (`ADR-010`):** Only `SUPER_ADMIN` / `BRANCH_MANAGER` (within `branchId`). Requires non-empty `reason`. Updates `Membership.status`, writes `SubscriptionEvent(FROZEN|CANCELLED)` + `AuditLog`.
- **Daily Cron (`00:05` & `08:00` `Asia/Ho_Chi_Minh`):**
  - `expire-membership.job`: Transitions `ACTIVE` memberships with `endDate < now` or `sessionsLeft === 0` to `EXPIRED` + `SubscriptionEvent(EXPIRED)`.
  - `reminder.job`: Creates `Notification` for memberships expiring in 3 days / `sessionsLeft <= 2` / classes starting in 2 hours using `dedupeKey = "{type}:{entityId}:{YYYY-MM-DD}"` (guarantees zero duplicates if cron runs twice).

---

### WF-005 — Member QR / Manual Check-in & Atomic Session Deduction (`CORE-008`)
- **Trigger & Actors:** `RECEPTIONIST` / `BRANCH_MANAGER` scans `Member.qrToken` (`POST /api/v1/checkins/qr`) or selects member manually (`POST /api/v1/checkins/manual`).
- **Preconditions & Scope:** Staff authorized for `branchId`.
- **Atomic Transaction Boundary:**
  1. Resolve `Member` (`deletedAt = null`) and verify `ACTIVE` `Membership` eligible for `branchId` (`endDate >= now` or `sessionsLeft > 0`).
  2. **Cooldown check:** Query `CheckIn` for `memberId` in last 30 minutes → if exists, reject `409 DUPLICATE_CHECKIN`.
  3. **Atomic session deduction (if `PlanType` is `SESSION_PACK` or `DROP_IN`):** Conditional update `Membership.sessionsLeft = sessionsLeft - 1 WHERE id = ? AND sessionsLeft > 0` (0 rows → rollback `422 NO_SESSIONS_LEFT`).
  4. Insert `CheckIn(memberId, branchId, membershipId, method, checkedInById)`.
- **UI States:** Instant green banner (member name, plan, remaining days/sessions) or red banner with exact Vietnamese denial reason (hết hạn, hết buổi, sai chi nhánh, vừa check-in).
- **Negative Tests:** Expired member (`422`), cross-branch member (`403`), 2 simultaneous scans with `sessionsLeft = 1` (never goes to `-1`).

---

### WF-006 — Voucher Issuance & Wallet Management (`CORE-011`, `COM-008/009`)
- **Trigger & Actors:** `SUPER_ADMIN` / `BRANCH_MANAGER` creates `Promotion` + `Voucher`; issues `MemberVoucher` to target member(s) (or member claims eligible public code).
- **Validation Rules:** `validFrom < validTo`, `maxUses >= 1`, `discountValue > 0` (if `PERCENT`, `<= 100`), `perMemberLimit >= 1`.
- **Audit:** Every create/edit/deactivate/issue logs `AuditLog`.
- **UI States:** Member Portal `/member/vouchers` tabs: `Khả dụng (AVAILABLE)`, `Đã dùng (USED)`, `Hết hạn (EXPIRED)` — zero loyalty point UI (`ADR-004`).

---

### WF-007 — Class Booking, Atomic Capacity, 4h Cancel & FIFO Waitlist (`COM-004`, `COM-005`)
- **Trigger & Actors:** `MEMBER` books/cancels class; `TRAINER`/`RECEPTIONIST` marks attendance (`ATTENDED` / `NO_SHOW`).
- **Preconditions:** Active `Membership` valid for `session.branchId`, `session.status === SCHEDULED`, `now < session.startsAt`.
- **Booking Atomic TX:**
  1. Check no existing active `Booking(memberId, sessionId)` (unique constraint prevents duplicate).
  2. Conditional update: `ClassSession.bookedCount = bookedCount + 1 WHERE id = ? AND bookedCount < capacity`.
  3. If 1 row updated → create `Booking(status = BOOKED)` + `Notification(BOOKING_CONFIRMATION)`.
  4. If 0 rows updated (class full) → create `Booking(status = WAITLISTED, waitlistPosition = max + 1)`.
- **Cancellation Atomic TX (`ADR-010` 4-hour rule):**
  - If `session.startsAt - now >= 4 hours`: set `Booking(status = CANCELLED, cancelledAt = now)`, decrement `bookedCount`, find earliest `WAITLISTED` booking (`ORDER BY waitlistPosition ASC LIMIT 1`), promote it to `BOOKED`, increment `bookedCount`, send `Notification(WAITLIST_PROMOTED)`.
  - If `< 4 hours`: reject free cancel or flag late-cancel/no-show per policy (cannot silently refund session).
- **Negative Tests:** 2 members racing for final seat (1 `BOOKED`, 1 `WAITLISTED`); Trainer marking attendance for another trainer's class (`403`); duplicate booking (`409`).
