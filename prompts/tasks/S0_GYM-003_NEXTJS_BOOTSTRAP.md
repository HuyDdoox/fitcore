# SPRINT 0 TASK — GYM-003: NEXT.JS APP ROUTER BOOTSTRAP (BLACK & ORANGE)

- **Owner:** An (FE)
- **Feature / Gate:** Foundation prerequisite for Public Website, Member Portal & Admin Dashboard (`ADR-005`, `ADR-009`, `docs/UI_UX_RULES.md`)
- **Allowed Scope:**
  - Create git backup branch `archive/legacy-vite-web` preserving the old Vite `apps/web` before replacing.
  - Rebuild `apps/web/**` with **Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + lucide-react + TanStack Query + Zustand + React Hook Form + Zod + Recharts**.
  - Configure Premium Black (`#111111`) & Orange (`#F97316`) design tokens, `Inter`/`Manrope` font, 4 route groups `(public)`, `(auth)`, `(member)`, `(admin)`, `/403`, and typed API client connected to `@gympilot/shared`.
- **Non-Goals:** Do NOT edit `apps/api` or `schema.prisma`. Do NOT recreate legacy mock Loyalty Points UI (`ADR-004`).
- **Acceptance Criteria:**
  1. `npm --prefix apps/web run lint`, `typecheck`, and `build` pass 100%.
  2. Public landing page `/` (Dark Black & Orange), `/login`, `/member/dashboard` shell, and `/admin/dashboard` shell (Dark Sidebar + Branch Switcher) render cleanly and responsively in browser with zero console errors.
  3. Verified visually on live localhost browser preview.
