# HRIS Backend — Employee Core

Express + TypeScript + Supabase (PostgreSQL 15+) backend API for the **Employee Core HRIS** MVP, aligned with the hardened database layer in [../supabase/](../supabase/) (`001`–`004` migrations, 18 tables, 11 `SECURITY DEFINER` RPCs, audit triggers, and RLS policies).

## Folder Structure

```text
backend/
├── src/
│   ├── config/          # Supabase clients, Zod-validated env, domain constants
│   ├── controllers/     # HTTP controllers (auth, user, applicant, employee, leave, setup, audit, report)
│   ├── services/        # Business logic & Supabase/RPC orchestration
│   ├── models/          # Domain models & DTO interfaces
│   ├── routes/          # Express routers with RBAC guards, rate limiting & validation
│   ├── middlewares/     # Auth/RBAC, rate limiter, Zod validation, centralized error handling
│   ├── validators/      # Zod schemas for request body/query/params (strict calendar dates)
│   ├── types/           # Database table & RPC types (synced with root src/types/database.types.ts)
│   ├── utils/           # API response helpers, AppError classes, Postgres error mapper, logger
│   ├── helpers/         # Pure HRIS business rules, search sanitizer & CSV serialization
│   ├── app.ts           # Express app factory
│   └── server.ts        # HTTP server entry point
├── tests/
│   ├── controllers/     # Middleware, rate-limit, validator & error mapping tests
│   ├── services/        # Business rules & RPC contract tests
│   └── integration/     # Express app route & auth/validation integration tests
├── .env                 # Local development env (gitignored)
├── .env.example         # Environment template
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## Roles & Access Control

Enforced at both the Express API layer (`authorize(...)`) and PostgreSQL Row Level Security ([../supabase/migrations/004_rls_policies.sql](../supabase/migrations/004_rls_policies.sql)):

- `hr_admin`: Full Employee Core access (applicants, conversions, employees, setup, leave approvals/balances, reports, read-only audit trail, user management).
- `supervisor`: Team overview, view direct reports, approve/reject direct reports' leave requests (no self-approval; unpaid overflow requires HR Admin), team reports, leave calendar.
- `employee`: Own profile (`/employees/me` + `/employees/me/supervisor`), file/cancel own pending leave requests, view own leave balances & coverage calendar (reasons masked).

## Core API Endpoints (`/api/v1`)

Full contract documentation: [../docs/api-documentation/README.md](../docs/api-documentation/README.md).

| Prefix | Module | Key Endpoints |
| --- | --- | --- |
| `/auth` | Authentication | `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `PATCH /password` |
| `/users` | Accounts (HR) | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `POST /:id/reset-password` |
| `/applicants` | Applicants (HR) | `GET /`, `GET /:id`, `GET /:id/history`, `POST /`, `PATCH /:id`, `POST /:id/convert` |
| `/employees` | Employees | `GET /me`, `GET /me/supervisor`, `GET /` (`?format=csv`), `GET /:id`, `POST /`, `PATCH /:id`, `PATCH /:id/assignment`, `PATCH /:id/status`, `GET /:id/history` |
| `/leave` | Leave | `GET /working-days`, `GET /calendar`, `GET /requests`, `GET /requests/:id`, `POST /requests`, `POST /requests/:id/decide`, `POST /requests/:id/cancel`, `GET /balances`, `POST /balances/adjust`, `GET /transactions` |
| `/setup` | Setup | `GET /roles`, `GET /employment-statuses`, CRUD + deactivate (`is_active: false`) for `/departments`, `/positions`, `/employment-types`, `/leave-types`, `/holidays` |
| `/audit-logs` | Audit (HR) | `GET /` (`?format=csv`) — read-only |
| `/reports` | Dashboard & Reports | `GET /dashboard`, `/headcount`, `/leave-summary`, `/applicant-pipeline`, `/employee-movement`, `/leave-balances`, `/who-is-on-leave`, `/employee-masterlist`, `/turnover-rate`, `/probation-due`, `/audit` |

## Setup & Scripts

1. Copy `.env.example` to `.env` and fill in your Supabase project URL, anon key, and service-role key (never expose the service-role key to the frontend).
2. Apply SQL migrations in `../supabase/migrations/` (`001` through `004`) and run `../supabase/seed.sql` on your Supabase project.
3. Install dependencies and run:

```bash
npm install
npm run dev        # Start dev server with watch mode
npm run typecheck  # TypeScript strict type check
npm run build      # Compile to dist/
npm test           # Run Vitest unit & integration tests
```
