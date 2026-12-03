# TASK 03 — CONCEPTUAL ERD, DATA DICTIONARY, AND DATABASE DESIGN

Read approved business rules, use cases, workflows, and `docs/ERD_BASELINE.md`.

## Work
1. Identify entities, attributes, ownership, cardinality, and lifecycle history.
2. Produce a conceptual ERD and a data dictionary.
3. Define primary/foreign keys, unique constraints, indexes, nullability, monetary precision, timestamps/time zones, and deletion policies.
4. Define status enums and allowed transitions for subscriptions, payments, refunds, bookings, attendance, promotions, vouchers, and member-voucher instances.
5. Define audit/history and idempotency requirements.
6. Define Supabase RLS strategy and Express service access strategy.
7. Assess Prisma compatibility and safe Supabase connection/migration approach based on the actual repository and current Supabase configuration.
8. Map legacy data to the target model; identify transform, deduplication, orphan, and rollback risks.

## Important
- This task is design only. Do not create or run migrations.
- Distinguish conceptual entity model from final physical schema.
- Do not implement voucher consumption at checkout-start; consumption must follow verified payment success.

Deliverables: ERD diagram source (Mermaid is acceptable), data dictionary, constraints/index plan, RLS/access model, migration plan, unresolved decisions. Stop for approval.
