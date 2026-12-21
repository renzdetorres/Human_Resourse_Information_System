# Employee Core HRIS — Database Design & Supabase Guide

PostgreSQL 15+ / Supabase schema, atomic RPCs, audit triggers, Row Level Security (RLS) policies, seed data, and verification tests for the **Employee Core HRIS** MVP (`PLAN.md`).

## Files Owned by the `database` Branch

| Path | Purpose |
| --- | --- |
| `supabase/config.toml` | Local Supabase CLI project config |
| `supabase/migrations/001_initial_schema.sql` | 18 tables, constraints, indexes, `updated_at` triggers |
| `supabase/migrations/002_functions_and_rpcs.sql` | Gap-safe ID counter, working-day calc, and 11 hardened `SECURITY DEFINER` RPCs |
| `supabase/migrations/003_audit_triggers.sql` | Automatic audit triggers across 14 operational tables + immutable `audit_logs` |
| `supabase/migrations/004_rls_policies.sql` | RLS enabled on all 18 tables enforcing `hr_admin`, `supervisor`, and `employee` access |
| `supabase/seed.sql` | Roles, employment statuses, employment types, leave types (`VL 15`, `SL 15`, `EL 3`, `LWOP`), sample departments/positions, 2026 holidays |
| `supabase/tests/rls_and_rpcs_verification.sql` | End-to-end SQL test suite (`BEGIN ... ROLLBACK`) verifying RLS & RPCs across all 3 roles |
| `src/types/database.types.ts` | Shared TypeScript types for all 18 tables and 11 RPC signatures |

## Security & Integrity Highlights

- **No spoofable actor parameters:** Every `SECURITY DEFINER` RPC resolves the caller strictly from `auth.uid()` (never a client-supplied `actor_id`).
- **Restricted internal helpers:** `next_sequence_id`, `get_user_role_name`, and `assert_position_in_department` are revoked from `PUBLIC`, `anon`, and `authenticated`.
- **Immutable IDs & RPC-enforced mutations:** `BEFORE UPDATE` guard triggers on `applicants` and `employees` block changes to `applicant_no`, `employee_no`, and `applicant_id`, prevent editing already-`Converted` applicants, and require status/assignment changes to go through `change_employment_status()` / `change_employee_assignment()` so `employment_history` is never skipped.
- **Department-position integrity:** `convert_applicant`, `create_direct_hire`, and `change_employee_assignment` verify that the position is active and belongs to the chosen department.
- **Atomic workflows:** Applicant conversion, direct hire, assignment changes, employment status changes, leave filing, leave approvals/rejections, cancellations, and balance adjustments all execute in single database transactions.
- **Leave rules:** Excludes weekends & active `holidays`, supports `0.5`-day requests (allowing `AM` + `PM` pairing on the same date while blocking duplicate/full-day overlap), rejects cross-year spans (`chk_leave_same_year`), blocks self-approval, requires HR Admin approval for unpaid overflow on paid leave types, blocks granting credits on unpaid leave types (`LWOP`), and refunds paid credits on pre-start cancellation by HR Admin.
- **Leave calendar privacy:** `get_leave_calendar(...)` exposes coverage to all roles while masking `reason` to `NULL` unless the caller is HR Admin, the employee themselves, or the employee's direct supervisor, and aligns `can_decide` with HR-only approval for unpaid overflow requests.
- **Supervisor privacy:** `get_my_supervisor()` lets employees view non-PII supervisor details (`employee_no`, `full_name`, `email`, department, position) without exposing private personal fields via `employees` RLS.
- **Immutable audit trail:** `audit_logs` blocks `UPDATE`, `DELETE`, and `TRUNCATE` via both `REVOKE` and `BEFORE UPDATE OR DELETE` trigger.

## RPC Reference (`supabase.rpc(...)`)

| RPC | Allowed Roles | Description |
| --- | --- | --- |
| `count_working_days(p_start_date, p_end_date, p_is_half_day)` | All authenticated | Preview working days excluding weekends & active holidays |
| `convert_applicant(...)` | `hr_admin` | Convert `Hired` applicant -> `EMP-YYYY-NNNNN`, log history, grant credits |
| `create_direct_hire(...)` | `hr_admin` | Atomic direct hire -> `EMP-YYYY-NNNNN`, log `Hire`, grant credits |
| `change_employee_assignment(...)` | `hr_admin` | Atomic dept/position/type/supervisor change + `employment_history` |
| `change_employment_status(...)` | `hr_admin` | Atomic status change with required reason & effective date |
| `file_leave(...)` | All (own); `hr_admin` (any) | Validate working days, overlap & credits; save `Pending` |
| `decide_leave(p_request_id, p_decision, p_remarks)` | `hr_admin`, direct `supervisor` | Approve (deduct credits) or Reject (remarks required); blocks self-approval |
| `cancel_leave(p_request_id, p_remarks)` | Owner (`Pending`), `hr_admin` (`Pending` or pre-start `Approved`) | Cancel request & refund credits if approved |
| `adjust_leave_balance(...)` | `hr_admin` | Grant or adjust credits with required reason & transaction log |
| `get_leave_calendar(...)` | All authenticated | Coverage calendar with role-based `reason` masking |
| `get_applicant_history(p_applicant_id)` | `hr_admin` | Applicant audit/status timeline |
| `get_my_supervisor()` | All authenticated | Safe non-PII summary of caller's direct supervisor |

## Applying to a Live Supabase Project

1. Run migrations in order in the Supabase SQL Editor (or via `supabase db push`):
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_functions_and_rpcs.sql`
   - `supabase/migrations/003_audit_triggers.sql`
   - `supabase/migrations/004_rls_policies.sql`
2. Seed default reference data:
   - `supabase/seed.sql`
3. Verify RLS & RPCs across all 3 roles (leaves no test data because it ends in `ROLLBACK`):
   - Run `supabase/tests/rls_and_rpcs_verification.sql` in the Supabase SQL Editor.
