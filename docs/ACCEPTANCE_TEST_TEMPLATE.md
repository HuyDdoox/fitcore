# Strict Feature Test Plan Template

## Test metadata
- Feature ID/name:
- Spec version:
- Environment:
- Branch/commit:
- Tester:
- Date:

## 1. Business rule tests
| Case ID | Rule | Input/precondition | Expected result | Actual result | PASS/FAIL/NOT RUN |
|---|---|---|---|---|---|

## 2. Use-case and workflow tests
| Case ID | Actor | Flow/branch | Expected state transition | Actual result | PASS/FAIL/NOT RUN |
|---|---|---|---|---|---|

## 3. Authorization tests
Test each applicable role, missing role, inactive account, wrong branch, cross-branch ID substitution, and direct API access. UI hiding alone does not count.

## 4. Validation and boundary tests
Test required/missing/invalid fields, min/max, expired records, invalid state transitions, duplicate submissions, stale data, and malformed payloads.

## 5. Data integrity tests
Test foreign keys, uniqueness, transaction rollback, concurrent requests, audit history, deletion policy, and migration behavior.

## 6. Payment/voucher tests (when applicable)
Test success, failure, timeout, duplicated callback, invalid signature, out-of-order callback, duplicate idempotency key, parallel redemption, limit exhaustion, expiry during checkout, and refund behavior under the approved policy.

## 7. UI/UX tests
Test loading, empty, error, validation, success, disabled, permission-denied, responsive breakpoints, keyboard operation, focus, and accessible status messages.

## 8. Regression tests
List dependent features and the exact checks rerun. Include previously locked functionality touched by shared contracts.

## 9. Engineering checks
- Lint command/result:
- Typecheck command/result:
- Unit test command/result:
- Integration test command/result:
- E2E command/result:
- Build command/result:
- Migration validation command/result:

## 10. Final gate
- Critical tests all PASS: Yes/No
- Any NOT RUN tests: list and explain.
- Known defects/limitations:
- Docs synchronized: Yes/No
- Recommended status: ACCEPTED_LOCKED / FAIL / BLOCKED
- Evidence links/log locations:
