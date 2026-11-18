# TASK QUALITY, TESTING, AND FEATURE LOCK

- Work on one approved task and one bounded feature slice at a time. Do not bundle unrelated features.
- Do not start implementation if the feature is missing approved rules, actor/permission definition, workflow, data/API impact, or acceptance criteria.
- Use a test pyramid appropriate to the feature: unit, integration, API contract, end-to-end, authorization/security, boundary/negative, concurrency/idempotency, and regression tests as applicable.
- Include failure cases, not only happy paths. Verify unauthorized roles, cross-branch access, invalid IDs, stale states, duplicate requests, payment failure/callback duplication, and race conditions where relevant.
- Run project lint, typecheck, build, and relevant test commands discovered from package scripts. Do not invent script names; inspect package files first.
- Capture test evidence. A test that was not run must be marked NOT RUN, never PASS.
- `ACCEPTED_LOCKED` means frozen against incidental modification, not impossible to change. Locked features require an approved CR with impact analysis, updated specs, regression plan, and re-acceptance.
- Never edit a locked feature merely to make a new feature easier. Prefer a stable public contract or submit a CR.
- After acceptance, update `docs/FEATURE_REGISTER.md`, relevant specs, `docs/DECISION_LOG.md` if a decision was made, and `docs/CHANGELOG.md`.
- Stop at every gate. Do not continue to another task without user instruction/approval.
