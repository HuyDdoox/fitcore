# BUSINESS AND DATA INTEGRITY RULES

- Business Rules are the source for domain behavior. Never infer a rule from a button label or existing code alone.
- Every stateful entity must have defined states, allowed transitions, actor permissions, timestamps, and failure paths.
- Every money/discount calculation must identify its authoritative backend calculation, rounding/currency rules, and audit trail.
- Payment status, payment provider status, subscription status, booking status, attendance status, and voucher status are distinct concepts. Do not collapse them into one generic status.
- A subscription activates only after payment verification or an explicitly approved non-payment flow.
- A voucher is marked redeemed/used only after successful payment confirmation. Payment callbacks must be authenticated/verified and idempotent. Prevent double redemption and concurrent oversubscription.
- Booking must check membership eligibility and available capacity atomically enough to prevent overbooking. Define cancellation, no-show, late arrival, and waitlist policies before implementation.
- Branch-scoped data must be authorized in backend queries and mutations; never trust a `branchId` supplied by the client without checking the actor's grants.
- Deletion behavior must be explicit: hard delete, soft delete, archive, restrict, or cascade. Financial/audit history should not be casually deleted.
- ERD changes, migrations, API DTOs, business rules, workflow, UI states, and tests must be synchronized in the same approved change.
