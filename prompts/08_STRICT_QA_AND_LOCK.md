# REUSABLE TASK — STRICT QA, ACCEPTANCE, AND LOCK ONE FEATURE

Read `/AGENTS.md`, `docs/FEATURE_LIFECYCLE.md`, `docs/ACCEPTANCE_TEST_TEMPLATE.md`, the approved feature spec, and current implementation.

## Inputs
- Task ID: [TASK-ID]
- Feature ID: [FEATURE-ID]
- Implementation commit/hash: [HASH]
- Acceptance criteria: [REFERENCE]
- Dependency/regression features: [IDs]

## QA procedure
1. Independently compare implementation against each business rule, use case, workflow, ERD, API contract, and UI state.
2. Inspect changed files for out-of-scope changes, security weaknesses, missing validation, hidden business logic, and error handling.
3. Run available lint, typecheck, build, unit, integration, API, E2E, authorization, negative/boundary, concurrency/idempotency, and regression tests as applicable.
4. Add or fix tests for uncovered acceptance criteria; do not weaken/delete tests just to get green.
5. Verify database migration/schema consistency and safe rollback plan where applicable.
6. Verify cross-branch and role boundaries.
7. For payment/voucher/booking behavior, explicitly test duplicate requests, out-of-order/duplicate events, failure paths, race conditions, and atomicity.
8. Record exact commands and actual outputs. Mark unavailable checks `NOT RUN` with reason.
9. Update all impacted docs and feature register.

## Acceptance rule
Any critical failure, unresolved high-risk issue, stale document, untested critical criterion, or unexplained deviation means `FAIL` or `BLOCKED`, not locked.

## Lock action
Only recommend `ACCEPTED_LOCKED` when all applicable gates pass. Record evidence, changed files, migration, tests, known limitations, acceptance owner/date, and lock reference. Do not modify unrelated features. Stop after reporting the gate.
