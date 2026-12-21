import { ROLES } from '../config/constants';
import { AppSupabaseClient } from '../config/supabase';
import {
  AdjustLeaveBalanceInput,
  CancelLeaveInput,
  DecideLeaveInput,
  FileLeaveInput,
  LeaveBalanceFilter,
  LeaveBalanceWithRelations,
  LeaveCalendarFilter,
  LeaveRequestFilter,
  LeaveRequestWithRelations,
  LeaveTransactionEntry,
} from '../models';
import { AuthenticatedUser, LeaveBalanceRow, LeaveCalendarItem, LeaveRequestRow } from '../types';
import { BadRequestError, ForbiddenError, mapSupabaseError, NotFoundError } from '../utils';

const LEAVE_REQUEST_SELECT =
  '*, employee:employees(id, employee_no, full_name, department_id, supervisor_id), leave_type:leave_types(id, code, name, is_paid), approvals:leave_approvals(*)';

const LEAVE_BALANCE_SELECT =
  '*, employee:employees(id, employee_no, full_name, department_id), leave_type:leave_types(id, code, name, is_paid)';

export class LeaveService {
  /**
   * Computes live working days using the PostgreSQL `count_working_days` RPC for 100% parity
   * with `file_leave`, alongside the active holidays within the requested date range.
   */
  async previewWorkingDays(
    client: AppSupabaseClient,
    startDate: string,
    endDate: string,
    isHalfDay = false
  ): Promise<{ start_date: string; end_date: string; is_half_day: boolean; working_days: number; holidays_in_range: string[] }> {
    const [daysRes, holidaysRes] = await Promise.all([
      client.rpc('count_working_days', {
        p_start_date: startDate,
        p_end_date: endDate,
        p_is_half_day: isHalfDay,
      }),
      client
        .from('holidays')
        .select('holiday_date')
        .eq('is_active', true)
        .gte('holiday_date', startDate)
        .lte('holiday_date', endDate)
        .order('holiday_date', { ascending: true }),
    ]);

    if (daysRes.error) {
      throw mapSupabaseError(daysRes.error, 'Failed to calculate working days');
    }
    if (holidaysRes.error) {
      throw mapSupabaseError(holidaysRes.error, 'Failed to fetch holidays');
    }

    const holidayDates = (holidaysRes.data ?? []).map((h: { holiday_date: string }) => h.holiday_date);

    return {
      start_date: startDate,
      end_date: endDate,
      is_half_day: isHalfDay,
      working_days: Number(daysRes.data ?? 0),
      holidays_in_range: holidayDates,
    };
  }

  /**
   * Calls the hardened `get_leave_calendar` RPC (coverage calendar with role-based reason masking
   * and `can_decide` flag aligned with HR-only unpaid overflow approval).
   */
  async getLeaveCalendar(
    client: AppSupabaseClient,
    filter: LeaveCalendarFilter
  ): Promise<LeaveCalendarItem[]> {
    const { data, error } = await client.rpc('get_leave_calendar', {
      p_start_date: filter.start_date,
      p_end_date: filter.end_date,
      p_department_id: filter.department_id ?? null,
      p_employee_id: filter.employee_id ?? null,
      p_leave_type_id: filter.leave_type_id ?? null,
      p_status: filter.status ?? null,
    });

    if (error) {
      throw mapSupabaseError(error, 'Failed to load leave calendar');
    }

    return (data ?? []) as LeaveCalendarItem[];
  }

  async listLeaveRequests(
    client: AppSupabaseClient,
    filter: LeaveRequestFilter
  ): Promise<{ items: LeaveRequestWithRelations[]; total: number; page: number; limit: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('leave_requests')
      .select(LEAVE_REQUEST_SELECT, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filter.employee_id) query = query.eq('employee_id', filter.employee_id);
    if (filter.leave_type_id) query = query.eq('leave_type_id', filter.leave_type_id);
    if (filter.status) query = query.eq('status', filter.status);
    if (filter.start_date) query = query.gte('end_date', filter.start_date);
    if (filter.end_date) query = query.lte('start_date', filter.end_date);
    if (filter.year) {
      query = query.gte('start_date', `${filter.year}-01-01`).lte('start_date', `${filter.year}-12-31`);
    }

    const { data, error, count } = await query;
    if (error) {
      throw mapSupabaseError(error, 'Failed to list leave requests');
    }

    return {
      items: (data ?? []) as LeaveRequestWithRelations[],
      total: count ?? 0,
      page,
      limit,
    };
  }

  async getLeaveRequestById(
    client: AppSupabaseClient,
    requestId: string
  ): Promise<LeaveRequestWithRelations> {
    const { data, error } = await client
      .from('leave_requests')
      .select(LEAVE_REQUEST_SELECT)
      .eq('id', requestId)
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Leave request not found')
        : new NotFoundError('Leave request not found');
    }

    return data as LeaveRequestWithRelations;
  }

  /**
   * Calls the atomic PostgreSQL `file_leave` RPC (caller resolved from auth.uid()).
   */
  async fileLeave(
    client: AppSupabaseClient,
    input: FileLeaveInput,
    actor: AuthenticatedUser
  ): Promise<LeaveRequestRow> {
    const targetEmployeeId = input.employee_id ?? actor.employeeId;
    if (!targetEmployeeId) {
      throw new BadRequestError('Employee ID is required to file leave');
    }

    if (actor.role !== ROLES.HR_ADMIN && targetEmployeeId !== actor.employeeId) {
      throw new ForbiddenError('You cannot file a leave request for another employee');
    }

    const { data, error } = await client.rpc('file_leave', {
      p_employee_id: targetEmployeeId,
      p_leave_type_id: input.leave_type_id,
      p_start_date: input.start_date,
      p_end_date: input.end_date,
      p_reason: input.reason,
      p_is_half_day: input.is_half_day ?? false,
      p_half_day_period: input.is_half_day ? (input.half_day_period ?? null) : null,
      p_allow_unpaid: input.allow_unpaid ?? false,
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to file leave request')
        : new BadRequestError('Failed to file leave request');
    }

    return data as LeaveRequestRow;
  }

  /**
   * Calls the atomic PostgreSQL `decide_leave` RPC (Approve + deduct credits, or Reject with remarks).
   */
  async decideLeave(
    client: AppSupabaseClient,
    requestId: string,
    input: DecideLeaveInput
  ): Promise<LeaveRequestRow> {
    const { data, error } = await client.rpc('decide_leave', {
      p_request_id: requestId,
      p_decision: input.decision,
      p_remarks: input.remarks ?? null,
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to process leave decision')
        : new BadRequestError('Failed to process leave decision');
    }

    return data as LeaveRequestRow;
  }

  /**
   * Calls the atomic PostgreSQL `cancel_leave` RPC (cancels Pending or pre-start Approved with refund).
   */
  async cancelLeave(
    client: AppSupabaseClient,
    requestId: string,
    input: CancelLeaveInput
  ): Promise<LeaveRequestRow> {
    const { data, error } = await client.rpc('cancel_leave', {
      p_request_id: requestId,
      p_remarks: input.remarks ?? null,
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to cancel leave request')
        : new BadRequestError('Failed to cancel leave request');
    }

    return data as LeaveRequestRow;
  }

  async listLeaveBalances(
    client: AppSupabaseClient,
    filter: LeaveBalanceFilter
  ): Promise<LeaveBalanceWithRelations[]> {
    let query = client
      .from('leave_balances')
      .select(LEAVE_BALANCE_SELECT)
      .order('year', { ascending: false });

    if (filter.employee_id) query = query.eq('employee_id', filter.employee_id);
    if (filter.leave_type_id) query = query.eq('leave_type_id', filter.leave_type_id);
    if (filter.year) query = query.eq('year', filter.year);

    const { data, error } = await query;
    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch leave balances');
    }

    return (data ?? []) as LeaveBalanceWithRelations[];
  }

  /**
   * Calls the atomic PostgreSQL `adjust_leave_balance` RPC (caller resolved from auth.uid()).
   */
  async adjustLeaveBalance(
    client: AppSupabaseClient,
    input: AdjustLeaveBalanceInput
  ): Promise<LeaveBalanceRow> {
    const { data, error } = await client.rpc('adjust_leave_balance', {
      p_employee_id: input.employee_id,
      p_leave_type_id: input.leave_type_id,
      p_year: input.year,
      p_amount: input.amount,
      p_reason: input.reason,
      p_txn_type: input.txn_type ?? 'Adjustment',
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to adjust leave balance')
        : new BadRequestError('Failed to adjust leave balance');
    }

    return data as LeaveBalanceRow;
  }

  async listLeaveTransactions(
    client: AppSupabaseClient,
    filter: LeaveBalanceFilter
  ): Promise<LeaveTransactionEntry[]> {
    let query = client
      .from('leave_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (filter.employee_id) query = query.eq('employee_id', filter.employee_id);
    if (filter.leave_type_id) query = query.eq('leave_type_id', filter.leave_type_id);
    if (filter.year) query = query.eq('year', filter.year);

    const { data, error } = await query;
    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch leave transactions');
    }

    return (data ?? []) as LeaveTransactionEntry[];
  }
}

export const leaveService = new LeaveService();
