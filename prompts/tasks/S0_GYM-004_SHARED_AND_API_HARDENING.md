# SPRINT 0 TASK — GYM-004: SHARED PACKAGE CLEANUP & API HARDENING

- **Owner:** Huy (BE)
- **Feature / Gate:** Foundation prerequisite for `CORE-001` & `CORE-002`
- **Allowed Scope:**
  - `packages/shared/src/**` (remove compiled `.js/.d.ts/.map` artifacts inside `src/`, upgrade `Role` enum to 6 roles per `ADR-008`, align DTOs/validators)
  - `apps/api/src/app.ts` (lock CORS to explicit whitelist — remove wildcard fallback `callback(null, true)`; standardize 404 response to `{ success: false, message, code }`)
- **Non-Goals:** Do NOT change `schema.prisma`, do NOT edit `apps/web`, do NOT implement new business routes yet.
- **Acceptance Criteria:**
  1. `packages/shared` builds cleanly to `dist/` with zero `.js`/`.d.ts` files inside `src/`.
  2. `Role` enum exports all 6 roles (`SUPER_ADMIN`, `BRANCH_MANAGER`, `RECEPTIONIST`, `TRAINER`, `ACCOUNTANT`, `MEMBER`).
  3. Unknown CORS origins are rejected; 404 returns `{ success: false, message, code: 'ROUTE_NOT_FOUND' }`.
  4. `npm run lint`, `npm run typecheck`, `npm run test` pass.
