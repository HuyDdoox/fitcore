# Antigravity Project Memory & Prompt Kit

This kit establishes project-specific memory and a controlled feature-delivery process for the **Gym** platform.

## 1. What goes where
- `AGENTS.md`: root project constitution; read first and keep concise.
- `.agents/rules/*.md`: persistent workspace rules Antigravity can load automatically.
- `docs/`: project memory/source-of-truth: product scope, stack, function catalog, use cases, conceptual ERD, workflows, UI/UX, feature lifecycle, synchronization rules, decisions, and feature register.
- `prompts/`: task prompts to paste/run one at a time. These are not all executed automatically.
- `templates/`: reserved for additional specifications or review forms.

## 2. Install into an existing repository safely
1. Back up or commit the current repository state.
2. Inspect the current root and check whether `AGENTS.md`, `GEMINI.md`, `.agents/`, or similarly named files already exist.
3. Do not overwrite existing instructions. Merge deliberately or ask the product owner before changing existing files.
4. (Installed in this repo: kit `AGENTS.md` was placed at `.agents/rules/00-project-constitution.md`, this README at `prompts/README.md`; root `AGENTS.md` was preserved and extended.) Copy `AGENTS.md`, `.agents/rules/`, `docs/`, and `prompts/` into the existing repository root only after checking name collisions. Preserve all existing directories/files.
5. Open the repository as the Antigravity workspace so workspace rules are discoverable.
6. Start with `prompts/00_REPOSITORY_AUDIT.md`. That prompt is read-only.

Antigravity's current documentation describes workspace rules in `AGENTS.md`, `GEMINI.md`, and `.agents/rules/*.md`. Rules are persistent instructions, while prompts in this kit are deliberately run on demand. Check the installed Antigravity version's customization documentation because features and workflow mechanisms can evolve.

## 3. Recommended execution sequence
0. Repository audit (read-only).
1. Project discovery and legacy-to-target map.
2. Use Cases, actors, RBAC.
3. ERD/data dictionary/database design (design only).
4. End-to-end workflows and state machines.
5. UI/UX sitemap and screen specifications.
6. Roadmap and vertical feature slicing.
7. For each feature: `07_IMPLEMENT_ONE_FEATURE.md` → `08_STRICT_QA_AND_LOCK.md`.
8. Use `10_SYNC_AUDIT.md` at integration checkpoints and before locking.
9. Use `09_CHANGE_REQUEST_FOR_LOCKED_FEATURE.md` for any change to an accepted/locked feature.
10. Use `12_RELEASE_READINESS_AUDIT.md` before release.

Do not run all prompts at once. Stop after every gate for review/approval.

## 4. The rule for feature locking
A feature is locked only after business, data, API, UI, security, and regression evidence passes. Locked means no incidental change. A later requirement change must use a CR and re-open only the impacted feature(s).

## 5. When to synchronize project memory
Synchronize the relevant documents in the same task whenever a business rule, entity/field, relationship, status, calculation, permission, API contract, workflow, or cross-module behavior changes. Use `docs/SYNCHRONIZATION_MATRIX.md`.

## 6. Suggested Antigravity usage
- Paste one task prompt into the agent panel at a time.
- For analysis/design tasks, explicitly require no code edits.
- For implementation, fill in Task ID, Feature ID, approved spec, allowed scope, and non-goals.
- Review the agent's changed-file list and test evidence before accepting a gate.
- Keep `docs/FEATURE_REGISTER.md` and `docs/DECISION_LOG.md` updated; these are the continuity records across sessions.

## 7. Important project-specific decisions
- Stack: Next.js (App Router) + TypeScript (ADR-009), Tailwind + shadcn/ui, TanStack Query, Zustand, React Hook Form + Zod, Recharts, Node.js + Express + TypeScript, Supabase PostgreSQL, Prisma 5.22 (ADR-003), Vercel, Render; Redis/BullMQ optional.
- Voucher System replaces Loyalty Points completely (ADR-004).
- The exact authentication provider, payment gateway, and several membership/booking/voucher policies remain open decisions and must be resolved before the related feature is implemented.
