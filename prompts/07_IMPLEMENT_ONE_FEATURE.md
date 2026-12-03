# REUSABLE TASK — IMPLEMENT ONE APPROVED FEATURE

Before doing anything, read `/AGENTS.md`, all applicable `.agents/rules/`, the feature's approved specification, `docs/FEATURE_REGISTER.md`, and all linked dependency specs.

## Inputs to fill in
- Task ID: [TASK-ID]
- Feature ID: [FEATURE-ID]
- Feature name: [NAME]
- Current status: [STATUS]
- Approved specification: [DOC/PATH/VERSION]
- Dependencies: [FEATURE IDs]
- Allowed scope/files: [EXPLICIT PATHS OR AREAS]
- Non-goals: [EXPLICITLY OUT OF SCOPE]
- Acceptance criteria: [LIST]

## Mandatory preflight
1. Confirm the feature is `READY_TO_BUILD`.
2. Confirm acceptance criteria and tests are measurable.
3. Run synchronization impact analysis using `docs/SYNCHRONIZATION_MATRIX.md`.
4. Check current code and existing conventions before editing.
5. List planned files and data/API changes. Stop if scope is unclear or a dependency is not accepted.

## Implementation rules
- Implement only this feature slice.
- Preserve the existing folder structure and naming conventions unless the approved task says otherwise.
- Do not alter a locked feature. Submit a CR if a change is required.
- Do not fabricate data or hard-code business rules in UI.
- Update backend, database, API, and UI only as required by this feature's approved spec.
- Update affected specs in the same task if details change; do not leave stale docs.
- For schema changes, provide migration diff and explain impact before executing it. Never run against production.

## Deliverables
- Code changes summary and changed-file list.
- Database/API/UI changes.
- Tests added/updated.
- Documentation and feature-register updates.
- Risks, open questions, and any deviation from spec.

## Gate
Do not call the feature complete. Report `IMPLEMENTED — READY FOR QA` and stop. Run the separate strict QA prompt next.
