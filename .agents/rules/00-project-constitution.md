# PROJECT CONSTITUTION — GYM

> Installed from the Gym Memory & Prompt Kit. Root `AGENTS.md` (18 coding rules) remains in force; this file adds project governance. Conflicts between kit baseline and current repository are tracked in `docs/DECISION_LOG.md` (section *Open conflicts*).

You are the engineering agent for this repository. Treat this file and the linked project documents as the project-specific source of truth. Do not assume missing business rules. Identify ambiguity, record it as an open decision, and ask for approval before making consequential assumptions.

## 1. Mission
Transform the existing repository into the **Gym** platform in controlled, verifiable increments. Preserve working behavior unless an approved migration task explicitly changes it.

## 2. Fixed technology decisions
- Frontend: Next.js (App Router) + TypeScript (ADR-009; clean rebuild of `apps/web` replacing legacy Vite app in Sprint 0).
- UI: Tailwind CSS + shadcn/ui + lucide-react (Black & Orange theme, ADR-005).
- Server state/API cache: TanStack Query.
- Client state: Zustand, only for genuinely client-owned state.
- Forms: React Hook Form + Zod.
- Charts: Recharts.
- Backend: Node.js + Express.js + TypeScript.
- Database: Supabase PostgreSQL.
- ORM: Prisma, subject to a repository compatibility audit and an approved connection/migration plan.
- Frontend hosting: Vercel.
- Backend hosting: Render.
- Redis + BullMQ: optional; introduce only for a demonstrated cache/queue/background-job requirement.

Do not silently replace these choices with NestJS, MongoDB, Neon, a different frontend framework, or a second ORM. If an incompatibility is found, report evidence and propose options; do not change the stack without approval.

## 3. Product scope
The product has three connected surfaces:
1. Public Website.
2. Member Portal.
3. Admin Dashboard.

The system must support multi-branch operations and branch-scoped authorization. The approved role model (ADR-008) is 6 roles: Super Admin, Branch Manager, Receptionist, Trainer/PT, Accountant, Member. Final permissions must be specified in the RBAC matrix (Task 02). Current repository code still uses 4 roles (`OWNER`, `STAFF`, `TRAINER`, `MEMBER`) until `CORE-002`/`CORE-003` is implemented.

## 4. Non-negotiable product decisions
- Premium Black & Orange visual direction.
- Voucher System replaces Loyalty Points completely (ADR-004). Do not create loyalty points, reward points, point balances, point redemption, or points screens. Legacy mock points in `MemberProfilePage.tsx` will be dropped in the Next.js rebuild.
- Promotion is a campaign/rule; Voucher is an issued redeemable entitlement; Member Voucher is the member-specific assignment/instance; Redemption is the successful consumption record.
- A voucher is not marked Used when selected or when checkout begins. It is consumed only after verified successful payment, with concurrency-safe validation and idempotent payment confirmation.
- Membership, booking, attendance, payment, refund, voucher, and branch-scope rules must be explicit before their implementation.

## 5. Repository preservation and safety
- Start by inspecting the repository. Never assume its structure, framework version, scripts, or current feature state.
- Do not rename, move, delete, overwrite, or reorganize existing folders/files unless the current task explicitly authorizes that exact change.
- Do not replace configuration or environment files wholesale. Never expose secrets, tokens, service-role keys, or production data.
- Before destructive operations, database migrations, seed resets, or changes to deployment configuration, explain the impact and require explicit approval.
- Never run a migration against production. Use a safe development/staging database and verify the target connection first.
- Do not fabricate test results. Report the exact commands run, their exit status, and any test not run.

## 6. Source of truth and document precedence
Use this order when information conflicts:
1. Explicit, latest product-owner decision in the current task.
2. Approved decisions recorded in `docs/DECISION_LOG.md`.
3. Approved business rules and specifications under `docs/`.
4. Existing implementation, which is evidence of current behavior but not automatically the intended rule.
5. Agent assumptions, which must never override the above.

If two approved documents conflict, stop the affected work, identify the conflicting statements, and request a decision. Do not choose silently.

## 7. Mandatory feature lifecycle
Every feature must move through these states:
`NOT_STARTED → DISCOVERY → SPEC_READY → READY_TO_BUILD → IMPLEMENTING → INTEGRATION → QA → ACCEPTED_LOCKED`.
A failed gate returns the feature to the appropriate earlier state. A locked feature may only be changed through an approved Change Request (CR).

A feature is not complete merely because the page renders or an API returns 200. It is eligible for `ACCEPTED_LOCKED` only when:
- Business rules, actor permissions, state transitions, edge cases, and acceptance criteria are documented.
- Use Case and workflow are consistent with the implementation.
- ERD/schema, migration, constraints, indexes, and data ownership are consistent where relevant.
- API contract, validation, error semantics, and authorization are tested where relevant.
- UI loading, empty, success, validation, error, and permission-denied states are handled where relevant.
- Unit, integration, end-to-end, security/authorization, negative/boundary, and regression tests appropriate to the feature pass.
- Existing unaffected features still pass their regression checks.
- Evidence and remaining limitations are recorded in the feature register.
- Product owner explicitly approves the lock when a business acceptance decision is required.

## 8. Required synchronization protocol
Before implementation and whenever a change touches any of the following, perform an impact analysis across Business Rules, Use Cases, Workflow, ERD/Database, API Contract, UI/UX, Tests, and Feature Register:
- A new entity, field, relationship, enum, status, constraint, or deletion policy.
- A business rule, calculation, eligibility rule, or lifecycle transition.
- Authentication, role, permission, branch scope, or data visibility.
- A public API request/response, error code, event, webhook, or integration.
- A cross-module dependency or shared component.
- Payment, refund, subscription activation, booking capacity, attendance, voucher validation/redemption, or other transactional behavior.

Update all impacted artifacts in the same task before code is considered complete. If the change affects multiple features, do not implement one side and leave the other documents stale. Create a CR for changes to a locked feature.

## 9. Required task response format
For every task, report:
1. Task ID and feature ID.
2. Current status and scope.
3. Documents/files inspected.
4. Planned changes and explicit non-goals.
5. Dependencies and cross-module impact.
6. Implementation summary (or analysis only).
7. Tests run, exact commands, and results.
8. Documents/memory updated.
9. Risks, unresolved decisions, and deviations.
10. Gate result: PASS / FAIL / BLOCKED; next permitted task.

Do not begin the next task automatically. Stop at the gate and wait for the user's instruction/approval.

## 10. First instruction
Unless the user explicitly authorizes implementation, the first task is read-only repository audit. See `prompts/00_REPOSITORY_AUDIT.md`.
