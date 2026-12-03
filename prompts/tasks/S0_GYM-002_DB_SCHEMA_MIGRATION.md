# SPRINT 0 TASK — GYM-002: PRISMA SCHEMA (21 MODELS), MIGRATION & SEED

- **Owner:** Huy (BE)
- **Feature / Gate:** Foundation prerequisite for Sprints 1–4 (`docs/ERD_BASELINE.md`)
- **Allowed Scope:**
  - `apps/api/src/prisma/schema.prisma`
  - `apps/api/src/prisma/migrations/**`
  - `apps/api/src/prisma/seed.ts`
- **Non-Goals:** Never run against Production DB. Do NOT touch `apps/web`.
- **Acceptance Criteria:**
  1. Implement all 21 MVP models from `docs/ERD_BASELINE.md` (`Branch`, `UserBranchRole`, `Promotion`, `Voucher`, `MemberVoucher`, `VoucherRedemption`, `Refund`, `SubscriptionEvent`, `ClassCategory`, `AuditLog`, etc.).
  2. Zero `onDelete: Cascade` on financial/attendance/voucher/audit tables; soft-delete `deletedAt` present; `CheckIn` legacy broken unique removed; `Payment.createdById` FK + `idempotencyKey` added.
  3. `prisma generate` succeeds; migration + seed (2 branches + 6 role demo accounts + sample plans/vouchers) pass cleanly on local Postgres (`docker-compose.yml`).
  4. `npm run typecheck` and `npm run test` pass.
