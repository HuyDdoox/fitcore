# Project Overview

## Product
**Gym** — multi-branch fitness management platform with 6-role RBAC (ADR-008).

## Product surfaces
- Public Website: marketing, locations, trainers/classes, membership discovery, registration/login, purchase and payment result.
- Member Portal: member self-service, active membership, renewal/upgrade, class and PT booking, workout progress, voucher wallet, payments, notifications, profile.
- Admin Dashboard: operational overview and branch-aware administration for members, memberships, staff/trainers, classes, bookings, facilities, payments, promotions/vouchers, reports, and system settings.

## Design direction
Premium Black & Orange:
- Black `#111111`
- Orange `#F97316`
- White `#FFFFFF`
- Light Gray `#F4F4F5`
- Dark Surface `#27272A`
- Success `#16A34A`
- Typography: Manrope or Inter (verify installed fonts and licensing before adding assets).

Visual principles:
- Public Website: cinematic, premium, dark, editorial, conversion-oriented.
- Member Portal: light SaaS dashboard, clear hierarchy, mobile-first.
- Admin Dashboard: persistent dark sidebar with light working canvas, dense but readable tables, filters, charts, and clear status semantics.
- Responsive desktop/tablet/mobile; shared tokens and components; accessible contrast, focus states, keyboard navigation, and form feedback.

## Product decisions already made
- Architecture is decoupled: Next.js (App Router) frontend (ADR-009) → Express API (JWT + HttpOnly Cookie, ADR-010) → Supabase PostgreSQL (Prisma 5.22, ADR-003).
- Voucher System replaces Loyalty Points completely (ADR-004; legacy FE mock points will be dropped in Next.js rebuild).
- Multi-branch and RBAC are required product concerns.
- Technology stack is defined in `TECHNOLOGY_RULES.md`.

## Decisions intentionally still open
Do not invent final decisions for:
- Payment gateway/provider and supported payment methods.
- Authentication ownership: Supabase Auth vs Express-managed auth; decide after security and deployment review.
- Exact membership pause/freeze, cancellation, refund, transfer, grace-period, and proration policies.
- Exact class cancellation/no-show/waitlist policies.
- Voucher stacking, refund-after-redemption, and restoration rules.
- Exact tax/VAT/invoice requirements and currency/rounding rules.
- Exact branch time zone, holidays, and operating-hours policy.
- Whether QR, RFID, turnstile, mobile app, or offline check-in is in MVP.
