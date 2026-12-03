# Mandatory Synchronization Matrix

| Change trigger | Business Rules | Use Case | Workflow | ERD/DB | API | UI/UX | Tests | Register/Decision log |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| New feature | ✓ | ✓ | ✓ | ✓ if data touched | ✓ | ✓ | ✓ | ✓ |
| New/changed entity or field | ✓ if meaning/rule changes | if actor behavior changes | if process changes | ✓ | DTO/query impact | screen/field impact | constraints/migration tests | ✓ |
| Status/enum/lifecycle change | ✓ | ✓ | ✓ | ✓ | ✓ | badges/actions/states | transition + regression tests | ✓ |
| Pricing/discount/tax calculation | ✓ | relevant | ✓ | snapshots/precision | ✓ | breakdown/errors | boundary/rounding/payment tests | ✓ |
| Role/permission/branch scope | ✓ | actor matrix | affected steps | ownership/RLS | guards/query filters | visibility/actions | positive/negative cross-branch tests | ✓ |
| Payment/refund/webhook | ✓ | ✓ | ✓ | ✓ | provider/callback contract | pending/success/fail states | signature/idempotency/concurrency | ✓ |
| Voucher issue/redeem | ✓ | ✓ | ✓ | ✓ | validation/redeem API | wallet/checkout states | expiry/limits/parallel redemption | ✓ |
| Booking/capacity/attendance | ✓ | ✓ | ✓ | ✓ | ✓ | availability/status | race/duplicate/no-show tests | ✓ |
| UI-only visual adjustment | usually no | no unless behavior changes | no | no | no | ✓ | visual/a11y/regression | update if accepted baseline changes |
| Bug fix in locked feature | ✓ if rule defect | if behavior changes | if flow changes | if data impact | if contract changes | if user behavior changes | regression required | CR + re-lock |

## Required sync checkpoints
1. Before implementation: read all current approved artifacts and write an impact checklist.
2. Before database migration: reconcile business rule ↔ ERD ↔ Prisma schema ↔ SQL migration ↔ API DTO ↔ tests.
3. Before integration: verify both producer and consumer contracts and state semantics.
4. Before QA sign-off: verify implemented behavior against use case, workflow, ERD, UI/UX, and acceptance criteria.
5. Before lock: update every impacted document and the feature register.
6. After a change request: repeat all impacted checkpoints; never patch code alone.
