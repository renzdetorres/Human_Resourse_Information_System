-- ============================================================================
-- Migration 001: Employee Core HRIS Initial Schema (18 Tables)
-- Aligned with PLAN.md (PostgreSQL 15+ / Supabase)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Helper trigger function for updated_at timestamps
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  id SMALLSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name IN ('hr_admin', 'supervisor', 'employee')),
  description TEXT
);

-- ----------------------------------------------------------------------------
-- 2. employment_statuses (reference table)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employment_statuses (
  code TEXT PRIMARY KEY CHECK (code IN ('Active', 'Suspended', 'Resigned', 'Terminated', 'Retired')),
  label TEXT NOT NULL,
  is_separated BOOLEAN NOT NULL DEFAULT FALSE
);

-- ----------------------------------------------------------------------------
-- 3. departments (deactivate instead of delete)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_departments_updated_at ON public.departments;
CREATE TRIGGER trg_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. positions (a position belongs to one department)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (department_id, title)
);

CREATE INDEX IF NOT EXISTS idx_positions_department_id ON public.positions(department_id);

DROP TRIGGER IF EXISTS trg_positions_updated_at ON public.positions;
CREATE TRIGGER trg_positions_updated_at
  BEFORE UPDATE ON public.positions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. employment_types
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employment_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_employment_types_updated_at ON public.employment_types;
CREATE TRIGGER trg_employment_types_updated_at
  BEFORE UPDATE ON public.employment_types
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. leave_types
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  default_credits NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (default_credits >= 0),
  is_paid BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_leave_types_updated_at ON public.leave_types;
CREATE TRIGGER trg_leave_types_updated_at
  BEFORE UPDATE ON public.leave_types
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. holidays (support table for working-day calculation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON public.holidays(holiday_date);

DROP TRIGGER IF EXISTS trg_holidays_updated_at ON public.holidays;
CREATE TRIGGER trg_holidays_updated_at
  BEFORE UPDATE ON public.holidays
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. id_counters (gap-safe APP/EMP/LV sequential numbering per year)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.id_counters (
  prefix TEXT NOT NULL CHECK (prefix IN ('APP', 'EMP', 'LV')),
  year INT NOT NULL CHECK (year >= 2000 AND year <= 2999),
  last_no INT NOT NULL DEFAULT 0 CHECK (last_no >= 0),
  PRIMARY KEY (prefix, year)
);

-- ----------------------------------------------------------------------------
-- 9. applicants
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.applicants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_no TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT GENERATED ALWAYS AS (TRIM(first_name || ' ' || last_name)) STORED,
  email TEXT NOT NULL,
  phone TEXT,
  position_applied_id UUID NOT NULL REFERENCES public.positions(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'New'
    CHECK (status IN ('New', 'Screening', 'Interview', 'Hired', 'Rejected', 'Converted')),
  notes TEXT,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applicants_status ON public.applicants(status);
CREATE INDEX IF NOT EXISTS idx_applicants_position ON public.applicants(position_applied_id);
CREATE INDEX IF NOT EXISTS idx_applicants_email ON public.applicants(LOWER(email));

DROP TRIGGER IF EXISTS trg_applicants_updated_at ON public.applicants;
CREATE TRIGGER trg_applicants_updated_at
  BEFORE UPDATE ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. employees
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_no TEXT NOT NULL UNIQUE,
  applicant_id UUID UNIQUE REFERENCES public.applicants(id) ON DELETE RESTRICT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT GENERATED ALWAYS AS (TRIM(first_name || ' ' || last_name)) STORED,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  position_id UUID NOT NULL REFERENCES public.positions(id) ON DELETE RESTRICT,
  employment_type_id UUID NOT NULL REFERENCES public.employment_types(id) ON DELETE RESTRICT,
  supervisor_id UUID REFERENCES public.employees(id) ON DELETE RESTRICT,
  hire_date DATE NOT NULL,
  start_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active' REFERENCES public.employment_statuses(code),
  birth_date DATE,
  address TEXT,
  civil_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_employees_not_own_supervisor CHECK (supervisor_id IS NULL OR supervisor_id <> id),
  CONSTRAINT chk_employees_start_after_hire CHECK (start_date >= hire_date)
);

CREATE INDEX IF NOT EXISTS idx_employees_department ON public.employees(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_position ON public.employees(position_id);
CREATE INDEX IF NOT EXISTS idx_employees_supervisor ON public.employees(supervisor_id);
CREATE INDEX IF NOT EXISTS idx_employees_status ON public.employees(status);

DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. users (links Supabase Auth user to role & employee record)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id SMALLINT NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  employee_id UUID UNIQUE REFERENCES public.employees(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role_id ON public.users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_employee_id ON public.users(employee_id);

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Deferred FK from applicants.created_by -> users.id
ALTER TABLE public.applicants
  DROP CONSTRAINT IF EXISTS fk_applicants_created_by;
ALTER TABLE public.applicants
  ADD CONSTRAINT fk_applicants_created_by
  FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 12. applicant_conversions (unique applicant_id blocks double conversion)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.applicant_conversions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL UNIQUE REFERENCES public.applicants(id) ON DELETE RESTRICT,
  employee_id UUID NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE RESTRICT,
  converted_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  converted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  clearance_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  remarks TEXT
);

-- ----------------------------------------------------------------------------
-- 13. employment_history (every past department, position, type, supervisor, status)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  change_type TEXT NOT NULL CHECK (
    change_type IN (
      'Hire',
      'Conversion',
      'StatusChange',
      'DepartmentTransfer',
      'PositionChange',
      'EmploymentTypeChange',
      'SupervisorChange',
      'AssignmentChange'
    )
  ),
  from_value JSONB,
  to_value JSONB NOT NULL,
  reason TEXT NOT NULL,
  effective_date DATE NOT NULL,
  changed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employment_history_employee
  ON public.employment_history(employee_id, effective_date DESC);

-- ----------------------------------------------------------------------------
-- 14. leave_balances (remaining = entitled + adjusted - used, never below 0)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  year INT NOT NULL CHECK (year >= 2000 AND year <= 2999),
  entitled NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (entitled >= 0),
  adjusted NUMERIC(6, 2) NOT NULL DEFAULT 0,
  used NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (used >= 0),
  remaining NUMERIC(6, 2) GENERATED ALWAYS AS (entitled + adjusted - used) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, leave_type_id, year),
  CONSTRAINT chk_leave_balances_remaining_non_negative CHECK (entitled + adjusted - used >= 0)
);

CREATE INDEX IF NOT EXISTS idx_leave_balances_emp_year ON public.leave_balances(employee_id, year);

DROP TRIGGER IF EXISTS trg_leave_balances_updated_at ON public.leave_balances;
CREATE TRIGGER trg_leave_balances_updated_at
  BEFORE UPDATE ON public.leave_balances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 15. leave_requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no TEXT NOT NULL UNIQUE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_half_day BOOLEAN NOT NULL DEFAULT FALSE,
  half_day_period TEXT CHECK (half_day_period IS NULL OR half_day_period IN ('AM', 'PM')),
  days NUMERIC(5, 2) NOT NULL CHECK (days > 0),
  paid_days NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (paid_days >= 0),
  unpaid_days NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (unpaid_days >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_leave_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_leave_same_year CHECK (EXTRACT(YEAR FROM start_date) = EXTRACT(YEAR FROM end_date)),
  CONSTRAINT chk_leave_half_day_single_date CHECK (NOT is_half_day OR start_date = end_date),
  CONSTRAINT chk_leave_days_split CHECK (days = paid_days + unpaid_days)
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_employee
  ON public.leave_requests(employee_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON public.leave_requests(status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON public.leave_requests(start_date, end_date);

DROP TRIGGER IF EXISTS trg_leave_requests_updated_at ON public.leave_requests;
CREATE TRIGGER trg_leave_requests_updated_at
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 16. leave_approvals (one row per decision or cancellation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.leave_requests(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('Approved', 'Rejected', 'Cancelled')),
  approver_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  remarks TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leave_approvals_request ON public.leave_approvals(request_id);

-- ----------------------------------------------------------------------------
-- 17. leave_transactions (Grant, Deduction, Adjustment, Reversal)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  year INT NOT NULL CHECK (year >= 2000 AND year <= 2999),
  txn_type TEXT NOT NULL CHECK (txn_type IN ('Grant', 'Deduction', 'Adjustment', 'Reversal')),
  amount NUMERIC(6, 2) NOT NULL,
  request_id UUID REFERENCES public.leave_requests(id) ON DELETE RESTRICT,
  remarks TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leave_transactions_emp_year
  ON public.leave_transactions(employee_id, year, created_at DESC);

-- ----------------------------------------------------------------------------
-- 18. audit_logs (immutable; filled by triggers)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_id UUID,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_at ON public.audit_logs(at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_record ON public.audit_logs(table_name, record_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id);
