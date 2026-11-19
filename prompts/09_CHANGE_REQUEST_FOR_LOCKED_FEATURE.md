# TASK — CHANGE REQUEST FOR A LOCKED FEATURE

A locked feature cannot be changed as an incidental side effect.

Inputs:
- CR ID: [CR-ID]
- Feature ID(s): [LOCKED FEATURE IDS]
- Requested change: [DESCRIPTION]
- Reason/business value: [WHY]

First perform analysis only:
1. Identify affected business rules, use cases, workflows, ERD, API contracts, UI/UX, tests, and dependent features.
2. Assess data migration/backfill, compatibility, security, performance, and rollback risks.
3. Identify regression tests and features that may need temporary reopening.
4. Propose updated specs and acceptance criteria.
5. State which features must be reopened and why.

Do not edit code or schema until the product owner approves the CR and the impact analysis. After approval, implement only the approved change, run strict QA, update decision/change logs, and re-lock affected features.
