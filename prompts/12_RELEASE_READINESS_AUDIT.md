# TASK — RELEASE READINESS AUDIT

Audit the approved release scope without making changes.

Check:
- Every in-scope feature is ACCEPTED_LOCKED or has an explicitly accepted release exception.
- No unresolved critical/high severity defects.
- Business Rules, Use Cases, Workflow, ERD, API, UI/UX, tests, and feature register are synchronized.
- RBAC and branch isolation are verified server-side.
- Secrets/env configuration and Supabase access/RLS are reviewed.
- Migrations are ordered, repeatable, and target the correct non-production/production environment through an approved release process.
- Payment callbacks, idempotency, voucher redemption, and audit trail are verified where applicable.
- Monitoring, logs, health checks, backups, recovery, and deployment rollback are documented.
- Accessibility, responsive behavior, performance, and SEO checks are performed for applicable surfaces.

Return PASS / FAIL / BLOCKED with evidence and a release-blocker list. Do not deploy or alter production unless separately authorized.
