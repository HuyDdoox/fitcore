# TASK 02 — USE CASES, ACTORS, AND RBAC

Read approved requirements and `docs/USE_CASES.md`.

For each CORE feature:
1. Write individual use cases using the template in `docs/USE_CASES.md`.
2. Define primary/supporting actors, triggers, preconditions, postconditions, main flow, alternatives, exceptions, and business rules.
3. Build a role-permission matrix with action-level permissions (view/create/update/delete/approve/refund/export/manage as applicable).
4. Define branch scope: global, assigned branch, own member record, assigned trainer/member, and explicit exceptions.
5. Test authorization at API/data boundary, not only in UI.
6. Identify sensitive fields and which roles can access them.

Deliverable: update `docs/USE_CASES.md` and create/maintain a dedicated RBAC matrix under `docs/` if needed. Record unresolved policies in `docs/DECISION_LOG.md` as OPEN; do not fabricate decisions.

No implementation. Stop for review and approval.
