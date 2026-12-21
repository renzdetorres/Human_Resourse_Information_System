-- ============================================================================
-- Migration 004: Row Level Security (RLS) Policies
-- Enforces HR Admin, Supervisor, and Employee access matrix from PLAN.md.
-- Note: Direct client writes to leave_balances, leave_requests, leave_approvals,
-- leave_transactions, applicant_conversions, id_counters, and audit_logs are
-- blocked; mutations must go through SECURITY DEFINER RPCs / triggers.
-- ============================================================================

-- Helper functions evaluated in RLS policies
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.name
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = auth.uid() AND u.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.current_user_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.employee_id
  FROM public.users u
  WHERE u.id = auth.uid() AND u.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_hr_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'hr_admin', FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_supervisor_of(p_employee_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.id = p_employee_id
      AND e.supervisor_id = public.current_user_employee_id()
  );
$$;

-- Enable RLS on all 18 tables
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employment_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employment_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.id_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicant_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Prevent anonymous (unauthenticated) access across all tables
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- ----------------------------------------------------------------------------
-- Reference & Setup tables (Deactivate instead of delete -> no DELETE policies)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS roles_read_authenticated ON public.roles;
CREATE POLICY roles_read_authenticated ON public.roles
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS employment_statuses_read_authenticated ON public.employment_statuses;
CREATE POLICY employment_statuses_read_authenticated ON public.employment_statuses
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS departments_select ON public.departments;
CREATE POLICY departments_select ON public.departments
  FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('hr_admin', 'supervisor', 'employee'));

DROP POLICY IF EXISTS departments_hr_insert ON public.departments;
CREATE POLICY departments_hr_insert ON public.departments
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS departments_hr_update ON public.departments;
CREATE POLICY departments_hr_update ON public.departments
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS positions_select ON public.positions;
CREATE POLICY positions_select ON public.positions
  FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('hr_admin', 'supervisor', 'employee'));

DROP POLICY IF EXISTS positions_hr_insert ON public.positions;
CREATE POLICY positions_hr_insert ON public.positions
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS positions_hr_update ON public.positions;
CREATE POLICY positions_hr_update ON public.positions
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS employment_types_select ON public.employment_types;
CREATE POLICY employment_types_select ON public.employment_types
  FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('hr_admin', 'supervisor', 'employee'));

DROP POLICY IF EXISTS employment_types_hr_insert ON public.employment_types;
CREATE POLICY employment_types_hr_insert ON public.employment_types
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS employment_types_hr_update ON public.employment_types;
CREATE POLICY employment_types_hr_update ON public.employment_types
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS leave_types_select ON public.leave_types;
CREATE POLICY leave_types_select ON public.leave_types
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS leave_types_hr_insert ON public.leave_types;
CREATE POLICY leave_types_hr_insert ON public.leave_types
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS leave_types_hr_update ON public.leave_types;
CREATE POLICY leave_types_hr_update ON public.leave_types
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS holidays_select ON public.holidays;
CREATE POLICY holidays_select ON public.holidays
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS holidays_hr_insert ON public.holidays;
CREATE POLICY holidays_hr_insert ON public.holidays
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS holidays_hr_update ON public.holidays;
CREATE POLICY holidays_hr_update ON public.holidays
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

-- id_counters: HR Admin read-only; mutations only via SECURITY DEFINER RPCs
DROP POLICY IF EXISTS id_counters_hr_select ON public.id_counters;
CREATE POLICY id_counters_hr_select ON public.id_counters
  FOR SELECT TO authenticated USING (public.is_hr_admin());

-- ----------------------------------------------------------------------------
-- Users
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS users_select_own_or_hr ON public.users;
CREATE POLICY users_select_own_or_hr ON public.users
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_hr_admin());

DROP POLICY IF EXISTS users_hr_insert ON public.users;
CREATE POLICY users_hr_insert ON public.users
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS users_hr_update ON public.users;
CREATE POLICY users_hr_update ON public.users
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

-- ----------------------------------------------------------------------------
-- Applicants & Conversions (HR Admin only; no delete)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS applicants_hr_select ON public.applicants;
CREATE POLICY applicants_hr_select ON public.applicants
  FOR SELECT TO authenticated USING (public.is_hr_admin());

DROP POLICY IF EXISTS applicants_hr_insert ON public.applicants;
CREATE POLICY applicants_hr_insert ON public.applicants
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS applicants_hr_update ON public.applicants;
CREATE POLICY applicants_hr_update ON public.applicants
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS applicant_conversions_hr_select ON public.applicant_conversions;
CREATE POLICY applicant_conversions_hr_select ON public.applicant_conversions
  FOR SELECT TO authenticated USING (public.is_hr_admin());

-- ----------------------------------------------------------------------------
-- Employees & Employment History
-- HR Admin: all | Supervisor: own team + self | Employee: self only
-- (Employees retrieve non-PII supervisor info via get_my_supervisor() RPC)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS employees_select ON public.employees;
CREATE POLICY employees_select ON public.employees
  FOR SELECT TO authenticated
  USING (
    public.is_hr_admin()
    OR id = public.current_user_employee_id()
    OR supervisor_id = public.current_user_employee_id()
  );

DROP POLICY IF EXISTS employees_hr_insert ON public.employees;
CREATE POLICY employees_hr_insert ON public.employees
  FOR INSERT TO authenticated WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS employees_hr_update ON public.employees;
CREATE POLICY employees_hr_update ON public.employees
  FOR UPDATE TO authenticated USING (public.is_hr_admin()) WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS employment_history_select ON public.employment_history;
CREATE POLICY employment_history_select ON public.employment_history
  FOR SELECT TO authenticated
  USING (
    public.is_hr_admin()
    OR employee_id = public.current_user_employee_id()
    OR public.is_supervisor_of(employee_id)
  );

-- ----------------------------------------------------------------------------
-- Leave Balances, Requests, Approvals, Transactions
-- Read-only via RLS; all writes must go through atomic SECURITY DEFINER RPCs.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS leave_balances_select ON public.leave_balances;
CREATE POLICY leave_balances_select ON public.leave_balances
  FOR SELECT TO authenticated
  USING (
    public.is_hr_admin()
    OR employee_id = public.current_user_employee_id()
    OR public.is_supervisor_of(employee_id)
  );

DROP POLICY IF EXISTS leave_requests_select ON public.leave_requests;
CREATE POLICY leave_requests_select ON public.leave_requests
  FOR SELECT TO authenticated
  USING (
    public.is_hr_admin()
    OR employee_id = public.current_user_employee_id()
    OR public.is_supervisor_of(employee_id)
  );

DROP POLICY IF EXISTS leave_approvals_select ON public.leave_approvals;
CREATE POLICY leave_approvals_select ON public.leave_approvals
  FOR SELECT TO authenticated
  USING (
    public.is_hr_admin()
    OR EXISTS (
      SELECT 1
      FROM public.leave_requests lr
      WHERE lr.id = request_id
        AND (lr.employee_id = public.current_user_employee_id() OR public.is_supervisor_of(lr.employee_id))
    )
  );

DROP POLICY IF EXISTS leave_transactions_select ON public.leave_transactions;
CREATE POLICY leave_transactions_select ON public.leave_transactions
  FOR SELECT TO authenticated
  USING (
    public.is_hr_admin()
    OR employee_id = public.current_user_employee_id()
    OR public.is_supervisor_of(employee_id)
  );

-- ----------------------------------------------------------------------------
-- Audit Logs (HR Admin read-only; no insert/update/delete from app users)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_hr_select ON public.audit_logs;
CREATE POLICY audit_logs_hr_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_hr_admin());
