# TASK 01 — PROJECT DISCOVERY AND REQUIREMENT BASELINE

Read `/AGENTS.md`, `docs/PROJECT_OVERVIEW.md`, `docs/FUNCTION_CATALOG.md`, and the repository audit result.

## Goal
Reconcile the intended Gym platform with the actual legacy project and produce an approved migration baseline. Do not implement features.

## Work
1. Identify what can be reused, adapted, replaced, deprecated, or must be preserved.
2. Refine product scope across Public Website, Member Portal, Admin Dashboard.
3. Validate actors, roles, branch scope, and system/external actors.
4. Classify each function as CORE, COMMON, or ADVANCED; assign priority and dependencies.
5. Split broad functions into small vertical slices that can be independently tested and locked.
6. List open business/technical decisions. Do not invent answers.
7. Map legacy functionality to target features and data migration needs.

## Deliverables
- Product scope baseline.
- Refined function catalog with feature IDs.
- Role/permission draft.
- Legacy-to-target migration map.
- Dependency graph and release sequence.
- Open decision list with impact if unanswered.

## Constraints
No code edits, folder changes, dependency installation, or database changes.

## Gate
`SPEC_READY` only when every CORE feature has actor, goal, dependencies, and a clear next specification task. Wait for owner approval.
