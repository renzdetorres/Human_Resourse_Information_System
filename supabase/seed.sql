-- ============================================================================
-- Seed Data for Employee Core HRIS (PLAN.md Default Policy)
-- ============================================================================

-- 1. Roles
INSERT INTO public.roles (name, description) VALUES
  ('hr_admin', 'HR Administrator with full Employee Core access'),
  ('supervisor', 'Team Supervisor with read/approval access for direct reports'),
  ('employee', 'Standard Employee with self-service access')
ON CONFLICT (name) DO NOTHING;

-- 2. Employment Statuses
INSERT INTO public.employment_statuses (code, label, is_separated) VALUES
  ('Active', 'Active', FALSE),
  ('Suspended', 'Suspended', FALSE),
  ('Resigned', 'Resigned', TRUE),
  ('Terminated', 'Terminated', TRUE),
  ('Retired', 'Retired', TRUE)
ON CONFLICT (code) DO NOTHING;

-- 3. Employment Types
INSERT INTO public.employment_types (name, is_active) VALUES
  ('Regular', TRUE),
  ('Probationary', TRUE),
  ('Contractual', TRUE),
  ('Part-time', TRUE)
ON CONFLICT (name) DO NOTHING;

-- 4. Leave Types (PLAN.md defaults: VL 15, SL 15, EL 3, LWOP unpaid)
INSERT INTO public.leave_types (code, name, default_credits, is_paid, is_active) VALUES
  ('VL', 'Vacation Leave', 15.00, TRUE, TRUE),
  ('SL', 'Sick Leave', 15.00, TRUE, TRUE),
  ('EL', 'Emergency Leave', 3.00, TRUE, TRUE),
  ('LWOP', 'Leave Without Pay', 0.00, FALSE, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 5. Sample Departments
INSERT INTO public.departments (code, name, is_active) VALUES
  ('HR', 'Human Resources', TRUE),
  ('ENG', 'Engineering', TRUE),
  ('FIN', 'Finance & Accounting', TRUE),
  ('OPS', 'Operations', TRUE)
ON CONFLICT (code) DO NOTHING;

-- 6. Sample Positions
INSERT INTO public.positions (department_id, title, is_active)
SELECT d.id, p.title, TRUE
FROM (VALUES
  ('HR', 'HR Manager'),
  ('HR', 'HR Specialist'),
  ('ENG', 'Engineering Lead'),
  ('ENG', 'Software Engineer'),
  ('FIN', 'Finance Officer'),
  ('OPS', 'Operations Supervisor')
) AS p(dept_code, title)
JOIN public.departments d ON d.code = p.dept_code
ON CONFLICT (department_id, title) DO NOTHING;

-- 7. Sample 2026 Holidays (includes Dec 25 for PLAN.md working-day test case)
INSERT INTO public.holidays (holiday_date, name, is_active) VALUES
  ('2026-01-01', 'New Year''s Day', TRUE),
  ('2026-04-02', 'Maundy Thursday', TRUE),
  ('2026-04-03', 'Good Friday', TRUE),
  ('2026-04-09', 'Araw ng Kagitingan', TRUE),
  ('2026-05-01', 'Labor Day', TRUE),
  ('2026-06-12', 'Independence Day', TRUE),
  ('2026-08-31', 'National Heroes Day', TRUE),
  ('2026-11-30', 'Bonifacio Day', TRUE),
  ('2026-12-25', 'Christmas Day', TRUE),
  ('2026-12-30', 'Rizal Day', TRUE)
ON CONFLICT (holiday_date) DO NOTHING;
