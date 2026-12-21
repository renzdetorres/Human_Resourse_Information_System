// ============================================================================
// Employee Core HRIS — Supabase Database TypeScript Definitions
// Aligned with supabase/migrations/001-004 (18 Tables + 11 RPCs)
// ============================================================================

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type RoleName = 'hr_admin' | 'supervisor' | 'employee';

export type ApplicantStatus =
  | 'New'
  | 'Screening'
  | 'Interview'
  | 'Hired'
  | 'Rejected'
  | 'Converted';

export type EmploymentStatusCode =
  | 'Active'
  | 'Suspended'
  | 'Resigned'
  | 'Terminated'
  | 'Retired';

export type LeaveRequestStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
export type LeaveDecision = 'Approved' | 'Rejected';
export type LeaveApprovalDecision = 'Approved' | 'Rejected' | 'Cancelled';
export type LeaveTxnType = 'Grant' | 'Deduction' | 'Adjustment' | 'Reversal';
export type HalfDayPeriod = 'AM' | 'PM';

export type HistoryChangeType =
  | 'Hire'
  | 'Conversion'
  | 'StatusChange'
  | 'DepartmentTransfer'
  | 'PositionChange'
  | 'EmploymentTypeChange'
  | 'SupervisorChange'
  | 'AssignmentChange';

export interface RoleRow {
  id: number;
  name: RoleName;
  description: string | null;
}

export interface EmploymentStatusRow {
  code: EmploymentStatusCode;
  label: string;
  is_separated: boolean;
}

export interface DepartmentRow {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PositionRow {
  id: string;
  department_id: string;
  title: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmploymentTypeRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LeaveTypeRow {
  id: string;
  code: string;
  name: string;
  default_credits: number;
  is_paid: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HolidayRow {
  id: string;
  holiday_date: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface IdCounterRow {
  prefix: 'APP' | 'EMP' | 'LV';
  year: number;
  last_no: number;
}

export interface ApplicantRow {
  id: string;
  applicant_no: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone: string | null;
  position_applied_id: string;
  status: ApplicantStatus;
  notes: string | null;
  applied_at: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeRow {
  id: string;
  employee_no: string;
  applicant_id: string | null;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone: string | null;
  department_id: string;
  position_id: string;
  employment_type_id: string;
  supervisor_id: string | null;
  hire_date: string;
  start_date: string;
  status: EmploymentStatusCode;
  birth_date: string | null;
  address: string | null;
  civil_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserRow {
  id: string;
  role_id: number;
  employee_id: string | null;
  display_name: string;
  email: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApplicantConversionRow {
  id: string;
  applicant_id: string;
  employee_id: string;
  converted_by: string | null;
  converted_at: string;
  clearance_confirmed: boolean;
  remarks: string | null;
}

export interface EmploymentHistoryRow {
  id: string;
  employee_id: string;
  change_type: HistoryChangeType;
  from_value: Json | null;
  to_value: Json;
  reason: string;
  effective_date: string;
  changed_by: string | null;
  created_at: string;
}

export interface LeaveBalanceRow {
  id: string;
  employee_id: string;
  leave_type_id: string;
  year: number;
  entitled: number;
  adjusted: number;
  used: number;
  remaining: number;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequestRow {
  id: string;
  request_no: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  is_half_day: boolean;
  half_day_period: HalfDayPeriod | null;
  days: number;
  paid_days: number;
  unpaid_days: number;
  reason: string;
  status: LeaveRequestStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveApprovalRow {
  id: string;
  request_id: string;
  decision: LeaveApprovalDecision;
  approver_id: string | null;
  remarks: string | null;
  decided_at: string;
}

export interface LeaveTransactionRow {
  id: string;
  employee_id: string;
  leave_type_id: string;
  year: number;
  txn_type: LeaveTxnType;
  amount: number;
  request_id: string | null;
  remarks: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: number;
  at: string;
  actor_id: string | null;
  action: string;
  table_name: string;
  record_id: string;
  old_value: Json | null;
  new_value: Json | null;
}

export interface LeaveCalendarItem {
  request_id: string;
  request_no: string;
  employee_id: string;
  employee_no: string;
  employee_name: string;
  department_id: string;
  department_name: string;
  leave_type_id: string;
  leave_type_code: string;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  is_half_day: boolean;
  half_day_period: HalfDayPeriod | null;
  days: number;
  status: 'Pending' | 'Approved';
  reason: string | null;
  can_decide: boolean;
}

export interface ApplicantHistoryItem {
  audit_id: number;
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  old_status: string | null;
  new_status: string | null;
  old_value: Json | null;
  new_value: Json | null;
}

export interface SupervisorSummary {
  id: string;
  employee_no: string;
  full_name: string;
  email: string;
  department_name: string;
  position_title: string;
}

export interface Database {
  public: {
    Tables: {
      roles: { Row: RoleRow };
      employment_statuses: { Row: EmploymentStatusRow };
      departments: { Row: DepartmentRow };
      positions: { Row: PositionRow };
      employment_types: { Row: EmploymentTypeRow };
      leave_types: { Row: LeaveTypeRow };
      holidays: { Row: HolidayRow };
      id_counters: { Row: IdCounterRow };
      applicants: { Row: ApplicantRow };
      employees: { Row: EmployeeRow };
      users: { Row: UserRow };
      applicant_conversions: { Row: ApplicantConversionRow };
      employment_history: { Row: EmploymentHistoryRow };
      leave_balances: { Row: LeaveBalanceRow };
      leave_requests: { Row: LeaveRequestRow };
      leave_approvals: { Row: LeaveApprovalRow };
      leave_transactions: { Row: LeaveTransactionRow };
      audit_logs: { Row: AuditLogRow };
    };
    Functions: {
      count_working_days: {
        Args: { p_start_date: string; p_end_date: string; p_is_half_day?: boolean };
        Returns: number;
      };
      convert_applicant: {
        Args: {
          p_applicant_id: string;
          p_department_id: string;
          p_position_id: string;
          p_employment_type_id: string;
          p_hire_date: string;
          p_start_date: string;
          p_supervisor_id?: string | null;
          p_clearance_confirmed?: boolean;
          p_remarks?: string | null;
        };
        Returns: EmployeeRow;
      };
      create_direct_hire: {
        Args: {
          p_first_name: string;
          p_last_name: string;
          p_email: string;
          p_department_id: string;
          p_position_id: string;
          p_employment_type_id: string;
          p_hire_date: string;
          p_start_date: string;
          p_phone?: string | null;
          p_supervisor_id?: string | null;
          p_birth_date?: string | null;
          p_address?: string | null;
          p_civil_status?: string | null;
          p_remarks?: string | null;
        };
        Returns: EmployeeRow;
      };
      change_employee_assignment: {
        Args: {
          p_employee_id: string;
          p_reason: string;
          p_effective_date: string;
          p_department_id?: string | null;
          p_position_id?: string | null;
          p_employment_type_id?: string | null;
          p_supervisor_id?: string | null;
          p_clear_supervisor?: boolean;
        };
        Returns: EmployeeRow;
      };
      change_employment_status: {
        Args: {
          p_employee_id: string;
          p_new_status: EmploymentStatusCode;
          p_reason: string;
          p_effective_date: string;
        };
        Returns: EmployeeRow;
      };
      file_leave: {
        Args: {
          p_employee_id: string;
          p_leave_type_id: string;
          p_start_date: string;
          p_end_date: string;
          p_reason: string;
          p_is_half_day?: boolean;
          p_half_day_period?: HalfDayPeriod | null;
          p_allow_unpaid?: boolean;
        };
        Returns: LeaveRequestRow;
      };
      decide_leave: {
        Args: {
          p_request_id: string;
          p_decision: LeaveDecision;
          p_remarks?: string | null;
        };
        Returns: LeaveRequestRow;
      };
      cancel_leave: {
        Args: {
          p_request_id: string;
          p_remarks?: string | null;
        };
        Returns: LeaveRequestRow;
      };
      adjust_leave_balance: {
        Args: {
          p_employee_id: string;
          p_leave_type_id: string;
          p_year: number;
          p_amount: number;
          p_reason: string;
          p_txn_type?: 'Grant' | 'Adjustment';
        };
        Returns: LeaveBalanceRow;
      };
      get_leave_calendar: {
        Args: {
          p_start_date: string;
          p_end_date: string;
          p_department_id?: string | null;
          p_employee_id?: string | null;
          p_leave_type_id?: string | null;
          p_status?: 'Pending' | 'Approved' | null;
        };
        Returns: LeaveCalendarItem[];
      };
      get_applicant_history: {
        Args: { p_applicant_id: string };
        Returns: ApplicantHistoryItem[];
      };
      get_my_supervisor: {
        Args: Record<string, never>;
        Returns: SupervisorSummary[];
      };
    };
  };
}
