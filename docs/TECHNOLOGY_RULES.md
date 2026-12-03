# Technology Rules

| Layer | Approved technology | Responsibility |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript (ADR-009; clean rebuild replacing legacy Vite app) | Public Website, Member Portal, Admin Dashboard |
| UI | Tailwind CSS + shadcn/ui + lucide-react | Design system (Black & Orange, ADR-005) and reusable UI |
| Server state | TanStack Query | API cache, fetching, invalidation |
| Client state | Zustand | Local cross-component client state only |
| Forms | React Hook Form + Zod | Form lifecycle and validation |
| Charts | Recharts | Admin/member analytics visualizations |
| Backend | Node.js + Express.js + TypeScript | REST API, business rules, authorization, orchestration |
| Database | Supabase PostgreSQL | Relational system of record |
| ORM | Prisma 5.22 (confirmed in audit, ADR-003) | Schema/client/migrations |
| Frontend hosting | Vercel | Next.js deployment |
| Backend hosting | Render | Express API service |
| Optional infra | Redis + BullMQ | Add only for justified caching/queues/background jobs |

## Architecture constraints
1. Frontend and backend are decoupled. No business-critical rule exists only in the UI.
2. Express is the trusted application boundary for privileged operations.
3. Supabase service-role credentials are server-only secrets. Never use them in browser bundles.
4. RLS is defense in depth for any client-accessible table; backend authorization remains mandatory.
5. Decide one coherent authentication model before implementing auth. Document token/session lifecycle, refresh, logout, password reset, MFA needs, and role/branch claims.
6. Prisma and Supabase must share a deliberate connection strategy. Separate migration credentials/connection from runtime pooling where applicable; verify current Supabase project settings before configuring.
7. Keep secrets in environment variables. Commit only `.env.example` placeholders.
8. Avoid introducing Redis, queues, microservices, or abstractions without a concrete requirement.

## Repository audit requirements
Before choosing exact versions, scripts, package manager, folder boundaries, routing layout, Prisma setup, or test framework, inspect current repository files. Existing code may constrain migration order.
