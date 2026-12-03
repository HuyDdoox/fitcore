# Feature Lifecycle, Gates, and Locking

## Status definitions
| Status | Meaning | Allowed work |
|---|---|---|
| NOT_STARTED | Not analyzed | No implementation |
| DISCOVERY | Inspecting requirements and dependencies | Read-only analysis, clarification, initial notes |
| SPEC_READY | Rules/use cases/workflow/data/UI/API draft complete | Review and cross-document consistency check |
| READY_TO_BUILD | Specs and acceptance criteria approved | Implementation may begin |
| IMPLEMENTING | Bounded implementation in progress | Only approved scope |
| INTEGRATION | Feature connected to adjacent modules | Contract and integration tests |
| QA | Strict verification | Fix in-scope defects, rerun tests |
| ACCEPTED_LOCKED | All gates pass and accepted | No incidental changes; CR required |
| BLOCKED | Missing decision/dependency or unsafe state | Stop and report blocker |
| CHANGE_REQUEST | Approved change to accepted/locked behavior | Impact analysis and controlled re-open |

## Gate A — Discovery complete
- Goal, actors, permissions, branch scope, business rules, statuses, edge cases are known.
- Dependencies and non-goals are explicit.

## Gate B — Specification ready
- Use Case and workflow match.
- ERD/data ownership and API contracts are reviewed.
- UI/UX screen states are specified.
- Acceptance criteria and test cases are measurable.
- No unresolved high-impact decision remains.

## Gate C — Build complete
- Only approved files/areas changed.
- Implementation follows architecture and security constraints.
- Migrations are safe and documented.
- No unrelated feature is silently altered.

## Gate D — Strict QA
Run applicable checks:
- Unit tests for domain rules/calculations/state transitions.
- Integration tests for database, API, transactions, and provider adapters.
- API contract tests for payloads, status codes, validation, and errors.
- E2E tests for user-visible critical paths.
- RBAC tests for every relevant actor and branch boundary.
- Negative/boundary tests (invalid, missing, expired, duplicate, stale, over-limit).
- Concurrency/idempotency tests for capacity, payment callbacks, voucher usage, and other shared resources.
- Regression tests for dependent and previously locked features.
- Lint, typecheck, build, and migration validation.

A check not run is `NOT RUN`, not PASS. Any failed critical test blocks acceptance.

## Gate E — Lock
Lock only when:
- All applicable checks pass.
- Evidence is recorded.
- Business/spec/database/API/UI documents are synchronized.
- Feature register is updated with status, commit/hash if available, files, test evidence, limitations, and acceptance date.
- Product owner accepts the feature where business acceptance is needed.

## Change Request protocol for a locked feature
1. State why a locked feature must change.
2. Identify affected rules, use cases, workflows, tables, APIs, UI, tests, and dependent features.
3. Assess migration/data compatibility and regression scope.
4. Update specs and get approval before editing code.
5. Reopen only affected feature(s), implement the approved change, rerun tests, and lock again.

## Never do this
- Mark a feature complete because a UI exists.
- Skip test execution and report PASS.
- Modify locked behavior as a side effect of another task.
- Update code without updating impacted approved docs.
- Continue to the next feature after a failed or blocked gate.
