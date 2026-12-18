-- ============================================================================
-- Migration 002: Database Helper Functions & Transactional RPCs
-- All 5 core RPCs from PLAN.md + gap-safe ID numbering & working-day counter
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helper: Gap-safe sequential ID generator (APP-YYYY-NNNNN / EMP-YYYY-NNNNN / LV-YYYY-NNNNN)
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
-- Helper: Working-day calculation (excludes Sat, Sun, and active holidays)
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
-- Helper: Resolve actor's role name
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
-- Trigger helper: Auto-assign applicant_no on INSERT if not supplied
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_applicant_no()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.applicant_no IS NULL OR BTRIM(NEW.applicant_no) = '' THEN
    NEW.applicant_no := public.next_sequence_id('APP', EXTRACT(YEAR FROM COALESCE(NEW.applied_at, NOW()))::INT);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_applicants_assign_no ON public.applicants;
CREATE TRIGGER trg_applicants_assign_no
  BEFORE INSERT ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.assign_applicant_no();

-- ----------------------------------------------------------------------------
-- RPC 1: convert_applicant
-- Atomic: verify Hired & not yet converted -> create employee (EMP-YYYY-NNNNN)
-- -> record applicant_conversions -> set applicant to Converted
-- -> write employment_history -> grant default yearly leave credits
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
  p_remarks TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT auth.uid()
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
  v_applicant public.applicants%ROWTYPE;
  v_employee public.employees%ROWTYPE;
  v_employee_no TEXT;
  v_hire_year INT;
  v_leave_type RECORD;
BEGIN
  v_actor_role := public.get_user_role_name(p_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can convert an applicant to an employee'
      USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(p_clearance_confirmed, FALSE) THEN
    RAISE EXCEPTION 'Clearance confirmation is required before converting an applicant'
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
    p_actor_id,
    p_clearance_confirmed,
    p_remarks
  );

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
    jsonb_build_object('applicant_id', v_applicant.id, 'applicant_no', v_applicant.applicant_no, 'status', 'Hired'),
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
    p_actor_id
  );

  -- Grant default yearly leave credits for all active paid leave types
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
      p_actor_id
    );
  END LOOP;

  RETURN v_employee;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: file_leave
-- Atomic: verify permissions, count working days, check date overlap & credits,
-- save as Pending (credits are checked now and deducted only upon approval)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.file_leave(
  p_employee_id UUID,
  p_leave_type_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_reason TEXT,
  p_is_half_day BOOLEAN DEFAULT FALSE,
  p_half_day_period TEXT DEFAULT NULL,
  p_allow_unpaid BOOLEAN DEFAULT FALSE,
  p_actor_id UUID DEFAULT auth.uid()
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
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
  v_request public.leave_requests%ROWTYPE;
BEGIN
  SELECT r.name, u.employee_id
  INTO v_actor_role, v_actor_employee_id
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = p_actor_id AND u.is_active = TRUE;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized actor'
      USING ERRCODE = '42501';
  END IF;

  -- Only HR Admin can file on behalf of another employee
  IF v_actor_role <> 'hr_admin' AND v_actor_employee_id IS DISTINCT FROM p_employee_id THEN
    RAISE EXCEPTION 'You cannot file a leave request for another employee'
      USING ERRCODE = '42501';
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

  -- Check overlapping Pending or Approved leave requests
  IF EXISTS (
    SELECT 1
    FROM public.leave_requests lr
    WHERE lr.employee_id = p_employee_id
      AND lr.status IN ('Pending', 'Approved')
      AND lr.start_date <= p_end_date
      AND lr.end_date >= p_start_date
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
    ELSIF p_allow_unpaid AND v_actor_role = 'hr_admin' THEN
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
    CASE WHEN COALESCE(p_is_half_day, FALSE) THEN COALESCE(p_half_day_period, 'AM') ELSE NULL END,
    v_days,
    v_paid_days,
    v_unpaid_days,
    p_reason,
    'Pending',
    p_actor_id
  )
  RETURNING * INTO v_request;

  RETURN v_request;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: decide_leave
-- Atomic: approve (deduct credits + transaction) or reject (with remarks).
-- Allowed only by employee's direct supervisor or HR Admin; self-approval blocked!
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decide_leave(
  p_request_id UUID,
  p_decision TEXT,
  p_remarks TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT auth.uid()
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
  v_actor_employee_id UUID;
  v_request public.leave_requests%ROWTYPE;
  v_employee public.employees%ROWTYPE;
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
  WHERE u.id = p_actor_id AND u.is_active = TRUE;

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
      p_actor_id
    );
  END IF;

  UPDATE public.leave_requests
  SET status = p_decision
  WHERE id = v_request.id
  RETURNING * INTO v_request;

  INSERT INTO public.leave_approvals (request_id, decision, approver_id, remarks)
  VALUES (v_request.id, p_decision, p_actor_id, p_remarks);

  RETURN v_request;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 4: cancel_leave
-- Atomic: Pending can be cancelled by employee or HR Admin;
-- Approved can be cancelled by HR Admin before start_date (returns credits).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_leave(
  p_request_id UUID,
  p_remarks TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT auth.uid()
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
  v_actor_employee_id UUID;
  v_request public.leave_requests%ROWTYPE;
  v_year INT;
BEGIN
  SELECT r.name, u.employee_id
  INTO v_actor_role, v_actor_employee_id
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = p_actor_id AND u.is_active = TRUE;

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
      RAISE EXCEPTION 'Approved leave can only be cancelled before its start date (%)' , v_request.start_date
        USING ERRCODE = '22023';
    END IF;

    -- Refund paid_days back to leave_balances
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
        p_actor_id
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
  VALUES (v_request.id, 'Cancelled', p_actor_id, p_remarks);

  RETURN v_request;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 5: change_employment_status
-- Atomic: Only HR Admin; requires reason & effective_date; preserves old status
-- in employment_history.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.change_employment_status(
  p_employee_id UUID,
  p_new_status TEXT,
  p_reason TEXT,
  p_effective_date DATE,
  p_actor_id UUID DEFAULT auth.uid()
)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
  v_employee public.employees%ROWTYPE;
  v_old_status TEXT;
BEGIN
  v_actor_role := public.get_user_role_name(p_actor_id);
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
    p_actor_id
  );

  RETURN v_employee;
END;
$$;

-- ----------------------------------------------------------------------------
-- Support RPC: adjust_leave_balance (HR Admin credit grant or adjustment)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_leave_balance(
  p_employee_id UUID,
  p_leave_type_id UUID,
  p_year INT,
  p_amount NUMERIC(6, 2),
  p_reason TEXT,
  p_txn_type TEXT DEFAULT 'Adjustment',
  p_actor_id UUID DEFAULT auth.uid()
)
RETURNS public.leave_balances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
  v_balance public.leave_balances%ROWTYPE;
BEGIN
  v_actor_role := public.get_user_role_name(p_actor_id);
  IF v_actor_role IS DISTINCT FROM 'hr_admin' THEN
    RAISE EXCEPTION 'Only HR Admin can assign or adjust leave credits'
      USING ERRCODE = '42501';
  END IF;

  IF p_txn_type NOT IN ('Grant', 'Adjustment') THEN
    RAISE EXCEPTION 'Transaction type must be Grant or Adjustment'
      USING ERRCODE = '22023';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Reason is required for leave balance adjustment'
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
    p_actor_id
  );

  RETURN v_balance;
END;
$$;
