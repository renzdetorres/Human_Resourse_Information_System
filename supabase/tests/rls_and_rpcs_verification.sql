-- ============================================================================
-- Verification Suite: Employee Core HRIS RPCs, Audit Triggers & RLS Policies
-- Run in Supabase SQL Editor (or psql) AFTER migrations 001-004 and seed.sql.
-- Wrapped in BEGIN ... ROLLBACK so no test rows persist after execution.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_hr_uid UUID := gen_random_uuid();
  v_sup_uid UUID := gen_random_uuid();
  v_emp_a_uid UUID := gen_random_uuid();
  v_emp_b_uid UUID := gen_random_uuid();

  v_hr_role_id SMALLINT;
  v_sup_role_id SMALLINT;
  v_emp_role_id SMALLINT;

  v_eng_dept_id UUID;
  v_hr_dept_id UUID;
  v_eng_lead_pos_id UUID;
  v_swe_pos_id UUID;
  v_hr_spec_pos_id UUID;
  v_reg_type_id UUID;
  v_vl_type_id UUID;
  v_lwop_type_id UUID;

  v_sup_emp public.employees%ROWTYPE;
  v_emp_a public.employees%ROWTYPE;
  v_emp_b public.employees%ROWTYPE;
  v_applicant_id UUID;
  v_leave_req public.leave_requests%ROWTYPE;
  v_half_req public.leave_requests%ROWTYPE;

  v_count INT;
  v_remaining NUMERIC(6, 2);
  v_reason TEXT;
  v_sup_name TEXT;
  v_can_decide BOOLEAN;
  v_blocked BOOLEAN;
BEGIN
  -- --------------------------------------------------------------------------
  -- 0. Assert all 18 tables have RLS enabled
  -- --------------------------------------------------------------------------
  SELECT COUNT(*) INTO v_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relrowsecurity = TRUE;

  IF v_count < 18 THEN
    RAISE EXCEPTION 'Expected at least 18 RLS-enabled tables in public schema, found %', v_count;
  END IF;

  -- Load seeded references
  SELECT id INTO v_hr_role_id FROM public.roles WHERE name = 'hr_admin';
  SELECT id INTO v_sup_role_id FROM public.roles WHERE name = 'supervisor';
  SELECT id INTO v_emp_role_id FROM public.roles WHERE name = 'employee';

  SELECT id INTO v_eng_dept_id FROM public.departments WHERE code = 'ENG';
  SELECT id INTO v_hr_dept_id FROM public.departments WHERE code = 'HR';
  SELECT id INTO v_eng_lead_pos_id FROM public.positions WHERE department_id = v_eng_dept_id AND title = 'Engineering Lead';
  SELECT id INTO v_swe_pos_id FROM public.positions WHERE department_id = v_eng_dept_id AND title = 'Software Engineer';
  SELECT id INTO v_hr_spec_pos_id FROM public.positions WHERE department_id = v_hr_dept_id AND title = 'HR Specialist';
  SELECT id INTO v_reg_type_id FROM public.employment_types WHERE name = 'Regular';
  SELECT id INTO v_vl_type_id FROM public.leave_types WHERE code = 'VL';
  SELECT id INTO v_lwop_type_id FROM public.leave_types WHERE code = 'LWOP';

  -- Create temporary auth.users + public.users for the 3 roles
  INSERT INTO auth.users (id, email, aud, role, created_at, updated_at) VALUES
    (v_hr_uid, 'test.hr@example.local', 'authenticated', 'authenticated', NOW(), NOW()),
    (v_sup_uid, 'test.sup@example.local', 'authenticated', 'authenticated', NOW(), NOW()),
    (v_emp_a_uid, 'test.empa@example.local', 'authenticated', 'authenticated', NOW(), NOW()),
    (v_emp_b_uid, 'test.empb@example.local', 'authenticated', 'authenticated', NOW(), NOW());

  INSERT INTO public.users (id, role_id, display_name, email, is_active) VALUES
    (v_hr_uid, v_hr_role_id, 'Test HR Admin', 'test.hr@example.local', TRUE),
    (v_sup_uid, v_sup_role_id, 'Test Supervisor', 'test.sup@example.local', TRUE),
    (v_emp_a_uid, v_emp_role_id, 'Test Employee A', 'test.empa@example.local', TRUE),
    (v_emp_b_uid, v_emp_role_id, 'Test Employee B', 'test.empb@example.local', TRUE);

  -- --------------------------------------------------------------------------
  -- 1. Impersonate HR Admin (with RLS active as `authenticated` role)
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_hr_uid::TEXT, TRUE);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', TRUE);
  SET LOCAL ROLE authenticated;

  -- Direct hire Supervisor & Employee B
  v_sup_emp := public.create_direct_hire(
    'Carlos', 'Mendoza', 'test.sup@example.local',
    v_eng_dept_id, v_eng_lead_pos_id, v_reg_type_id,
    DATE '2026-01-10', DATE '2026-01-15',
    NULL, NULL, NULL, NULL, NULL, 'Seed test supervisor'
  );

  v_emp_b := public.create_direct_hire(
    'Liza', 'Ramos', 'test.empb@example.local',
    v_hr_dept_id, v_hr_spec_pos_id, v_reg_type_id,
    DATE '2026-02-01', DATE '2026-02-05',
    NULL, NULL, NULL, NULL, NULL, 'Seed test employee B'
  );

  -- Department-position mismatch must fail
  v_blocked := FALSE;
  BEGIN
    PERFORM public.create_direct_hire(
      'Bad', 'Combo', 'bad.combo@example.local',
      v_eng_dept_id, v_hr_spec_pos_id, v_reg_type_id,
      DATE '2026-02-01', DATE '2026-02-05'
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Department-position mismatch was not blocked';
  END IF;

  -- Create Applicant -> Hired -> Convert to Employee A (reports to Supervisor)
  INSERT INTO public.applicants (first_name, last_name, email, position_applied_id, status, created_by)
  VALUES ('Maria', 'Santos', 'test.empa@example.local', v_swe_pos_id, 'Hired', v_hr_uid)
  RETURNING id INTO v_applicant_id;

  v_emp_a := public.convert_applicant(
    v_applicant_id, v_eng_dept_id, v_swe_pos_id, v_reg_type_id,
    DATE '2026-03-01', DATE '2026-03-05', v_sup_emp.id, TRUE, 'Passed onboarding clearance'
  );

  IF v_emp_a.applicant_id IS DISTINCT FROM v_applicant_id THEN
    RAISE EXCEPTION 'FAIL: Converted employee did not preserve applicant_id';
  END IF;

  -- Second conversion must be blocked
  v_blocked := FALSE;
  BEGIN
    PERFORM public.convert_applicant(
      v_applicant_id, v_eng_dept_id, v_swe_pos_id, v_reg_type_id,
      DATE '2026-03-01', DATE '2026-03-05', v_sup_emp.id, TRUE
    );
  EXCEPTION WHEN SQLSTATE '23505' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Double conversion was not blocked';
  END IF;

  -- Link users to employees (as HR Admin)
  UPDATE public.users SET employee_id = v_sup_emp.id WHERE id = v_sup_uid;
  UPDATE public.users SET employee_id = v_emp_a.id WHERE id = v_emp_a_uid;
  UPDATE public.users SET employee_id = v_emp_b.id WHERE id = v_emp_b_uid;

  -- Applicant history RPC returns records for HR Admin
  SELECT COUNT(*) INTO v_count FROM public.get_applicant_history(v_applicant_id);
  IF v_count < 2 THEN
    RAISE EXCEPTION 'FAIL: Expected >= 2 audit history rows for applicant, got %', v_count;
  END IF;

  -- Direct modification of Converted applicant must be blocked
  v_blocked := FALSE;
  BEGIN
    UPDATE public.applicants SET notes = 'Tamper after conversion' WHERE id = v_applicant_id;
  EXCEPTION WHEN SQLSTATE '23505' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Modifying a Converted applicant was not blocked';
  END IF;

  -- Direct UPDATE of employee_no or status bypassing RPC must be blocked
  v_blocked := FALSE;
  BEGIN
    UPDATE public.employees SET status = 'Resigned' WHERE id = v_emp_a.id;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Direct employee status UPDATE bypassing RPC was not blocked';
  END IF;

  -- Granting credits to unpaid LWOP must be blocked
  v_blocked := FALSE;
  BEGIN
    PERFORM public.adjust_leave_balance(v_emp_a.id, v_lwop_type_id, 2026, 5, 'Invalid LWOP grant', 'Grant');
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Granting credits to unpaid LWOP was not blocked';
  END IF;

  -- --------------------------------------------------------------------------
  -- 2. Impersonate Employee A: test RLS, working days, filing & blocks
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_emp_a_uid::TEXT, TRUE);

  -- Employee sees only self in employees (1 row), 0 applicants, 0 audit_logs
  SELECT COUNT(*) INTO v_count FROM public.employees;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: Employee A expected 1 visible employee row, saw %', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.applicants;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Employee A should see 0 applicants, saw %', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.audit_logs;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Employee A should see 0 audit_logs, saw %', v_count;
  END IF;

  -- Safe supervisor lookup works for Employee A
  SELECT full_name INTO v_sup_name FROM public.get_my_supervisor();
  IF v_sup_name IS DISTINCT FROM 'Carlos Mendoza' THEN
    RAISE EXCEPTION 'FAIL: get_my_supervisor() expected Carlos Mendoza, got %', v_sup_name;
  END IF;

  -- File leave Dec 21-25, 2026 (Dec 25 is Christmas holiday -> 4.00 days)
  v_leave_req := public.file_leave(
    v_emp_a.id, v_vl_type_id, DATE '2026-12-21', DATE '2026-12-25',
    'Family holiday vacation', FALSE, NULL, FALSE
  );

  IF v_leave_req.days <> 4.00 OR v_leave_req.status <> 'Pending' THEN
    RAISE EXCEPTION 'FAIL: Expected 4.00 Pending days, got % (%)', v_leave_req.days, v_leave_req.status;
  END IF;

  -- Credits must remain 15.00 until approval
  SELECT remaining INTO v_remaining
  FROM public.leave_balances
  WHERE employee_id = v_emp_a.id AND leave_type_id = v_vl_type_id AND year = 2026;
  IF v_remaining <> 15.00 THEN
    RAISE EXCEPTION 'FAIL: Expected 15.00 remaining before approval, got %', v_remaining;
  END IF;

  -- Filing for another employee must be blocked
  v_blocked := FALSE;
  BEGIN
    PERFORM public.file_leave(
      v_emp_b.id, v_vl_type_id, DATE '2026-12-14', DATE '2026-12-15', 'Not mine'
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Filing leave for another employee was not blocked';
  END IF;

  -- Cross-year leave must be blocked
  v_blocked := FALSE;
  BEGIN
    PERFORM public.file_leave(
      v_emp_a.id, v_vl_type_id, DATE '2026-12-29', DATE '2027-01-04', 'Cross year'
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Cross-year leave request was not blocked';
  END IF;

  -- Self-approval must be blocked
  v_blocked := FALSE;
  BEGIN
    PERFORM public.decide_leave(v_leave_req.id, 'Approved', 'Self approving');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Self-approval was not blocked';
  END IF;

  -- Half-day AM + PM pairing on same day is allowed; AM + AM is blocked
  v_half_req := public.file_leave(
    v_emp_a.id, v_vl_type_id, DATE '2026-12-16', DATE '2026-12-16',
    'Morning appointment', TRUE, 'AM', FALSE
  );
  IF v_half_req.days <> 0.50 THEN
    RAISE EXCEPTION 'FAIL: Expected 0.50 half-day leave, got %', v_half_req.days;
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM public.file_leave(
      v_emp_a.id, v_vl_type_id, DATE '2026-12-16', DATE '2026-12-16',
      'Duplicate AM', TRUE, 'AM', FALSE
    );
  EXCEPTION WHEN SQLSTATE '23505' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Duplicate AM half-day overlap was not blocked';
  END IF;

  v_half_req := public.file_leave(
    v_emp_a.id, v_vl_type_id, DATE '2026-12-16', DATE '2026-12-16',
    'Afternoon errand', TRUE, 'PM', FALSE
  );
  IF v_half_req.days <> 0.50 THEN
    RAISE EXCEPTION 'FAIL: Expected 0.50 PM half-day leave, got %', v_half_req.days;
  END IF;

  -- --------------------------------------------------------------------------
  -- 3. Impersonate Supervisor: team RLS + approve leave (15 -> 11 credits)
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_sup_uid::TEXT, TRUE);

  -- Supervisor sees self + Employee A (2 rows), NOT Employee B
  SELECT COUNT(*) INTO v_count FROM public.employees;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL: Supervisor expected 2 visible employees (self + team), saw %', v_count;
  END IF;

  -- Supervisor sees Employee A's leave reason and can_decide = TRUE on calendar
  SELECT reason, can_decide INTO v_reason, v_can_decide
  FROM public.get_leave_calendar(DATE '2026-12-01', DATE '2026-12-31')
  WHERE request_id = v_leave_req.id;
  IF v_reason IS NULL OR NOT COALESCE(v_can_decide, FALSE) THEN
    RAISE EXCEPTION 'FAIL: Direct supervisor should see team member leave reason and can_decide=TRUE';
  END IF;

  -- Supervisor approves leave
  v_leave_req := public.decide_leave(v_leave_req.id, 'Approved', 'Approved by team lead');
  IF v_leave_req.status <> 'Approved' THEN
    RAISE EXCEPTION 'FAIL: Expected Approved status, got %', v_leave_req.status;
  END IF;

  -- Credits drop from 15.00 to 11.00
  SELECT remaining INTO v_remaining
  FROM public.leave_balances
  WHERE employee_id = v_emp_a.id AND leave_type_id = v_vl_type_id AND year = 2026;
  IF v_remaining <> 11.00 THEN
    RAISE EXCEPTION 'FAIL: Expected 11.00 remaining after approval, got %', v_remaining;
  END IF;

  -- Supervisor cannot change employment status
  v_blocked := FALSE;
  BEGIN
    PERFORM public.change_employment_status(v_emp_a.id, 'Suspended', 'Unauthorized', DATE '2026-12-18');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Supervisor employment status change was not blocked';
  END IF;

  -- --------------------------------------------------------------------------
  -- 4. Impersonate Employee B: Calendar privacy check (reason must be NULL)
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_emp_b_uid::TEXT, TRUE);

  SELECT reason INTO v_reason
  FROM public.get_leave_calendar(DATE '2026-12-01', DATE '2026-12-31')
  WHERE request_id = v_leave_req.id;
  IF v_reason IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Unrelated employee must NOT see leave reason on calendar';
  END IF;

  -- --------------------------------------------------------------------------
  -- 5. Impersonate HR Admin: Audit immutability & Employment status change
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_hr_uid::TEXT, TRUE);

  v_emp_a := public.change_employment_status(
    v_emp_a.id, 'Suspended', 'Policy review', DATE '2026-12-20'
  );
  IF v_emp_a.status <> 'Suspended' THEN
    RAISE EXCEPTION 'FAIL: Expected Suspended status';
  END IF;

  v_blocked := FALSE;
  BEGIN
    DELETE FROM public.audit_logs;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: Deleting audit_logs was not blocked';
  END IF;

  RAISE NOTICE 'ALL HRIS DATABASE, RPC, AUDIT & RLS CHECKS PASSED SUCCESSFULLY!';
END;
$$;

ROLLBACK;
