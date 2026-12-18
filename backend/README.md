# HRIS Backend — Employee Core

Express + TypeScript + Supabase (PostgreSQL 15+) backend API and database layer for the **Employee Core HRIS** MVP, adapted from `PLAN.md` and `HRIS_Project_Structure_and_Team_Organization.txt`.

## Folder Structure

```text
backend/
├── src/
│   ├── config/          # Supabase clients, Zod-validated env, domain constants
│   ├── controllers/     # HTTP controllers (auth, user, applicant, employee, leave, setup, audit, report)
│   ├── services/        # Business logic & Supabase/RPC orchestration
│   ├── models/          # Domain models & DTO interfaces
│   ├── routes/          # Express routers with RBAC guards & validation
│   ├── middlewares/     # Auth/RBAC, Zod validation, centralized error handling
│   ├── validators/      # Zod schemas for request body/query/params
│   ├── types/           # Database table types, request & response types
│   ├── utils/           # API response helpers, AppError classes, logger
│   ├── helpers/         # Pure HRIS business rules & CSV serialization
│   ├── app.ts           # Express app factory
│   └── server.ts        # HTTP server entry point
├── supabase/
│   ├── migrations/      # 18 tables, 5+ atomic RPCs, audit triggers, RLS policies
│   ├── seed.sql         # Roles, statuses, employment types, leave types, holidays
│   └── config.toml      # Local Supabase CLI config
├── tests/
│   ├── controllers/     # Controller & route behavior tests
│   ├── services/        # Business rules & service tests
│   └── integration/     # End-to-end Express app integration tests
├── .env                 # Local development env (gitignored)
├── .env.example         # Environment template
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## Roles & Access Control

Enforced at both the Express API layer (`authorize(...)`) and PostgreSQL Row Level Security (`supabase/migrations/004_rls_policies.sql`):

- `hr_admin`: Full Employee Core access (applicants, conversions, employees, setup, leave approvals/balances, reports, read-only audit trail, user management).
- `supervisor`: Team overview, view direct reports, approve/reject direct reports' leave requests (no self-approval), team reports.
- `employee`: Own profile, file/cancel own pending leave requests, view own leave balances & summary.

## Core API Endpoints (`/api/v1`)

| Prefix | Module | Key Endpoints |
| --- | --- | --- |
| `/auth` | Authentication | `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `PATCH /password` |
| `/users` | Accounts (HR) | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` |
| `/applicants` | Applicants (HR) | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `POST /:id/convert` |
| `/employees` | Employees | `GET /` (`?format=csv`), `GET /:id`, `POST /`, `PATCH /:id`, `PATCH /:id/assignment`, `PATCH /:id/status`, `GET /:id/history` |
| `/leave` | Leave | `GET /working-days`, `GET /requests`, `POST /requests`, `POST /requests/:id/decide`, `POST /requests/:id/cancel`, `GET /balances`, `POST /balances/adjust`, `GET /transactions` |
| `/setup` | Setup | CRUD + deactivate (`is_active: false`) for `/departments`, `/positions`, `/employment-types`, `/employment-statuses`, `/leave-types`, `/holidays` |
| `/audit-logs` | Audit (HR) | `GET /` (`?format=csv`) — read-only |
| `/reports` | Dashboard & Reports | `GET /dashboard`, `/headcount`, `/leave-summary`, `/applicant-pipeline`, `/employee-movement`, `/leave-balances`, `/who-is-on-leave`, `/employee-masterlist`, `/turnover-rate`, `/probation-due`, `/audit` |

## Setup & Scripts

1. Copy `.env.example` to `.env` and fill in your Supabase project URL, anon key, and service-role key (never expose the service-role key to the frontend).
2. Apply SQL migrations in `supabase/migrations/` (`001` through `004`) and run `supabase/seed.sql` on your Supabase project.
3. Install dependencies and run:

```bash
npm install
npm run dev        # Start dev server with watch mode
npm run typecheck  # TypeScript strict type check
npm run build      # Compile to dist/
npm test           # Run Vitest unit & integration tests
```
