# Employee Core HRIS — Backend API Documentation (`/api/v1`)

Express + TypeScript + Supabase API aligned with the hardened database layer (`supabase/migrations/001`–`004`).

## Authentication & Response Envelope

- **Base URL:** `http://localhost:4000/api/v1` (health check at `GET /health`)
- **Auth Header:** `Authorization: Bearer <supabase_access_token>`
- **Success Envelope:**
  ```json
  {
    "success": true,
    "message": "Human-readable status",
    "data": {},
    "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 }
  }
  ```
- **Error Envelope:**
  ```json
  {
    "success": false,
    "message": "Error description",
    "code": "VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | CONFLICT | BAD_REQUEST | TOO_MANY_REQUESTS",
    "errors": [{ "field": "start_date", "message": "Invalid calendar date" }]
  }
  ```

---

## 1. Auth (`/api/v1/auth`)

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `POST` | `/login` | Public (rate-limited) | Body: `{ email, password }`. Returns `{ access_token, refresh_token, expires_at, user }`. |
| `POST` | `/refresh` | Public (rate-limited) | Body: `{ refresh_token }`. Returns refreshed session & profile. |
| `POST` | `/logout` | Authenticated | Signs out current Supabase session. |
| `GET` | `/me` | Authenticated | Returns current `users` profile joined with `roles`. |
| `PATCH` | `/password` | Authenticated | Body: `{ current_password, new_password }`. Verifies current password before updating. |

---

## 2. User Access (`/api/v1/users`) — HR Admin Only

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/` | Query: `role`, `is_active`, `search`, `page`, `limit`. Paginated. |
| `GET` | `/:id` | Get user by UUID. |
| `POST` | `/` | Body: `{ email, password, display_name, role, employee_id? }`. Provisions Supabase Auth + `public.users` (recorded under HR Admin's `auth.uid()`). |
| `PATCH` | `/:id` | Body: `{ display_name?, role?, employee_id?, is_active? }`. Syncs `is_active` ban/unban to Supabase Auth. |
| `POST` | `/:id/reset-password` | Body: `{ new_password }`. HR Admin password reset. |

---

## 3. Applicants (`/api/v1/applicants`) — HR Admin Only

| Method | Path | Backing RPC / Table | Notes |
| --- | --- | --- | --- |
| `GET` | `/` | `applicants` | Query: `status`, `position_applied_id`, `search`, `page`, `limit`. |
| `GET` | `/:id` | `applicants` | Includes `position`, `department`, and `conversion`. |
| `GET` | `/:id/history` | `get_applicant_history` RPC | Status & edit audit timeline for `/applicants/:id`. |
| `POST` | `/` | `applicants` | Auto-generates `APP-YYYY-NNNNN` via DB trigger. |
| `PATCH` | `/:id` | `applicants` | Enforces pipeline transitions; blocks editing `Converted` applicants. |
| `POST` | `/:id/convert` | `convert_applicant` RPC | Atomic conversion: creates `EMP-YYYY-NNNNN`, logs history, grants yearly leave credits. Requires `clearance_confirmed: true`. |

---

## 4. Employees (`/api/v1/employees`)

| Method | Path | Access | Backing RPC / Table | Notes |
| --- | --- | --- | --- | --- |
| `GET` | `/me` | All authenticated | `employees` + `get_my_supervisor` | Own employee profile enriched with safe non-PII `supervisor_summary`. |
| `GET` | `/me/supervisor` | All authenticated | `get_my_supervisor` RPC | Safe non-PII direct supervisor summary (`employee_no`, `full_name`, `email`, `department_name`, `position_title`). |
| `GET` | `/` | All (RLS-scoped) | `employees` | Query: `department_id`, `status`, `employment_type_id`, `supervisor_id`, `search`, `format=json\|csv`, `page`, `limit`. |
| `GET` | `/:id` | All (RLS-scoped) | `employees` | Enriches `supervisor_summary` for self-view when RLS hides supervisor row. |
| `GET` | `/:id/history` | All (RLS-scoped) | `employment_history` | Ordered by `effective_date DESC`. |
| `POST` | `/` | HR Admin | `create_direct_hire` RPC | Atomic direct hire (`EMP-YYYY-NNNNN` + `Hire` history + initial leave credits). |
| `PATCH` | `/:id` | HR Admin | `employees` | Personal/contact details only (`first_name`, `last_name`, `email`, `phone`, `birth_date`, `address`, `civil_status`). |
| `PATCH` | `/:id/assignment` | HR Admin | `change_employee_assignment` RPC | Atomic transfer/promotion/supervisor change (`supervisor_id: null` clears supervisor) + `employment_history`. |
| `PATCH` | `/:id/status` | HR Admin | `change_employment_status` RPC | Atomic status transition with required `reason` & `effective_date`. |

---

## 5. Leave Management (`/api/v1/leave`)

| Method | Path | Access | Backing RPC / Table | Notes |
| --- | --- | --- | --- | --- |
| `GET` | `/working-days` | All authenticated | `count_working_days` RPC | Query: `start_date`, `end_date`, `is_half_day`. Returns working days & holidays in range. |
| `GET` | `/calendar` | All authenticated | `get_leave_calendar` RPC | Query: `start_date`, `end_date`, `department_id?`, `employee_id?`, `leave_type_id?`, `status?`. Masks `reason` and computes `can_decide` by role. |
| `GET` | `/requests` | All (RLS-scoped) | `leave_requests` | Query: `employee_id`, `leave_type_id`, `status`, `start_date`, `end_date`, `year`, `page`, `limit`. |
| `GET` | `/requests/:id` | All (RLS-scoped) | `leave_requests` | Includes employee, leave type, and `leave_approvals`. |
| `POST` | `/requests` | All (own); HR (any) | `file_leave` RPC | Same-year only; `is_half_day: true` requires `half_day_period: 'AM' \| 'PM'`. |
| `POST` | `/requests/:id/decide` | HR Admin, Supervisor | `decide_leave` RPC | Blocks self-approval; unpaid overflow requires HR Admin; rejection requires `remarks`. |
| `POST` | `/requests/:id/cancel` | Owner (`Pending`), HR (`Pending` or pre-start `Approved`) | `cancel_leave` RPC | Refunds paid credits when HR cancels pre-start approved leave. |
| `GET` | `/balances` | All (RLS-scoped) | `leave_balances` | Query: `employee_id`, `leave_type_id`, `year`. |
| `POST` | `/balances/adjust` | HR Admin | `adjust_leave_balance` RPC | Body: `{ employee_id, leave_type_id, year, amount, reason, txn_type }`. `Grant` requires `amount > 0`. |
| `GET` | `/transactions` | All (RLS-scoped) | `leave_transactions` | Credit audit ledger (up to 200 recent entries). |

---

## 6. Setup & Reference Tables (`/api/v1/setup`)

- Read (`GET`): All authenticated users (RLS enforced).
- Write (`POST`, `PATCH`): HR Admin only. Deactivate with `PATCH { "is_active": false }` — no `DELETE` routes.
- Endpoints:
  - `GET /roles`
  - `GET /employment-statuses`
  - `GET | POST | PATCH /departments` (`?include_inactive=true`)
  - `GET | POST | PATCH /positions` (`?department_id=<uuid>&include_inactive=true`)
  - `GET | POST | PATCH /employment-types` (`?include_inactive=true`)
  - `GET | POST | PATCH /leave-types` (`?include_inactive=true`; unpaid types require `default_credits: 0`)
  - `GET | POST | PATCH /holidays` (`?year=2026&include_inactive=true`)

---

## 7. Audit Trail (`/api/v1/audit-logs`) — HR Admin Only (Read-Only)

- `GET /` — Query: `actor_id`, `table_name`, `action`, `from_date`, `to_date`, `format=json|csv`, `page`, `limit`.

---

## 8. Dashboard & Reports (`/api/v1/reports`)

All report endpoints support `?format=json|csv`.

| Path | Roles | Key Query Params |
| --- | --- | --- |
| `GET /dashboard` | All (role-scoped) | — |
| `GET /headcount` | HR Admin, Supervisor | `format` |
| `GET /leave-summary` | HR Admin, Supervisor | `year`, `format` |
| `GET /employee-movement` | HR Admin, Supervisor | `year`, `format` |
| `GET /who-is-on-leave` | HR Admin, Supervisor | `start_date`, `end_date`, `department_id?`, `format` |
| `GET /applicant-pipeline` | HR Admin | `format` |
| `GET /leave-balances` | HR Admin | `year`, `format` |
| `GET /employee-masterlist` | HR Admin | `department_id?`, `format` |
| `GET /turnover-rate` | HR Admin | `year`, `format` |
| `GET /probation-due` | HR Admin | `within_days` (default `30`), `format` |
| `GET /audit` | HR Admin | `actor_id`, `table_name`, `action`, `from_date`, `to_date`, `format` |
