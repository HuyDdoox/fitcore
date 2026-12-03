# TASK — CROSS-ARTIFACT SYNCHRONIZATION AUDIT

Perform a consistency audit for Feature ID(s): [IDS]. Do not implement changes.

Compare, line by line where possible:
1. Business Rules.
2. Use Cases and actor/RBAC matrix.
3. Workflow and state machines.
4. ERD/data dictionary/Prisma schema/migrations.
5. API contracts/DTOs/error behavior.
6. UI/UX screens/actions/states.
7. Acceptance criteria and automated tests.
8. Feature register and decision log.

Return a matrix of aligned items, mismatches, stale documents, undocumented behavior, and risk severity. For every mismatch, recommend the exact artifacts to update and the order. Do not choose the intended behavior when approved sources conflict; mark BLOCKED and request a decision.
