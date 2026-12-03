# TASK 00 — READ-ONLY REPOSITORY AUDIT

You are starting work on the existing repository. Read `/AGENTS.md` and all project rules first.

## Goal
Understand the current codebase before proposing any migration or changing any file.

## Strict constraints
- READ ONLY. Do not create, edit, rename, move, delete, format, install, migrate, seed, or run destructive commands.
- Do not assume the repository is empty or that it uses the planned stack already.
- Preserve the exact existing directory structure.

## Inspect
1. Directory tree (reasonable depth; exclude generated/dependency folders).
2. Package manager, manifests, lockfiles, scripts, installed versions.
3. Frontend framework, routing, components, styles, existing pages.
4. Backend framework, routes/controllers/services/middleware.
5. Database technology, schema/models/migrations/seeds, Supabase usage if any.
6. Authentication, roles, permissions, branch scoping.
7. Existing business modules and user flows.
8. Environment variable names only; never print secret values.
9. Tests, lint, typecheck, build, deployment configuration.
10. Existing design system and reusable UI.

## Deliverables
Create the audit report in the chat only; do not create files in this task. Include:
- Actual stack vs approved target stack.
- Existing folder tree and responsibility map.
- Implemented / partial / missing modules.
- Existing database entities and likely data risks.
- Existing routes/API contracts.
- Security and authorization observations.
- Existing tests and commands discovered from manifests.
- Migration risks and compatibility constraints.
- Recommended phased migration sequence.
- Questions/open decisions that block safe planning.

## Gate
Return `PASS: AUDIT COMPLETE` only when the repository has been inspected sufficiently. Otherwise return `BLOCKED` with exact missing evidence. Wait for approval before editing any file.
