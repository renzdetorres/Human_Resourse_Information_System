-- ============================================================================
-- Migration 002: Database Helper Functions & Hardened Transactional RPCs
-- Security: Every SECURITY DEFINER RPC strictly resolves actor from auth.uid()
-- (no spoofable actor parameter). Includes all 5 core PLAN.md RPCs plus atomic
-- direct hire, assignment change, leave balance adjustment, leave calendar
-- (with reason privacy masking), supervisor summary, and applicant history.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Internal Helper: Gap-safe sequential ID generator (APP/EMP/LV-YYYY-NNNNN)
-- Restricted: NOT directly executable by authenticated/anon clients.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.next_sequence_id(p_prefix TEXT, p_year INT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_no INT;
BEGIN
  INSERT INTO public.id_counters (prefix, year, last_no)
  VALUES (p_prefix, p_year, 1)
  ON CONFLICT (prefix, year)
  DO UPDATE SET last_no = public.id_counters.last_no + 1
  RETURNING last_no INTO v_next_no;

  RETURN p_prefix || '-' || p_year::TEXT || '-' || LPAD(v_next_no::TEXT, 5, '0');
END;
$$;

-- ----------------------------------------------------------------------------
-- Internal Helper: Resolve actor's role name
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_user_role_name(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.name
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = p_user_id AND u.is_active = TRUE;
$$;

-- ----------------------------------------------------------------------------
-- Internal Helper: Verify position belongs to department and both are active
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_position_in_department(
  p_department_id UUID,
  p_position_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.departments d
    WHERE d.id = p_department_id AND d.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Department not found or inactive'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.positions p
    WHERE p.id = p_position_id
      AND p.department_id = p_department_id
      AND p.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Position is inactive or does not belong to the selected department'
      USING ERRCODE = '22023';
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- Public Helper: Working-day calculation (excludes Sat, Sun, active holidays)
-- Supports half-day requests (0.5 day on a valid working day)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.count_working_days(
  p_start_date DATE,
  p_end_date DATE,
  p_is_half_day BOOLEAN DEFAULT FALSE
)
RETURNS NUMERIC(5, 2)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_working_days INT;
BEGIN
  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'End date cannot be earlier than start date'
      USING ERRCODE = '22023';
  END IF;

  IF p_is_half_day AND p_start_date <> p_end_date THEN
    RAISE EXCEPTION 'Half-day leave must start and end on the same date'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::INT
  INTO v_working_days
  FROM generate_series(p_start_date, p_end_date, INTERVAL '1 day') AS d(day_date)
  WHERE EXTRACT(ISODOW FROM d.day_date) NOT IN (6, 7)
    AND NOT EXISTS (
      SELECT 1
      FROM public.holidays h
      WHERE h.holiday_date = d.day_date::DATE
        AND h.is_active = TRUE
    );

  IF p_is_half_day THEN
    IF v_working_days = 0 THEN
      RETURN 0;
    END IF;
    RETURN 0.50;
  END IF;

  RETURN v_working_days::NUMERIC(5, 2);
END;
$$;

-- ----------------------------------------------------------------------------
-- Trigger Helper: Auto-assign applicant_no on INSERT if omitted
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_applicant_no()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.applicant_no IS NULL OR BTRIM(NEW.applicant_no) = '' THEN
    NEW.applicant_no := public.next_sequence_id(
      'APP',
      EXTRACT(YEAR FROM COALESCE(NEW.applied_at, NOW()))::INT
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_applicants_assign_no ON public.applicants;
CREATE TRIGGER trg_applicants_assign_no
  BEFORE INSERT ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.assign_applicant_no();

-- ----------------------------------------------------------------------------
-- Guard Trigger: Protect immutable fields & enforce RPCs on applicants
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_applicant_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.applicant_no IS DISTINCT FROM OLD.applicant_no THEN
    RAISE EXCEPTION 'applicant_no is permanent and cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status = 'Converted' THEN
    RAISE EXCEPTION 'Converted applicants cannot be modified'
      USING ERRCODE = '23505';
  END IF;

  IF NEW.status = 'Converted'
     AND current_setting('app.in_convert_applicant', TRUE) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Use convert_applicant() RPC to convert an applicant to an employee'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_applicants_guard_mutations ON public.applicants;
CREATE TRIGGER trg_applicants_guard_mutations
  BEFORE UPDATE ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.guard_applicant_mutations();

-- ----------------------------------------------------------------------------
-- Guard Trigger: Protect immutable fields & enforce RPCs on employees
-- Personal/contact fields can be edited by HR Admin directly; status and
-- assignment changes MUST go through atomic RPCs so history is never skipped.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_employee_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.employee_no IS DISTINCT FROM OLD.employee_no THEN
    RAISE EXCEPTION 'employee_no is permanent and cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.applicant_id IS DISTINCT FROM OLD.applicant_id THEN
    RAISE EXCEPTION 'applicant_id link is permanent and cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND current_setting('app.in_change_status', TRUE) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Use change_employment_status() RPC to change employment status'
      USING ERRCODE = '42501';
  END IF;

  IF (
       NEW.department_id IS DISTINCT FROM OLD.department_id
       OR NEW.position_id IS DISTINCT FROM OLD.position_id
       OR NEW.employment_type_id IS DISTINCT FROM OLD.employment_type_id
       OR NEW.supervisor_id IS DISTINCT FROM OLD.supervisor_id
     )
     AND current_setting('app.in_change_assignment', TRUE) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Use change_employee_assignment() RPC to change employee assignment'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_guard_mutations ON public.employees;
CREATE TRIGGER trg_employees_guard_mutations
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.guard_employee_mutations();

-- ----------------------------------------------------------------------------
-- RPC 1: convert_applicant (PLAN.md Core)
-- Atomic: HR Admin only -> verify Hired & not yet converted & clearance ->
-- validate department-position -> create employee (EMP-YYYY-NNNNN) ->
-- record applicant_conversions -> set applicant Converted ->
-- write employment_history -> grant default yearly leave credits
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.convert_applicant(
  p_applicant_id UUID,
  p_department_id UUID,
  p_position_id UUID,
  p_employment_type_id UUID,
  p_hire_date DATE,
  p_start_date DATE,
  p_supervisor_id UUID DEFAULT NULL,
  p_clearance_confirmed BOOLEAN DEFAULT TRUE,
  p_remarks TEXT DEFAULT NULL
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_applicant public.applicants%ROWTYPE;
  v_employee public.employees%ROWTYPE;
  v_employee_no TEXT;
  v_hire_year INT;
  v_leave_type RECORD;
BEGIN
  v_actor_role := public.get_user_role_name(v_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can convert an applicant to an employee'
      USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(p_clearance_confirmed, FALSE) THEN
    RAISE EXCEPTION 'Clearance confirmation is required before converting an applicant'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date < p_hire_date THEN
    RAISE EXCEPTION 'Start date cannot be earlier than hire date'
      USING ERRCODE = '22023';
  END IF;

  PERFORM public.assert_position_in_department(p_department_id, p_position_id);

  IF NOT EXISTS (
    SELECT 1 FROM public.employment_types WHERE id = p_employment_type_id AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Employment type not found or inactive'
      USING ERRCODE = '22023';
  END IF;

  IF p_supervisor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.employees WHERE id = p_supervisor_id AND status = 'Active'
  ) THEN
    RAISE EXCEPTION 'Selected supervisor not found or not Active'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_applicant
  FROM public.applicants
  WHERE id = p_applicant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Applicant not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_applicant.status = 'Converted' OR EXISTS (
    SELECT 1 FROM public.applicant_conversions WHERE applicant_id = p_applicant_id
  ) THEN
    RAISE EXCEPTION 'Applicant has already been converted to an employee'
      USING ERRCODE = '23505';
  END IF;

  IF v_applicant.status <> 'Hired' THEN
    RAISE EXCEPTION 'Only applicants with status Hired can be converted (current status: %)', v_applicant.status
      USING ERRCODE = '22023';
  END IF;

  v_hire_year := EXTRACT(YEAR FROM p_hire_date)::INT;
  v_employee_no := public.next_sequence_id('EMP', v_hire_year);

  INSERT INTO public.employees (
    employee_no,
    applicant_id,
    first_name,
    last_name,
    email,
    phone,
    department_id,
    position_id,
    employment_type_id,
    supervisor_id,
    hire_date,
    start_date,
    status
  )
  VALUES (
    v_employee_no,
    v_applicant.id,
    v_applicant.first_name,
    v_applicant.last_name,
    v_applicant.email,
    v_applicant.phone,
    p_department_id,
    p_position_id,
    p_employment_type_id,
    p_supervisor_id,
    p_hire_date,
    p_start_date,
    'Active'
  )
  RETURNING * INTO v_employee;

  INSERT INTO public.applicant_conversions (
    applicant_id,
    employee_id,
    converted_by,
    clearance_confirmed,
    remarks
  )
  VALUES (
    v_applicant.id,
    v_employee.id,
    v_actor_id,
    p_clearance_confirmed,
    p_remarks
  );

  PERFORM set_config('app.in_convert_applicant', 'true', TRUE);

  UPDATE public.applicants
  SET status = 'Converted'
  WHERE id = v_applicant.id;

  INSERT INTO public.employment_history (
    employee_id,
    change_type,
    from_value,
    to_value,
    reason,
    effective_date,
    changed_by
  )
  VALUES (
    v_employee.id,
    'Conversion',
    jsonb_build_object(
      'applicant_id', v_applicant.id,
      'applicant_no', v_applicant.applicant_no,
      'status', 'Hired'
    ),
    jsonb_build_object(
      'employee_no', v_employee.employee_no,
      'department_id', p_department_id,
      'position_id', p_position_id,
      'employment_type_id', p_employment_type_id,
      'supervisor_id', p_supervisor_id,
      'status', 'Active'
    ),
    COALESCE(NULLIF(BTRIM(p_remarks), ''), 'Converted from applicant ' || v_applicant.applicant_no),
    p_start_date,
    v_actor_id
  );

  FOR v_leave_type IN
    SELECT id, code, default_credits
    FROM public.leave_types
    WHERE is_active = TRUE AND default_credits > 0
  LOOP
    INSERT INTO public.leave_balances (employee_id, leave_type_id, year, entitled, adjusted, used)
    VALUES (v_employee.id, v_leave_type.id, v_hire_year, v_leave_type.default_credits, 0, 0)
    ON CONFLICT (employee_id, leave_type_id, year) DO NOTHING;

    INSERT INTO public.leave_transactions (
      employee_id,
      leave_type_id,
      year,
      txn_type,
      amount,
      remarks,
      created_by
    )
    VALUES (
      v_employee.id,
      v_leave_type.id,
      v_hire_year,
      'Grant',
      v_leave_type.default_credits,
      'Initial yearly leave grant on conversion (' || v_leave_type.code || ')',
      v_actor_id
    );
  END LOOP;

  RETURN v_employee;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: create_direct_hire
-- Atomic direct hire: HR Admin only -> validate department-position ->
-- generate EMP-YYYY-NNNNN -> insert employee -> write Hire history ->
-- grant default yearly leave credits + transactions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_direct_hire(
  p_first_name TEXT,
  p_last_name TEXT,
  p_email TEXT,
  p_department_id UUID,
  p_position_id UUID,
  p_employment_type_id UUID,
  p_hire_date DATE,
  p_start_date DATE,
  p_phone TEXT DEFAULT NULL,
  p_supervisor_id UUID DEFAULT NULL,
  p_birth_date DATE DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_civil_status TEXT DEFAULT NULL,
  p_remarks TEXT DEFAULT NULL
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_employee public.employees%ROWTYPE;
  v_employee_no TEXT;
  v_hire_year INT;
  v_leave_type RECORD;
BEGIN
  v_actor_role := public.get_user_role_name(v_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can create a direct hire employee'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date < p_hire_date THEN
    RAISE EXCEPTION 'Start date cannot be earlier than hire date'
      USING ERRCODE = '22023';
  END IF;

  PERFORM public.assert_position_in_department(p_department_id, p_position_id);

  IF NOT EXISTS (
    SELECT 1 FROM public.employment_types WHERE id = p_employment_type_id AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Employment type not found or inactive'
      USING ERRCODE = '22023';
  END IF;

  IF p_supervisor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.employees WHERE id = p_supervisor_id AND status = 'Active'
  ) THEN
    RAISE EXCEPTION 'Selected supervisor not found or not Active'
      USING ERRCODE = '22023';
  END IF;

  v_hire_year := EXTRACT(YEAR FROM p_hire_date)::INT;
  v_employee_no := public.next_sequence_id('EMP', v_hire_year);

  INSERT INTO public.employees (
    employee_no,
    first_name,
    last_name,
    email,
    phone,
    department_id,
    position_id,
    employment_type_id,
    supervisor_id,
    hire_date,
    start_date,
    status,
    birth_date,
    address,
    civil_status
  )
  VALUES (
    v_employee_no,
    BTRIM(p_first_name),
    BTRIM(p_last_name),
    BTRIM(p_email),
    p_phone,
    p_department_id,
    p_position_id,
    p_employment_type_id,
    p_supervisor_id,
    p_hire_date,
    p_start_date,
    'Active',
    p_birth_date,
    p_address,
    p_civil_status
  )
  RETURNING * INTO v_employee;

  INSERT INTO public.employment_history (
    employee_id,
    change_type,
    from_value,
    to_value,
    reason,
    effective_date,
    changed_by
  )
  VALUES (
    v_employee.id,
    'Hire',
    NULL,
    jsonb_build_object(
      'employee_no', v_employee.employee_no,
      'department_id', p_department_id,
      'position_id', p_position_id,
      'employment_type_id', p_employment_type_id,
      'supervisor_id', p_supervisor_id,
      'status', 'Active'
    ),
    COALESCE(NULLIF(BTRIM(p_remarks), ''), 'Direct hire'),
    p_start_date,
    v_actor_id
  );

  FOR v_leave_type IN
    SELECT id, code, default_credits
    FROM public.leave_types
    WHERE is_active = TRUE AND default_credits > 0
  LOOP
    INSERT INTO public.leave_balances (employee_id, leave_type_id, year, entitled, adjusted, used)
    VALUES (v_employee.id, v_leave_type.id, v_hire_year, v_leave_type.default_credits, 0, 0)
    ON CONFLICT (employee_id, leave_type_id, year) DO NOTHING;

    INSERT INTO public.leave_transactions (
      employee_id,
      leave_type_id,
      year,
      txn_type,
      amount,
      remarks,
      created_by
    )
    VALUES (
      v_employee.id,
      v_leave_type.id,
      v_hire_year,
      'Grant',
      v_leave_type.default_credits,
      'Initial yearly leave grant on direct hire (' || v_leave_type.code || ')',
      v_actor_id
    );
  END LOOP;

  RETURN v_employee;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: change_employee_assignment
-- Atomic assignment change (department, position, employment_type, supervisor)
-- with department-position validation & employment_history log
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.change_employee_assignment(
  p_employee_id UUID,
  p_reason TEXT,
  p_effective_date DATE,
  p_department_id UUID DEFAULT NULL,
  p_position_id UUID DEFAULT NULL,
  p_employment_type_id UUID DEFAULT NULL,
  p_supervisor_id UUID DEFAULT NULL,
  p_clear_supervisor BOOLEAN DEFAULT FALSE
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_current public.employees%ROWTYPE;
  v_updated public.employees%ROWTYPE;
  v_new_dept UUID;
  v_new_pos UUID;
  v_new_type UUID;
  v_new_sup UUID;
  v_from JSONB := '{}'::JSONB;
  v_to JSONB := '{}'::JSONB;
  v_changes TEXT[] := ARRAY[]::TEXT[];
  v_change_type TEXT;
BEGIN
  v_actor_role := public.get_user_role_name(v_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can change employee assignments'
      USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Reason is required for assignment change'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_current
  FROM public.employees
  WHERE id = p_employee_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_new_dept := COALESCE(p_department_id, v_current.department_id);
  v_new_pos := COALESCE(p_position_id, v_current.position_id);
  v_new_type := COALESCE(p_employment_type_id, v_current.employment_type_id);
  v_new_sup := CASE
    WHEN p_clear_supervisor THEN NULL
    WHEN p_supervisor_id IS NOT NULL THEN p_supervisor_id
    ELSE v_current.supervisor_id
  END;

  IF v_new_sup = p_employee_id THEN
    RAISE EXCEPTION 'An employee cannot be their own supervisor'
      USING ERRCODE = '22023';
  END IF;

  IF v_new_dept IS DISTINCT FROM v_current.department_id
     OR v_new_pos IS DISTINCT FROM v_current.position_id THEN
    PERFORM public.assert_position_in_department(v_new_dept, v_new_pos);
  END IF;

  IF v_new_dept IS DISTINCT FROM v_current.department_id THEN
    v_from := v_from || jsonb_build_object('department_id', v_current.department_id);
    v_to := v_to || jsonb_build_object('department_id', v_new_dept);
    v_changes := array_append(v_changes, 'DepartmentTransfer');
  END IF;

  IF v_new_pos IS DISTINCT FROM v_current.position_id THEN
    v_from := v_from || jsonb_build_object('position_id', v_current.position_id);
    v_to := v_to || jsonb_build_object('position_id', v_new_pos);
    v_changes := array_append(v_changes, 'PositionChange');
  END IF;

  IF v_new_type IS DISTINCT FROM v_current.employment_type_id THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.employment_types WHERE id = v_new_type AND is_active = TRUE
    ) THEN
      RAISE EXCEPTION 'Employment type not found or inactive'
        USING ERRCODE = '22023';
    END IF;
    v_from := v_from || jsonb_build_object('employment_type_id', v_current.employment_type_id);
    v_to := v_to || jsonb_build_object('employment_type_id', v_new_type);
    v_changes := array_append(v_changes, 'EmploymentTypeChange');
  END IF;

  IF v_new_sup IS DISTINCT FROM v_current.supervisor_id THEN
    IF v_new_sup IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.employees WHERE id = v_new_sup AND status = 'Active'
    ) THEN
      RAISE EXCEPTION 'Selected supervisor not found or not Active'
        USING ERRCODE = '22023';
    END IF;
    v_from := v_from || jsonb_build_object('supervisor_id', v_current.supervisor_id);
    v_to := v_to || jsonb_build_object('supervisor_id', v_new_sup);
    v_changes := array_append(v_changes, 'SupervisorChange');
  END IF;

  IF array_length(v_changes, 1) IS NULL THEN
    RAISE EXCEPTION 'No assignment changes detected'
      USING ERRCODE = '22023';
  END IF;

  v_change_type := CASE
    WHEN array_length(v_changes, 1) = 1 THEN v_changes[1]
    ELSE 'AssignmentChange'
  END;

  PERFORM set_config('app.in_change_assignment', 'true', TRUE);

  UPDATE public.employees
  SET
    department_id = v_new_dept,
    position_id = v_new_pos,
    employment_type_id = v_new_type,
    supervisor_id = v_new_sup
  WHERE id = p_employee_id
  RETURNING * INTO v_updated;

  INSERT INTO public.employment_history (
    employee_id,
    change_type,
    from_value,
    to_value,
    reason,
    effective_date,
    changed_by
  )
  VALUES (
    p_employee_id,
    v_change_type,
    v_from,
    v_to,
    p_reason,
    p_effective_date,
    v_actor_id
  );

  RETURN v_updated;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 4: change_employment_status (PLAN.md Core)
-- Atomic: HR Admin only; requires reason & effective_date; preserves old status
-- in employment_history.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.change_employment_status(
  p_employee_id UUID,
  p_new_status TEXT,
  p_reason TEXT,
  p_effective_date DATE
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_employee public.employees%ROWTYPE;
  v_old_status TEXT;
BEGIN
  v_actor_role := public.get_user_role_name(v_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can change employment status'
      USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Reason is required for employment status change'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.employment_statuses WHERE code = p_new_status) THEN
    RAISE EXCEPTION 'Invalid employment status: %', p_new_status
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_employee
  FROM public.employees
  WHERE id = p_employee_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_old_status := v_employee.status;
  IF v_old_status = p_new_status THEN
    RAISE EXCEPTION 'Employee already has status %', p_new_status
      USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.in_change_status', 'true', TRUE);

  UPDATE public.employees
  SET status = p_new_status
  WHERE id = p_employee_id
  RETURNING * INTO v_employee;

  INSERT INTO public.employment_history (
    employee_id,
    change_type,
    from_value,
    to_value,
    reason,
    effective_date,
    changed_by
  )
  VALUES (
    p_employee_id,
    'StatusChange',
    jsonb_build_object('status', v_old_status),
    jsonb_build_object('status', p_new_status),
    p_reason,
    p_effective_date,
    v_actor_id
  );

  RETURN v_employee;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 5: file_leave (PLAN.md Core)
-- Atomic: verify permissions, reject cross-year span, count working days,
-- check date overlap & credits, save as Pending (credits NOT deducted yet).
-- When credits are short and p_allow_unpaid = TRUE, excess is recorded as
-- unpaid_days and requires HR Admin approval in decide_leave.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.file_leave(
  p_employee_id UUID,
  p_leave_type_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_reason TEXT,
  p_is_half_day BOOLEAN DEFAULT FALSE,
  p_half_day_period TEXT DEFAULT NULL,
  p_allow_unpaid BOOLEAN DEFAULT FALSE
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_actor_employee_id UUID;
  v_employee public.employees%ROWTYPE;
  v_leave_type public.leave_types%ROWTYPE;
  v_days NUMERIC(5, 2);
  v_paid_days NUMERIC(5, 2);
  v_unpaid_days NUMERIC(5, 2);
  v_remaining NUMERIC(6, 2) := 0;
  v_year INT;
  v_request_no TEXT;
  v_effective_half_period TEXT;
  v_request public.leave_requests%ROWTYPE;
BEGIN
  SELECT r.name, u.employee_id
  INTO v_actor_role, v_actor_employee_id
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = v_actor_id AND u.is_active = TRUE;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized actor'
      USING ERRCODE = '42501';
  END IF;

  -- Only HR Admin can file on behalf of another employee
  IF v_actor_role <> 'hr_admin' AND v_actor_employee_id IS DISTINCT FROM p_employee_id THEN
    RAISE EXCEPTION 'You cannot file a leave request for another employee'
      USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Reason is required when filing leave'
      USING ERRCODE = '22023';
  END IF;

  IF EXTRACT(YEAR FROM p_start_date) <> EXTRACT(YEAR FROM p_end_date) THEN
    RAISE EXCEPTION 'Leave requests cannot span across two calendar years; please file separate requests per year'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_employee
  FROM public.employees
  WHERE id = p_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_employee.status <> 'Active' THEN
    RAISE EXCEPTION 'Only Active employees can file leave (current status: %)', v_employee.status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_leave_type
  FROM public.leave_types
  WHERE id = p_leave_type_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave type not found or inactive'
      USING ERRCODE = 'P0002';
  END IF;

  v_days := public.count_working_days(p_start_date, p_end_date, COALESCE(p_is_half_day, FALSE));
  IF v_days <= 0 THEN
    RAISE EXCEPTION 'Selected date range contains 0 working days (weekends/holidays only)'
      USING ERRCODE = '22023';
  END IF;

  v_effective_half_period := CASE
    WHEN COALESCE(p_is_half_day, FALSE) THEN COALESCE(p_half_day_period, 'AM')
    ELSE NULL
  END;

  IF v_effective_half_period IS NOT NULL AND v_effective_half_period NOT IN ('AM', 'PM') THEN
    RAISE EXCEPTION 'Half-day period must be AM or PM'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.leave_requests lr
    WHERE lr.employee_id = p_employee_id
      AND lr.status IN ('Pending', 'Approved')
      AND lr.start_date <= p_end_date
      AND lr.end_date >= p_start_date
      AND NOT (
        COALESCE(p_is_half_day, FALSE)
        AND lr.is_half_day
        AND lr.start_date = p_start_date
        AND lr.half_day_period IS DISTINCT FROM v_effective_half_period
      )
  ) THEN
    RAISE EXCEPTION 'Overlapping leave request already exists for the selected dates'
      USING ERRCODE = '23505';
  END IF;

  v_year := EXTRACT(YEAR FROM p_start_date)::INT;

  IF NOT v_leave_type.is_paid THEN
    v_paid_days := 0;
    v_unpaid_days := v_days;
  ELSE
    SELECT COALESCE(lb.remaining, 0)
    INTO v_remaining
    FROM public.leave_balances lb
    WHERE lb.employee_id = p_employee_id
      AND lb.leave_type_id = p_leave_type_id
      AND lb.year = v_year;

    v_remaining := COALESCE(v_remaining, 0);

    IF v_remaining >= v_days THEN
      v_paid_days := v_days;
      v_unpaid_days := 0;
    ELSIF COALESCE(p_allow_unpaid, FALSE) THEN
      -- Excess days recorded as unpaid; requires HR Admin approval in decide_leave
      v_paid_days := v_remaining;
      v_unpaid_days := v_days - v_remaining;
    ELSE
      RAISE EXCEPTION 'Insufficient leave credits: requested % day(s), remaining % day(s)', v_days, v_remaining
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_request_no := public.next_sequence_id('LV', v_year);

  INSERT INTO public.leave_requests (
    request_no,
    employee_id,
    leave_type_id,
    start_date,
    end_date,
    is_half_day,
    half_day_period,
    days,
    paid_days,
    unpaid_days,
    reason,
    status,
    created_by
  )
  VALUES (
    v_request_no,
    p_employee_id,
    p_leave_type_id,
    p_start_date,
    p_end_date,
    COALESCE(p_is_half_day, FALSE),
    v_effective_half_period,
    v_days,
    v_paid_days,
    v_unpaid_days,
    p_reason,
    'Pending',
    v_actor_id
  )
  RETURNING * INTO v_request;

  RETURN v_request;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 6: decide_leave (PLAN.md Core)
-- Atomic: approve (deduct credits + transaction) or reject (with remarks).
-- Allowed only by employee's direct supervisor or HR Admin; self-approval blocked.
-- Requests containing unpaid overflow days on a paid leave type require HR Admin.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decide_leave(
  p_request_id UUID,
  p_decision TEXT,
  p_remarks TEXT DEFAULT NULL
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_actor_employee_id UUID;
  v_request public.leave_requests%ROWTYPE;
  v_employee public.employees%ROWTYPE;
  v_leave_type public.leave_types%ROWTYPE;
  v_balance public.leave_balances%ROWTYPE;
  v_year INT;
BEGIN
  IF p_decision NOT IN ('Approved', 'Rejected') THEN
    RAISE EXCEPTION 'Decision must be Approved or Rejected'
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'Rejected' AND (p_remarks IS NULL OR BTRIM(p_remarks) = '') THEN
    RAISE EXCEPTION 'Remarks are required when rejecting a leave request'
      USING ERRCODE = '22023';
  END IF;

  SELECT r.name, u.employee_id
  INTO v_actor_role, v_actor_employee_id
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = v_actor_id AND u.is_active = TRUE;

  IF v_actor_role IS NULL OR v_actor_role NOT IN ('hr_admin', 'supervisor') THEN
    RAISE EXCEPTION 'Only HR Admin or Supervisor can decide leave requests'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_request
  FROM public.leave_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave request not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_request.status <> 'Pending' THEN
    RAISE EXCEPTION 'Only Pending leave requests can be decided (current status: %)', v_request.status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_employee
  FROM public.employees
  WHERE id = v_request.employee_id;

  SELECT * INTO v_leave_type
  FROM public.leave_types
  WHERE id = v_request.leave_type_id;

  -- Self-approval is always blocked (even for HR Admin / Supervisor)
  IF v_actor_employee_id IS NOT NULL AND v_actor_employee_id = v_request.employee_id THEN
    RAISE EXCEPTION 'Self-approval of own leave request is not allowed'
      USING ERRCODE = '42501';
  END IF;

  -- Supervisors may only decide leave for their own direct reports
  IF v_actor_role = 'supervisor' AND v_employee.supervisor_id IS DISTINCT FROM v_actor_employee_id THEN
    RAISE EXCEPTION 'Supervisors can only approve or reject leave requests for their own team'
      USING ERRCODE = '42501';
  END IF;

  -- Unpaid overflow on a paid leave type requires HR Admin approval (PLAN.md rule)
  IF p_decision = 'Approved'
     AND v_leave_type.is_paid
     AND v_request.unpaid_days > 0
     AND v_actor_role <> 'hr_admin' THEN
    RAISE EXCEPTION 'Leave requests with unpaid overflow days require HR Admin approval'
      USING ERRCODE = '42501';
  END IF;

  v_year := EXTRACT(YEAR FROM v_request.start_date)::INT;

  IF p_decision = 'Approved' AND v_request.paid_days > 0 THEN
    SELECT *
    INTO v_balance
    FROM public.leave_balances
    WHERE employee_id = v_request.employee_id
      AND leave_type_id = v_request.leave_type_id
      AND year = v_year
    FOR UPDATE;

    IF NOT FOUND OR v_balance.remaining < v_request.paid_days THEN
      RAISE EXCEPTION 'Insufficient leave balance at approval time (needed %, remaining %)',
        v_request.paid_days, COALESCE(v_balance.remaining, 0)
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.leave_balances
    SET used = used + v_request.paid_days
    WHERE id = v_balance.id;

    INSERT INTO public.leave_transactions (
      employee_id,
      leave_type_id,
      year,
      txn_type,
      amount,
      request_id,
      remarks,
      created_by
    )
    VALUES (
      v_request.employee_id,
      v_request.leave_type_id,
      v_year,
      'Deduction',
      -v_request.paid_days,
      v_request.id,
      COALESCE(p_remarks, 'Leave approved: ' || v_request.request_no),
      v_actor_id
    );
  END IF;

  UPDATE public.leave_requests
  SET status = p_decision
  WHERE id = v_request.id
  RETURNING * INTO v_request;

  INSERT INTO public.leave_approvals (request_id, decision, approver_id, remarks)
  VALUES (v_request.id, p_decision, v_actor_id, p_remarks);

  RETURN v_request;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 7: cancel_leave (PLAN.md Core)
-- Atomic: Pending can be cancelled by employee or HR Admin;
-- Approved can be cancelled by HR Admin before start_date (returns credits).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_leave(
  p_request_id UUID,
  p_remarks TEXT DEFAULT NULL
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_actor_employee_id UUID;
  v_request public.leave_requests%ROWTYPE;
  v_year INT;
BEGIN
  SELECT r.name, u.employee_id
  INTO v_actor_role, v_actor_employee_id
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = v_actor_id AND u.is_active = TRUE;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized actor'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_request
  FROM public.leave_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave request not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_request.status = 'Pending' THEN
    IF v_actor_role <> 'hr_admin' AND v_actor_employee_id IS DISTINCT FROM v_request.employee_id THEN
      RAISE EXCEPTION 'Only the employee or HR Admin can cancel a pending leave request'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_request.status = 'Approved' THEN
    IF v_actor_role <> 'hr_admin' THEN
      RAISE EXCEPTION 'Only HR Admin can cancel an approved leave request'
        USING ERRCODE = '42501';
    END IF;
    IF CURRENT_DATE >= v_request.start_date THEN
      RAISE EXCEPTION 'Approved leave can only be cancelled before its start date (%)', v_request.start_date
        USING ERRCODE = '22023';
    END IF;

    IF v_request.paid_days > 0 THEN
      v_year := EXTRACT(YEAR FROM v_request.start_date)::INT;

      UPDATE public.leave_balances
      SET used = GREATEST(0, used - v_request.paid_days)
      WHERE employee_id = v_request.employee_id
        AND leave_type_id = v_request.leave_type_id
        AND year = v_year;

      INSERT INTO public.leave_transactions (
        employee_id,
        leave_type_id,
        year,
        txn_type,
        amount,
        request_id,
        remarks,
        created_by
      )
      VALUES (
        v_request.employee_id,
        v_request.leave_type_id,
        v_year,
        'Reversal',
        v_request.paid_days,
        v_request.id,
        COALESCE(p_remarks, 'Approved leave cancelled: ' || v_request.request_no),
        v_actor_id
      );
    END IF;
  ELSE
    RAISE EXCEPTION 'Cannot cancel a leave request with status %', v_request.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.leave_requests
  SET status = 'Cancelled'
  WHERE id = v_request.id
  RETURNING * INTO v_request;

  INSERT INTO public.leave_approvals (request_id, decision, approver_id, remarks)
  VALUES (v_request.id, 'Cancelled', v_actor_id, p_remarks);

  RETURN v_request;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 8: adjust_leave_balance (HR Admin credit grant or adjustment)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_leave_balance(
  p_employee_id UUID,
  p_leave_type_id UUID,
  p_year INT,
  p_amount NUMERIC(6, 2),
  p_reason TEXT,
  p_txn_type TEXT DEFAULT 'Adjustment'
)
RETURNS public.leave_balances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_leave_type public.leave_types%ROWTYPE;
  v_balance public.leave_balances%ROWTYPE;
BEGIN
  v_actor_role := public.get_user_role_name(v_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can assign or adjust leave credits'
      USING ERRCODE = '42501';
  END IF;

  IF p_txn_type NOT IN ('Grant', 'Adjustment') THEN
    RAISE EXCEPTION 'Transaction type must be Grant or Adjustment'
      USING ERRCODE = '22023';
  END IF;

  IF p_txn_type = 'Grant' AND p_amount <= 0 THEN
    RAISE EXCEPTION 'Grant amount must be greater than zero'
      USING ERRCODE = '22023';
  END IF;

  IF p_amount = 0 THEN
    RAISE EXCEPTION 'Adjustment amount cannot be zero'
      USING ERRCODE = '22023';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Reason is required for leave balance adjustment'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.employees WHERE id = p_employee_id) THEN
    RAISE EXCEPTION 'Employee not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_leave_type
  FROM public.leave_types
  WHERE id = p_leave_type_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave type not found or inactive'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_leave_type.is_paid THEN
    RAISE EXCEPTION 'Cannot assign or adjust leave credits for an unpaid leave type (%)' , v_leave_type.code
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.leave_balances (employee_id, leave_type_id, year, entitled, adjusted, used)
  VALUES (
    p_employee_id,
    p_leave_type_id,
    p_year,
    CASE WHEN p_txn_type = 'Grant' THEN p_amount ELSE 0 END,
    CASE WHEN p_txn_type = 'Adjustment' THEN p_amount ELSE 0 END,
    0
  )
  ON CONFLICT (employee_id, leave_type_id, year)
  DO UPDATE SET
    entitled = CASE WHEN p_txn_type = 'Grant' THEN public.leave_balances.entitled + p_amount ELSE public.leave_balances.entitled END,
    adjusted = CASE WHEN p_txn_type = 'Adjustment' THEN public.leave_balances.adjusted + p_amount ELSE public.leave_balances.adjusted END
  RETURNING * INTO v_balance;

  INSERT INTO public.leave_transactions (
    employee_id,
    leave_type_id,
    year,
    txn_type,
    amount,
    remarks,
    created_by
  )
  VALUES (
    p_employee_id,
    p_leave_type_id,
    p_year,
    p_txn_type,
    p_amount,
    p_reason,
    v_actor_id
  );

  RETURN v_balance;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 9: get_leave_calendar (Frontend /leave/calendar screen)
-- Returns leave coverage in date range for all roles while masking `reason`
-- to NULL unless caller is HR Admin, the employee, or their direct supervisor.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_leave_calendar(
  p_start_date DATE,
  p_end_date DATE,
  p_department_id UUID DEFAULT NULL,
  p_employee_id UUID DEFAULT NULL,
  p_leave_type_id UUID DEFAULT NULL,
  p_status TEXT DEFAULT NULL
)
RETURNS TABLE (
  request_id UUID,
  request_no TEXT,
  employee_id UUID,
  employee_no TEXT,
  employee_name TEXT,
  department_id UUID,
  department_name TEXT,
  leave_type_id UUID,
  leave_type_code TEXT,
  leave_type_name TEXT,
  start_date DATE,
  end_date DATE,
  is_half_day BOOLEAN,
  half_day_period TEXT,
  days NUMERIC(5, 2),
  status TEXT,
  reason TEXT,
  can_decide BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_actor_emp_id UUID;
BEGIN
  SELECT r.name, u.employee_id
  INTO v_actor_role, v_actor_emp_id
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = v_actor_id AND u.is_active = TRUE;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized actor'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    lr.id AS request_id,
    lr.request_no,
    e.id AS employee_id,
    e.employee_no,
    e.full_name AS employee_name,
    d.id AS department_id,
    d.name AS department_name,
    lt.id AS leave_type_id,
    lt.code AS leave_type_code,
    lt.name AS leave_type_name,
    lr.start_date,
    lr.end_date,
    lr.is_half_day,
    lr.half_day_period,
    lr.days,
    lr.status,
    CASE
      WHEN v_actor_role = 'hr_admin'
        OR lr.employee_id = v_actor_emp_id
        OR (v_actor_role = 'supervisor' AND e.supervisor_id = v_actor_emp_id)
      THEN lr.reason
      ELSE NULL
    END AS reason,
    (
      lr.status = 'Pending'
      AND (v_actor_emp_id IS NULL OR lr.employee_id <> v_actor_emp_id)
      AND (
        v_actor_role = 'hr_admin'
        OR (
          v_actor_role = 'supervisor'
          AND e.supervisor_id = v_actor_emp_id
          AND NOT (lt.is_paid AND lr.unpaid_days > 0)
        )
      )
    ) AS can_decide
  FROM public.leave_requests lr
  JOIN public.employees e ON e.id = lr.employee_id
  JOIN public.departments d ON d.id = e.department_id
  JOIN public.leave_types lt ON lt.id = lr.leave_type_id
  WHERE lr.start_date <= p_end_date
    AND lr.end_date >= p_start_date
    AND lr.status IN ('Pending', 'Approved')
    AND (p_status IS NULL OR lr.status = p_status)
    AND (p_department_id IS NULL OR e.department_id = p_department_id)
    AND (p_employee_id IS NULL OR lr.employee_id = p_employee_id)
    AND (p_leave_type_id IS NULL OR lr.leave_type_id = p_leave_type_id)
    AND (
      v_actor_role = 'hr_admin'
      OR (v_actor_role = 'supervisor' AND (e.supervisor_id = v_actor_emp_id OR e.id = v_actor_emp_id))
      OR (v_actor_role = 'employee' AND (lr.employee_id = v_actor_emp_id OR lr.status = 'Approved'))
    )
  ORDER BY lr.start_date ASC, e.full_name ASC;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 10: get_applicant_history (Frontend /applicants/:id detail page)
-- HR Admin only: returns status & edit audit timeline for a specific applicant.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_applicant_history(p_applicant_id UUID)
RETURNS TABLE (
  audit_id BIGINT,
  at TIMESTAMPTZ,
  actor_id UUID,
  actor_name TEXT,
  action TEXT,
  old_status TEXT,
  new_status TEXT,
  old_value JSONB,
  new_value JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
BEGIN
  v_actor_role := public.get_user_role_name(auth.uid());
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can view applicant history'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    al.id AS audit_id,
    al.at,
    al.actor_id,
    u.display_name AS actor_name,
    al.action,
    al.old_value->>'status' AS old_status,
    al.new_value->>'status' AS new_status,
    al.old_value,
    al.new_value
  FROM public.audit_logs al
  LEFT JOIN public.users u ON u.id = al.actor_id
  WHERE al.table_name = 'applicants'
    AND al.record_id = p_applicant_id::TEXT
  ORDER BY al.at DESC;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 11: get_my_supervisor (Employee Profile safe supervisor summary)
-- Allows an employee to view non-PII info of their direct supervisor without
-- opening private fields (birth_date, address, civil_status) via employees RLS.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_supervisor()
RETURNS TABLE (
  id UUID,
  employee_no TEXT,
  full_name TEXT,
  email TEXT,
  department_name TEXT,
  position_title TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    sup.id,
    sup.employee_no,
    sup.full_name,
    sup.email,
    d.name AS department_name,
    p.title AS position_title
  FROM public.users u
  JOIN public.employees me ON me.id = u.employee_id
  JOIN public.employees sup ON sup.id = me.supervisor_id
  JOIN public.departments d ON d.id = sup.department_id
  JOIN public.positions p ON p.id = sup.position_id
  WHERE u.id = auth.uid()
    AND u.is_active = TRUE;
$$;

-- ----------------------------------------------------------------------------
-- Explicit Function Execution Grants
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.next_sequence_id(TEXT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_user_role_name(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_position_in_department(UUID, UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.count_working_days(DATE, DATE, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.count_working_days(DATE, DATE, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.convert_applicant(UUID, UUID, UUID, UUID, DATE, DATE, UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.convert_applicant(UUID, UUID, UUID, UUID, DATE, DATE, UUID, BOOLEAN, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.create_direct_hire(TEXT, TEXT, TEXT, UUID, UUID, UUID, DATE, DATE, TEXT, UUID, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_direct_hire(TEXT, TEXT, TEXT, UUID, UUID, UUID, DATE, DATE, TEXT, UUID, DATE, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.change_employee_assignment(UUID, TEXT, DATE, UUID, UUID, UUID, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_employee_assignment(UUID, TEXT, DATE, UUID, UUID, UUID, UUID, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.change_employment_status(UUID, TEXT, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_employment_status(UUID, TEXT, TEXT, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.file_leave(UUID, UUID, DATE, DATE, TEXT, BOOLEAN, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.file_leave(UUID, UUID, DATE, DATE, TEXT, BOOLEAN, TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.decide_leave(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_leave(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_leave(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_leave(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.adjust_leave_balance(UUID, UUID, INT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_leave_balance(UUID, UUID, INT, NUMERIC, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_leave_calendar(DATE, DATE, UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_leave_calendar(DATE, DATE, UUID, UUID, UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_applicant_history(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_applicant_history(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_supervisor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_supervisor() TO authenticated;
