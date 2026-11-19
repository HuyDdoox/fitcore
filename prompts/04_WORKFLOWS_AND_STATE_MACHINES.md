# TASK 04 — END-TO-END WORKFLOWS AND STATE MACHINES

Read approved requirements, use cases, ERD, and `docs/WORKFLOWS.md`.

For each CORE workflow, document:
- Trigger and actors.
- Preconditions and authorization/branch scope.
- Main path, alternate paths, exceptions, timeout, retry, cancellation.
- State machine with allowed and forbidden transitions.
- Transaction boundaries and atomic writes.
- Idempotency key/event deduplication requirements.
- Notifications and audit events.
- Data reads/writes and API calls.
- UI states and recovery path.
- Acceptance and negative test scenarios.

Mandatory first workflows: registration/authentication, membership purchase, payment confirmation, subscription activation/renewal, check-in, voucher issue/redeem, class booking.

Do not code. Update workflow docs and cross-check against ERD and use cases. Stop for approval.
