import {
  ApplicantStatus,
  EmploymentStatus,
  HistoryChangeType,
  LeaveRequestStatus,
  LeaveTxnType,
  RoleName,
} from '../config/constants';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface RoleRow {
  id: number;
  name: RoleName;
  description: string | null;
}

export interface EmploymentStatusRow {
  code: EmploymentStatus;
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
  status: EmploymentStatus;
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
  half_day_period: 'AM' | 'PM' | null;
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
  decision: 'Approved' | 'Rejected' | 'Cancelled';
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
  };
}
