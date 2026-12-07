<div align="center">

![StudioCalendar: studio operations, trainer workspace, and customer bookings](docs/media/project-banner.svg)

**A multi-tenant Pilates studio booking application with role-specific workspaces, credit-based memberships, and transactional booking workflows.**

[Hosted application](https://studioflow-phi-five.vercel.app) · [Product scope](docs/PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md) · [Implementation status](docs/STATUS.md)

![Next.js](https://img.shields.io/badge/Next.js-16-111827?logo=nextdotjs) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![Firebase](https://img.shields.io/badge/Firebase-DD2C00?logo=firebase&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)

</div>

## Overview

StudioCalendar, called StudioFlow in the source documentation, organizes class scheduling, customer bookings, memberships, and trainer attendance for Pilates studios. Each user enters the workspace associated with their verified studio membership and roles.

Super Admin provisions studios, owners and staff manage operations, trainers work with assigned sessions, and customers manage their own bookings and credits. The application uses Next.js App Router, React, TypeScript, Firebase Authentication, and Firestore.

The hosted application is login-only and requires an authorized account. There is no public self-service studio signup or shared demo login.

## What it does

- **Studio setup and access:** platform-led provisioning, studio lifecycle controls, role-based routing, and owner-managed invitations.
- **Class scheduling:** reusable classes, dated sessions, trainer assignments, capacity controls, overlap validation, and studio-local time handling.
- **Memberships and credits:** plans, subscription assignment, credit balances, expiry handling, reasoned adjustments, and an append-only ledger.
- **Customer bookings:** availability, booking confirmation, upcoming/history views, cancellation, and atomic rescheduling.
- **Trainer attendance:** assigned schedules, session rosters, attendance/no-show recording, and audited staff corrections.
- **Waitlists:** FIFO entries and automatic promotion through the existing booking and credit transaction.
- **Incident review:** late-cancellation/no-show records, owner policies, waivers, and factual reversals with audit history.

Manual subscription lifecycle and pause behavior are implemented with automated coverage; live operator/customer verification remains pending. Online billing and notification delivery remain future work. See [current status](docs/STATUS.md) for the full boundary.

## Engineering highlights

- **Server-verified tenant boundaries.** Studio context comes from an authenticated active membership; a client-provided studio ID cannot grant access.
- **Transactional booking consistency.** Booking, capacity, credit reservation, ledger, and audit updates execute together in trusted server operations.
- **Retry-aware mutations.** Deterministic identities and operation IDs help prevent duplicate bookings and repeated credit movements.
- **Explicit lifecycle rules.** Cancellations, rescheduling, attendance, and waitlist promotion share the same membership and credit constraints.
- **Restricted browser data access.** Firestore rules deny direct browser access; trusted Admin SDK operations enforce domain authorization.
- **Targeted automated coverage.** Unit and emulator suites cover access, schedules, bookings, credits, attendance, incidents, waitlists, and regression cases.

```mermaid
flowchart LR
    Roles[Owner / Staff / Trainer / Customer] --> UI[Next.js workspaces]
    UI --> Session[Verified server session]
    Session --> Access[Active studio membership and role]
    Access --> Actions[Trusted server operations]
    Actions --> DB[(Studio-scoped Firestore)]
    Actions --> Ledger[Credit ledger and audit events]
```

## Run locally

Use **Node.js 22.x**, npm, and a Firebase development project with email/password authentication and Firestore enabled.

```bash
git clone https://github.com/ruchitagodse/pilatesstudiocalendar.git
cd pilatesstudiocalendar
npm ci
```

Copy `.env.example` to `.env.local` and replace all placeholders with values from the same Firebase development project. Admin SDK credentials stay server-only. `.env.development.local` and `.env.production.local`, when present, override `.env.local` for their respective modes; see the [environment guide](docs/FIREBASE_ENVIRONMENTS.md).

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000). The root route shows login; a valid Firebase identity also needs an active application membership to enter a studio workspace.

For a new development project, create your operator identity in Firebase Authentication and grant initial platform access using its UID:

```bash
npm run bootstrap:super-admin -- --uid=YOUR_DEVELOPMENT_FIREBASE_UID
```

Sign in as that operator to provision a studio and initial owner through `/super-admin`. Owners can then configure their studio and invite members. Apply the checked-in Firestore rules and indexes to your own development project before evaluating protected workflows. The bootstrap command writes administrator authority to the configured project, so use your development configuration.

## Development checks

```bash
npm run lint
npm run typecheck
npm test
npm run test:emulator
npm run build
```

The emulator command requires the Firebase CLI and a compatible Java installation. It targets the isolated `demo-studioflow` project. Builds require correctly configured Firebase environment values. Test commands describe the available suite; hosted end-to-end behavior needs separate verification.

## Repository guide

```text
app/                    Role workspaces, server actions, and auth routes
app/components/         Shared presentation and interactive components
lib/                    Authorization, schedules, bookings, credits, and policies
lib/firebase/           Client/Admin SDK and Firestore infrastructure
tests/                  Unit tests and emulator regressions
scripts/                Operator bootstrap and Firestore read audit
firestore.rules         Browser access policy
firestore.indexes.json  Query indexes
docs/                   Product rules, architecture, and implementation status
```

## Design decisions and current scope

One verified studio per normal user keeps tenant entry explicit. Server transactions keep capacity and credit balances consistent, while ledger and audit records preserve business history. Studio-local scheduling handles timezone-sensitive operations without relying on a visitor's device timezone.

This project is under active development. The [production-readiness review](docs/PRODUCTION_READINESS_REVIEW.md) records environment checks and hosted verification still required; the hosted link is not a claim of production readiness. The separate [StudioCalendar landing page](https://github.com/ruchitagodse/studiocalendar) handles product presentation and enquiries.

Maintained by [Ruchita Godse](https://github.com/ruchitagodse).
