# Business Function Catalog

This is the initial product baseline. It is not a final specification. Each item must receive an ID, actor, rules, dependencies, acceptance criteria, and priority before implementation.

Priority meanings:
- **CORE**: required for a usable first release and for the platform's central business lifecycle.
- **COMMON**: expected operational capabilities; build after core foundations or when needed by launch scope.
- **ADVANCED**: expansion, automation, integrations, optimization, or advanced analytics; do not implement by default.

## A. Core functions

| ID | Function | Main actors | Expected capabilities |
|---|---|---|---|
| CORE-001 | Authentication & account | Guest, Member, Staff, Admin | Register, login, logout, password reset, session handling, account status; exact auth provider is an open decision |
| CORE-002 | RBAC & branch scope | All staff/admin roles | Role/permission matrix, assign role, branch grants, backend authorization, denied access audit |
| CORE-003 | Branch foundation | Super Admin, Branch Manager | Branch profile, contact, address, operating status, hours, timezone; branch scope for records |
| CORE-004 | Member management | Receptionist, Branch Manager, Super Admin | Create/update member, contact/profile, member status, search/filter, member detail and history |
| CORE-005 | Membership plan catalog | Admin roles, Guest, Member | Plan list/detail, duration, price, eligibility, benefits, branch availability, publish/unpublish |
| CORE-006 | Membership subscription lifecycle | Member, Receptionist, Accountant, Admin | Purchase, pending payment, activation, renewal, upgrade/downgrade, expiration; pause/cancel policies remain open |
| CORE-007 | Payment lifecycle | Member, Accountant, Admin | Create payment intent/order, verify provider result, payment history, invoice/receipt record, failure handling; provider remains open |
| CORE-008 | Check-in & attendance | Member, Receptionist, Trainer | Validate active membership and branch eligibility, record check-in/out or visit attendance, history |
| CORE-009 | Member portal foundation | Member | Dashboard, profile, current plan, membership status/expiry, bookings summary, payment history, notifications |
| CORE-010 | Admin operational foundation | Admin roles | Overview, navigation, filters, branch context, audit-friendly actions, dashboard metrics grounded in data |
| CORE-011 | Voucher wallet & redemption | Member, Admin, Accountant | Issue/assign, available/used/expired, details, eligibility checks, apply at checkout, redeem only after successful payment |
| CORE-012 | Audit trail | Super Admin, Branch Manager, Accountant | Record security-sensitive and financially relevant actions with actor, time, target, operation, outcome |

## B. Common functions

| ID | Function | Main actors | Expected capabilities |
|---|---|---|---|
| COM-001 | Staff & trainer management | Super Admin, Branch Manager | Staff profiles, role/branch assignment, employment status, trainer specialization |
| COM-002 | Class catalog & categories | Admin, Trainer, Member | Categories, descriptions, levels, capacity defaults, visibility |
| COM-003 | Class schedules | Branch Manager, Trainer, Member | Calendar, session creation, instructor assignment, room/branch, capacity, cancellation |
| COM-004 | Class booking | Member, Receptionist | Eligibility, slot validation, booking/cancel, booking history, capacity control |
| COM-005 | Class attendance | Trainer, Receptionist | Roster, check-in, attended/absent/late/no-show states, correction audit |
| COM-006 | Personal training | Member, Trainer, Admin | PT offering, trainer assignment, session schedule, completion notes |
| COM-007 | Workout progress | Member, Trainer | Workout logs, goals, body measurements, weight tracking, charts, privacy permissions |
| COM-008 | Promotion campaigns | Marketing/Admin | Campaign rules, active period, eligible plan/member cohorts, published state |
| COM-009 | Voucher management | Admin, Accountant | Create/edit, issue/distribute, limits, validity, eligible plans, usage history |
| COM-010 | Notifications | Member, Staff | In-app/email notifications, templates, read/unread, delivery status |
| COM-011 | Payment and invoice administration | Accountant, Admin | Transaction list/detail, reconciliation view, approved refund flow, invoice access |
| COM-012 | Facilities & equipment | Branch Manager, Staff | Facility inventory, equipment status, maintenance records |
| COM-013 | Operational reports | Branch Manager, Accountant, Super Admin | Revenue, active/expired members, attendance, bookings, class utilization, branch filters |
| COM-014 | FAQ/content management | Content/Admin | Public pages, FAQs, policies, trainer/location content where CMS scope is approved |

## C. Advanced functions

| ID | Function | Main actors | Expected capabilities |
|---|---|---|---|
| ADV-001 | Multi-branch membership transfer | Member, Branch Manager | Eligibility, transfer approval, effective dates, history, settlement policy |
| ADV-002 | Membership freeze/pause automation | Member, Receptionist, Admin | Freeze requests, limits, fee rules, date extension, approval and event history |
| ADV-003 | Waitlist and automatic seat allocation | Member, Admin | Queue ordering, expiry window, notifications, atomic promotion to available seat |
| ADV-004 | Recurring/automatic billing | Member, Accountant | Mandates, retry schedule, dunning, cancellation, provider webhooks |
| ADV-005 | Advanced refund and settlement | Accountant, Super Admin | Partial refunds, reversal handling, voucher restoration policy, financial reconciliation |
| ADV-006 | Voucher segmentation and analytics | Marketing/Admin | Cohorts, bulk issuance, campaign performance, expiry reminders, abuse detection |
| ADV-007 | QR/RFID/turnstile access integration | Member, Receptionist, Admin | Device identity, signed tokens, offline-safe event handling, reconciliation |
| ADV-008 | Mobile/PWA and offline check-in | Member, Staff | Installable UI, offline queue, sync conflict resolution, secure local storage |
| ADV-009 | Advanced analytics | Management | Retention/cohort/churn, lifetime value, capacity, trainer/branch performance |
| ADV-010 | External integrations | Admin | Accounting/CRM/marketing APIs, webhook management, retry and dead-letter handling |
| ADV-011 | Background jobs | System Admin | Reminder jobs, expiry jobs, retry queues, scheduled reports, monitoring |
| ADV-012 | Risk and anomaly detection | Accountant, Admin | Duplicate payment patterns, voucher abuse, suspicious access, review workflows |

## D. Cross-cutting capabilities (apply to all relevant functions)
- Search, filters, sort, pagination, and export where authorized.
- Loading, empty, error, success, validation, and access-denied UI states.
- Activity/audit log for sensitive changes.
- Server-side validation, authorization, rate limiting, and safe error handling.
- Accessibility, responsive behavior, localization-ready date/number formatting.
- Observability: structured logs, correlation/request IDs, error tracking, and health checks.

## E. Definition of a function
A catalog row becomes implementable only after its feature specification contains:
1. Feature ID and objective.
2. Actors and RBAC/branch scope.
3. Preconditions and postconditions.
4. Main flow and alternate/exception flows.
5. Business rules and state machine.
6. Data entities/relations and retention/deletion policy.
7. API contracts and error semantics.
8. UI screens/components and all states.
9. Acceptance criteria and test cases.
10. Dependencies and integration points.
