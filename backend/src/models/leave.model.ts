import { LeaveDecision, LeaveRequestStatus, LeaveTxnType } from '../config/constants';
import {
  LeaveApprovalRow,
  LeaveBalanceRow,
  LeaveRequestRow,
  LeaveTransactionRow,
} from '../types';

export interface LeaveRequestWithRelations extends LeaveRequestRow {
  employee?: {
    id: string;
    employee_no: string;
    full_name: string;
    department_id: string;
    supervisor_id: string | null;
  };
  leave_type?: {
    id: string;
    code: string;
    name: string;
    is_paid: boolean;
  };
  approvals?: LeaveApprovalRow[];
}

export interface LeaveBalanceWithRelations extends LeaveBalanceRow {
  employee?: {
    id: string;
    employee_no: string;
    full_name: string;
    department_id: string;
  };
  leave_type?: {
    id: string;
    code: string;
    name: string;
    is_paid: boolean;
  };
}

export interface FileLeaveInput {
  employee_id?: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  is_half_day?: boolean;
  half_day_period?: 'AM' | 'PM' | null;
  reason: string;
  allow_unpaid?: boolean;
}

export interface DecideLeaveInput {
  decision: LeaveDecision;
  remarks?: string | null;
}

export interface CancelLeaveInput {
  remarks?: string | null;
}

export interface AdjustLeaveBalanceInput {
  employee_id: string;
  leave_type_id: string;
  year: number;
  amount: number;
  reason: string;
  txn_type?: Extract<LeaveTxnType, 'Grant' | 'Adjustment'>;
}

export interface LeaveRequestFilter {
  employee_id?: string;
  leave_type_id?: string;
  status?: LeaveRequestStatus;
  start_date?: string;
  end_date?: string;
  year?: number;
  page?: number;
  limit?: number;
}

export interface LeaveBalanceFilter {
  employee_id?: string;
  leave_type_id?: string;
  year?: number;
}

export interface LeaveCalendarFilter {
  start_date: string;
  end_date: string;
  department_id?: string;
  employee_id?: string;
  leave_type_id?: string;
  status?: 'Pending' | 'Approved';
}

export type LeaveTransactionEntry = LeaveTransactionRow;
