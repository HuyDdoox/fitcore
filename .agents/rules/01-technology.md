# TECHNOLOGY AND ENGINEERING RULES

- Respect the fixed stack in `/AGENTS.md` and `docs/TECHNOLOGY_RULES.md`.
- Use TypeScript at frontend and backend boundaries. Keep strict typing; avoid `any` except documented, narrow interoperability cases.
- Keep frontend and backend responsibilities decoupled. The frontend calls the Express API through a typed API layer; do not put privileged business logic in browser code.
- Express owns business authorization, business validation, orchestration, and privileged data mutations. UI hiding is not authorization.
- Supabase is the PostgreSQL platform. Never expose the Supabase service-role key in browser code, public variables, logs, screenshots, or committed files.
- Do not add direct browser writes to protected business tables by default. Any direct client access must be explicitly designed, protected by RLS, and approved.
- Prisma schema and SQL migrations must be reviewed together. Use safe development/staging targets and a documented migration/rollback strategy.
- Validate external input at API boundaries with Zod (or a clearly approved equivalent). Do not trust client-calculated price, discount, permission, membership status, or voucher state.
- Use transactions and appropriate uniqueness/locking/idempotency mechanisms for money, subscriptions, bookings, and voucher redemption.
- TanStack Query is for server state. Zustand is not a duplicate API cache.
- Prefer accessible shadcn/ui primitives and shared design tokens (Next.js + Tailwind, ADR-009). Do not introduce another UI library without approval.
- Add dependencies only when needed; state why and check compatibility with current versions in the repository.
- Never hard-code credentials. Update `.env.example` with variable names and safe placeholders only.
