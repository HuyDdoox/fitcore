# Decision Log

Record durable product/architecture decisions here. Do not silently overwrite a decision; add a new entry that supersedes it and link the affected specifications.

| ID | Date | Decision | Reason | Impacted docs/features | Status |
|---|---|---|---|---|---|
| ADR-001 | 2026-11-30 | Frontend Next.js + TypeScript; Tailwind CSS + shadcn/ui | Approved project stack | Technology rules, architecture | SUPERSEDED by ADR-001R |
| ADR-001R | 2026-12-01 | Frontend stays React 18 + Vite + TypeScript + react-router-dom; Tailwind (shadcn/ui optional) | Matches existing deployed code; framework migration is high-cost and needs evidence (CONF-001) | Technology rules, architecture, PROJECT_OVERVIEW | SUPERSEDED by ADR-009 |
| ADR-002 | 2026-11-30 | Backend Node.js + Express.js + TypeScript | User-approved backend | Technology rules, API architecture | ACCEPTED |
| ADR-003 | 2026-11-30 | Database Supabase PostgreSQL; Prisma 5.22 confirmed from audit | User-approved database platform and ORM | ERD, DB, deployment | ACCEPTED |
| ADR-004 | 2026-11-30 | Voucher System replaces Loyalty Points; remove mock loyalty points in legacy FE | Explicit product requirement; audit confirmed points are FE mock-only (resolves CONF-002) | Voucher, checkout, membership, admin | ACCEPTED |
| ADR-005 | 2026-11-30 | Premium Black & Orange design direction (`#111111` & `#F97316`) | Product design decision | UI/UX system | SUPERSEDED by ADR-011 |
| ADR-006 | 2026-12-01 | Project name is **Gym** | Product owner decision | All docs/prompts | ACCEPTED |
| ADR-007 | 2026-12-01 | Kit installed by controlled merge (Option A): root AGENTS.md preserved; kit constitution at `.agents/rules/00-project-constitution.md`; root rule 15 scope = PROJECT_BRIEF.md or approved FUNCTION_CATALOG | Avoid overwriting existing instructions | AGENTS.md, rules, prompts | ACCEPTED |
| ADR-008 | 2026-12-01 | Adopt 6 roles (`SUPER_ADMIN`, `BRANCH_MANAGER`, `RECEPTIONIST`, `TRAINER`, `ACCOUNTANT`, `MEMBER`) and multi-branch model. Code stays on 4 roles until `CORE-002`/`CORE-003` implementation (planned mapping: `OWNER → SUPER_ADMIN`, `STAFF → RECEPTIONIST`, keep `TRAINER`/`MEMBER`, add `BRANCH_MANAGER`/`ACCOUNTANT`) | Product owner decision; resolves CONF-003 | RBAC, USE_CASES, ERD, schema.prisma, CORE-002, CORE-003 | ACCEPTED |
| ADR-009 | 2026-12-01 | Frontend uses **Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + Recharts**. Clean rebuild of `apps/web` in Sprint 0; legacy Vite app preserved in git history/backup branch for reference | Product owner decision; resolves CONF-001 & supersedes ADR-001R | Technology rules, architecture, UI/UX, Sprint 0 | ACCEPTED |
| ADR-010 | 2026-12-01 | Lock MVP scope (12 CORE + 6 COMMON: `COM-002..005`, `COM-008/009`, `COM-010`, `COM-013` over 8 weeks for 2 devs; ADVANCED deferred to Phase 2) and 5 policies: (1) Auth = Express JWT + bcrypt with HttpOnly Cookie refresh token; (2) Payment MVP = VietQR/Cash confirmation + idempotent webhook-ready interface; (3) Free class cancel ≥4h before start + FIFO waitlist; (4) Manual Freeze/Refund with AuditLog; (5) No voucher stacking (max 1 voucher/order) | Product owner decision; resolves CONF-004 & mitigates Risks 1–7 | All CORE/COMMON specs, ERD, Workflows, Sprint 0–4 | ACCEPTED |
| ADR-011 | 2026-12-02 | Adopt **FITCORE Swiss Architectural Design System (0px zero border-radius, `--radius: 0rem`)** from 12 approved designs in `docs/design/`: Obsidian `#0A0A0A`, Graphite `#161616`, Ember Orange `#FF5500`, Alabaster `#F5F5F7`, Hairlines `#262626`/`#E4E4E7`, font `Plus Jakarta Sans`, 3 layouts (`PublicLayout`, `MemberLayout` with dark `#0A0A0A` sidebar & 3px `#FF5500` active bar, `AdminLayout` with Branch Selector). Promote `COM-006` (`/member/trainers`) and `COM-007` (`/member/progress`) into MVP Sprints 3–4 (Option A) | Product owner approved 12 FITCORE designs; supersedes ADR-005 | UI_UX_RULES, FEATURE_REGISTER, ERD_BASELINE, apps/web | ACCEPTED |

## Open decisions (Remaining minor / Phase 2)
- Exact external payment gateway vendor for Phase 2 online checkout (VNPay vs MoMo vs SePay).
- Tax/VAT invoice numbering format & e-invoice integration (Phase 2).
- Branch-specific holiday calendar & automated membership freeze fee policy (Phase 2 `ADV-002`).

## Open conflicts (kit baseline vs current repository)
| ID | Conflict | Evidence | Default until decided | Resolve in |
|---|---|---|---|---|
| CONF-001 | Kit targeted Next.js; repo is React 18 + Vite | `apps/web/vite.config.ts`, `apps/web/package.json` | **RESOLVED by ADR-009** (Next.js App Router clean rebuild in Sprint 0; Vite preserved in git backup) | Sprint 0 (`GYM-003`) |
| CONF-002 | Voucher replaces Loyalty Points vs existing points/rewards code | Audit confirmed points only exist as FE mock in `MemberProfilePage.tsx` | **RESOLVED by ADR-004 & ADR-010** (drop mock points in Next.js rebuild; build real Voucher System) | Sprint 2 (`CORE-011`) |
| CONF-003 | Kit: 6 roles + multi-branch first-class; PROJECT_BRIEF: 4 roles (OWNER/STAFF/TRAINER/MEMBER), no complex multi-branch | `PROJECT_BRIEF.md` §1–2, `apps/api/src/prisma/schema.prisma` | **RESOLVED by ADR-008** (adopt 6 roles + multi-branch; code stays 4 roles until `CORE-002`/`CORE-003` implementation) | Task 02 / Sprint 1 |
| CONF-004 | Kit says Prisma "planned"; repo already uses Prisma 5.22 + JWT/bcrypt auth | `apps/api/package.json`, `apps/api/src/prisma/schema.prisma` | **RESOLVED by ADR-003 & ADR-010** (keep Prisma 5.22 + Express JWT/bcrypt upgraded to HttpOnly Cookie refresh) | Task 03 / Sprint 1 |