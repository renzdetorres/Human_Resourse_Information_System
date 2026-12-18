# Folder Structure and Ownership

Based on the team's structure template, trimmed to the Employee Core scope. Modules not in scope (attendance, payroll, recruitment, performance) are omitted and can be added when approved.

## Tree

```
Human_Resourse_Information_System/
├── public/                      static files (favicon, images)
├── src/
│   ├── assets/                  images, icons, global styles
│   │   └── styles/              tokens.css (colors, spacing, type), global.css
│   ├── components/              REUSABLE UI shared by all features
│   │   ├── common/              Button, Input, Select, Modal, DataTable,
│   │   │                        Loading, EmptyState, StatusBadge, ConfirmDialog
│   │   ├── layout/              Sidebar, Navbar, Footer, MainLayout
│   │   └── forms/               shared form fields (FormField, DatePicker...)
│   ├── features/                HRIS MODULES (one folder per module)
│   │   ├── auth/                login, session, role loading
│   │   ├── dashboard/           role-specific dashboards
│   │   ├── applicants/          applicant list/detail, convert-to-employee
│   │   ├── employees/           list, profile, history, status change
│   │   ├── leave/               file/approve/cancel, balances
│   │   ├── reports/             headcount, leave summary, pipeline, movement
│   │   ├── audit/               audit trail viewer
│   │   └── setup/               departments, positions, types, leave types, holidays
│   │       (each has: components/ pages/ services/ hooks/ types/ as needed)
│   ├── hooks/                   shared hooks (useDebounce, usePermissions)
│   ├── lib/                     supabase.ts (client), queryClient.ts, utils.ts
│   ├── routes/                  AppRoutes.tsx, ProtectedRoute.tsx, menuConfig.ts
│   ├── types/                   database.types.ts (generated), global.types.ts
│   ├── utils/                   dateHelpers.ts, validators.ts, csv.ts
│   ├── App.tsx
│   └── main.tsx
├── supabase/                    migrations, functions, seed.sql, config.toml
├── tests/                       unit/, integration/, e2e/
├── docs/
│   ├── design/                  these docs
│   ├── system-architecture/
│   ├── database-design/
│   ├── api-documentation/
│   └── testing-documentation/
├── .env.example
├── .gitignore
├── eslint.config.js
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## `components/` vs `features/`

- `components/` = reusable, no HRIS knowledge. `Button.tsx` goes in `components/common/`.
- `features/` = specific to one module. `EmployeeTable.tsx` goes in `features/employees/components/`.
- If two features need the same component, move it up to `components/`. Do not import from another feature's folder.

## Feature module pattern

Example, `features/employees/`:

| File | Responsibility |
| --- | --- |
| `pages/EmployeeListPage.tsx`, `EmployeeProfilePage.tsx`, `AddEmployeePage.tsx` | Route-level screens |
| `components/EmployeeTable.tsx`, `EmployeeForm.tsx`, `EmployeeFilters.tsx` | Pieces used by those pages |
| `services/employeeService.ts` | The only place that calls Supabase for employees |
| `hooks/useEmployees.ts` | TanStack Query wrappers around the service |
| `types/employee.types.ts` | Types for this module |

Rule: **pages and components never call Supabase directly.** They use hooks, hooks use services, services use `lib/supabase.ts`. This keeps the Backend and Database developers' contract in one place.

Leave actions (`file_leave`, `decide_leave`, `cancel_leave`) and conversion (`convert_applicant`) are `supabase.rpc` calls inside the matching service file.

## Naming conventions

- Components and pages: `PascalCase.tsx`. Hooks: `useThing.ts`. Services: `thingService.ts`. Types: `thing.types.ts`.
- Folders: `lowercase` or `kebab-case`.
- One component per file. Named exports, except pages which use default exports for lazy loading.
- Database column names are `snake_case`; map to `camelCase` in the service layer, not in components.

## Ownership (primary, not restrictions)

| Developer | Branch | Primary areas |
| --- | --- | --- |
| 1 Team Lead | `Developer` | `src/routes/`, `src/components/layout/`, project config, `docs/system-architecture/`, merges to main |
| 2 Frontend | `Frontend` | `src/components/`, `src/assets/`, frontend pages and components in features |
| 3 Backend | `Backend` | Services, auth/authorization, `src/lib/supabase.ts` (assumed) |
| 4 Database | `Database` | `supabase/` (migrations, RLS, seed), `database.types.ts`, `docs/database-design/` |

Open item: the team's structure doc describes Developer 4 as Junior/Testing (owning `tests/`). Confirm which version applies. Either way, everyone tests their own work.

## Workflow

`feature/*` or `fix/*` branches, PRs into the integration branch, reviewed by another developer, merged by the Team Lead. Frontend work currently goes to `origin/Frontend`; the Team Lead reviews it and merges onward. Coordinate before touching shared files (`routes/`, `components/layout/`, `types/`, `lib/`).
