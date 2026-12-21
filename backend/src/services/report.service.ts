import { ROLES, SEPARATED_EMPLOYMENT_STATUSES } from '../config/constants';
import { AppSupabaseClient } from '../config/supabase';
import { formatIsoDate, getProbationDueDate, toCsv } from '../helpers';
import { AuthenticatedUser } from '../types';
import { mapSupabaseError } from '../utils';

export class ReportService {
  /**
   * Role-scoped Dashboard overview per PLAN.md:
   * - HR Admin: full counts, pending leaves, headcount by dept, applicant pipeline, recent audit
   * - Supervisor: team counts, team pending leaves, team headcount
   * - Employee: own leave balances & own recent requests
   */
  async getDashboardSummary(client: AppSupabaseClient, actor: AuthenticatedUser) {
    const currentYear = new Date().getUTCFullYear();

    if (actor.role === ROLES.EMPLOYEE) {
      const [balancesRes, requestsRes] = await Promise.all([
        client
          .from('leave_balances')
          .select('*, leave_type:leave_types(code, name, is_paid)')
          .eq('employee_id', actor.employeeId ?? '')
          .eq('year', currentYear),
        client
          .from('leave_requests')
          .select('*, leave_type:leave_types(code, name)')
          .eq('employee_id', actor.employeeId ?? '')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      if (balancesRes.error) throw mapSupabaseError(balancesRes.error);
      if (requestsRes.error) throw mapSupabaseError(requestsRes.error);

      return {
        role: actor.role,
        year: currentYear,
        leave_balances: balancesRes.data ?? [],
        recent_leave_requests: requestsRes.data ?? [],
      };
    }

    const [employeesRes, pendingLeavesRes] = await Promise.all([
      client
        .from('employees')
        .select('id, status, department:departments(id, code, name)'),
      client
        .from('leave_requests')
        .select(
          'id, request_no, start_date, end_date, days, status, employee:employees(id, employee_no, full_name), leave_type:leave_types(code, name)',
          { count: 'exact' }
        )
        .eq('status', 'Pending')
        .order('created_at', { ascending: true })
        .limit(20),
    ]);

    if (employeesRes.error) throw mapSupabaseError(employeesRes.error);
    if (pendingLeavesRes.error) throw mapSupabaseError(pendingLeavesRes.error);

    const employees = employeesRes.data ?? [];
    const activeCount = employees.filter((e) => e.status === 'Active').length;
    const byDepartment = new Map<string, number>();

    for (const emp of employees) {
      const dept = Array.isArray(emp.department) ? emp.department[0] : emp.department;
      const name = dept?.name ?? 'Unassigned';
      byDepartment.set(name, (byDepartment.get(name) ?? 0) + 1);
    }

    const base = {
      role: actor.role,
      year: currentYear,
      counts: {
        total_employees: employees.length,
        active_employees: activeCount,
        pending_leave_requests: pendingLeavesRes.count ?? (pendingLeavesRes.data ?? []).length,
      },
      headcount_by_department: Array.from(byDepartment.entries()).map(([department, count]) => ({
        department,
        count,
      })),
      pending_leave_requests: pendingLeavesRes.data ?? [],
    };

    if (actor.role === ROLES.SUPERVISOR) {
      return base;
    }

    // HR Admin gets applicant pipeline, approved leave days this month, & recent activity
    const now = new Date();
    const monthStart = formatIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
    const monthEnd = formatIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)));

    const [applicantsRes, auditRes, approvedMonthRes] = await Promise.all([
      client.from('applicants').select('status'),
      client.from('audit_logs').select('*').order('at', { ascending: false }).limit(15),
      client
        .from('leave_requests')
        .select('days')
        .eq('status', 'Approved')
        .lte('start_date', monthEnd)
        .gte('end_date', monthStart),
    ]);

    if (applicantsRes.error) throw mapSupabaseError(applicantsRes.error);
    if (auditRes.error) throw mapSupabaseError(auditRes.error);
    if (approvedMonthRes.error) throw mapSupabaseError(approvedMonthRes.error);

    const pipelineMap = new Map<string, number>();
    let applicantsInPipeline = 0;
    let hiredReadyToConvert = 0;
    for (const app of applicantsRes.data ?? []) {
      pipelineMap.set(app.status, (pipelineMap.get(app.status) ?? 0) + 1);
      if (app.status !== 'Converted' && app.status !== 'Rejected') {
        applicantsInPipeline += 1;
      }
      if (app.status === 'Hired') {
        hiredReadyToConvert += 1;
      }
    }

    const approvedLeaveDaysThisMonth = Number(
      (approvedMonthRes.data ?? [])
        .reduce((sum, row) => sum + Number(row.days ?? 0), 0)
        .toFixed(2)
    );

    return {
      ...base,
      counts: {
        ...base.counts,
        applicants_in_pipeline: applicantsInPipeline,
        hired_ready_to_convert: hiredReadyToConvert,
        approved_leave_days_this_month: approvedLeaveDaysThisMonth,
      },
      applicant_pipeline: Array.from(pipelineMap.entries()).map(([status, count]) => ({
        status,
        count,
      })),
      recent_activity: auditRes.data ?? [],
    };
  }

  // 1. Headcount report (HR, Supervisor)
  async getHeadcountReport(client: AppSupabaseClient) {
    const { data, error } = await client
      .from('employees')
      .select('status, department:departments(code, name)');

    if (error) throw mapSupabaseError(error, 'Failed to generate headcount report');

    const map = new Map<
      string,
      { department_code: string; department_name: string; active: number; suspended: number; separated: number; total: number }
    >();

    for (const row of data ?? []) {
      const dept = Array.isArray(row.department) ? row.department[0] : row.department;
      const code = dept?.code ?? 'N/A';
      const name = dept?.name ?? 'Unassigned';
      const current = map.get(code) ?? {
        department_code: code,
        department_name: name,
        active: 0,
        suspended: 0,
        separated: 0,
        total: 0,
      };

      if (row.status === 'Active') current.active += 1;
      else if (row.status === 'Suspended') current.suspended += 1;
      else current.separated += 1;
      current.total += 1;
      map.set(code, current);
    }

    return Array.from(map.values());
  }

  // 2. Leave Summary report (HR, Supervisor)
  async getLeaveSummaryReport(client: AppSupabaseClient, year: number) {
    const { data, error } = await client
      .from('leave_requests')
      .select('status, days, paid_days, unpaid_days, leave_type:leave_types(code, name)')
      .gte('start_date', `${year}-01-01`)
      .lte('start_date', `${year}-12-31`);

    if (error) throw mapSupabaseError(error, 'Failed to generate leave summary report');

    const map = new Map<
      string,
      {
        leave_code: string;
        leave_name: string;
        total_requests: number;
        approved: number;
        pending: number;
        rejected: number;
        cancelled: number;
        paid_days: number;
        unpaid_days: number;
      }
    >();

    for (const row of data ?? []) {
      const lt = Array.isArray(row.leave_type) ? row.leave_type[0] : row.leave_type;
      const code = lt?.code ?? 'UNKNOWN';
      const name = lt?.name ?? 'Unknown';
      const bucket = map.get(code) ?? {
        leave_code: code,
        leave_name: name,
        total_requests: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
        cancelled: 0,
        paid_days: 0,
        unpaid_days: 0,
      };

      bucket.total_requests += 1;
      if (row.status === 'Approved') {
        bucket.approved += 1;
        bucket.paid_days += Number(row.paid_days ?? 0);
        bucket.unpaid_days += Number(row.unpaid_days ?? 0);
      } else if (row.status === 'Pending') bucket.pending += 1;
      else if (row.status === 'Rejected') bucket.rejected += 1;
      else if (row.status === 'Cancelled') bucket.cancelled += 1;

      map.set(code, bucket);
    }

    return Array.from(map.values());
  }

  // 3. Applicant Pipeline report (HR)
  async getApplicantPipelineReport(client: AppSupabaseClient) {
    const { data, error } = await client
      .from('applicants')
      .select('status, position:positions(title, department:departments(name))');

    if (error) throw mapSupabaseError(error, 'Failed to generate applicant pipeline report');

    const map = new Map<
      string,
      {
        department: string;
        position: string;
        New: number;
        Screening: number;
        Interview: number;
        Hired: number;
        Rejected: number;
        Converted: number;
        total: number;
      }
    >();

    for (const row of data ?? []) {
      const pos = Array.isArray(row.position) ? row.position[0] : row.position;
      const dept = pos ? (Array.isArray(pos.department) ? pos.department[0] : pos.department) : null;
      const deptName = dept?.name ?? 'Unassigned';
      const posTitle = pos?.title ?? 'Unknown Position';
      const key = `${deptName}::${posTitle}`;

      const bucket = map.get(key) ?? {
        department: deptName,
        position: posTitle,
        New: 0,
        Screening: 0,
        Interview: 0,
        Hired: 0,
        Rejected: 0,
        Converted: 0,
        total: 0,
      };

      const st = row.status as keyof typeof bucket;
      if (typeof bucket[st] === 'number') {
        (bucket[st] as number) += 1;
      }
      bucket.total += 1;
      map.set(key, bucket);
    }

    return Array.from(map.values());
  }

  // 4. Employee Movement report (HR, Supervisor)
  async getEmployeeMovementReport(client: AppSupabaseClient, year: number) {
    const { data, error } = await client
      .from('employment_history')
      .select('change_type, effective_date, reason, from_value, to_value, employee:employees(employee_no, full_name)')
      .gte('effective_date', `${year}-01-01`)
      .lte('effective_date', `${year}-12-31`)
      .order('effective_date', { ascending: false });

    if (error) throw mapSupabaseError(error, 'Failed to generate employee movement report');

    return (data ?? []).map((row) => {
      const emp = Array.isArray(row.employee) ? row.employee[0] : row.employee;
      return {
        employee_no: emp?.employee_no ?? '',
        employee_name: emp?.full_name ?? '',
        change_type: row.change_type,
        effective_date: row.effective_date,
        reason: row.reason,
        from_value: row.from_value,
        to_value: row.to_value,
      };
    });
  }

  // 5. Leave Balance report (HR)
  async getLeaveBalanceReport(client: AppSupabaseClient, year: number) {
    const { data, error } = await client
      .from('leave_balances')
      .select(
        'year, entitled, adjusted, used, remaining, employee:employees(employee_no, full_name, department:departments(name)), leave_type:leave_types(code, name)'
      )
      .eq('year', year);

    if (error) throw mapSupabaseError(error, 'Failed to generate leave balance report');

    return (data ?? []).map((row) => {
      const emp = Array.isArray(row.employee) ? row.employee[0] : row.employee;
      const dept = emp ? (Array.isArray(emp.department) ? emp.department[0] : emp.department) : null;
      const lt = Array.isArray(row.leave_type) ? row.leave_type[0] : row.leave_type;
      return {
        employee_no: emp?.employee_no ?? '',
        employee_name: emp?.full_name ?? '',
        department: dept?.name ?? '',
        leave_code: lt?.code ?? '',
        leave_name: lt?.name ?? '',
        year: row.year,
        entitled: Number(row.entitled),
        adjusted: Number(row.adjusted),
        used: Number(row.used),
        remaining: Number(row.remaining),
      };
    });
  }

  // 6. Who Is On Leave report (Approved leave only — ready for Phase 2 Attendance API)
  async getWhoIsOnLeaveReport(
    client: AppSupabaseClient,
    startDate: string,
    endDate: string,
    departmentId?: string
  ) {
    const { data, error } = await client
      .from('leave_requests')
      .select(
        'request_no, start_date, end_date, is_half_day, half_day_period, days, employee:employees(id, employee_no, full_name, department_id, department:departments(code, name)), leave_type:leave_types(code, name)'
      )
      .eq('status', 'Approved')
      .lte('start_date', endDate)
      .gte('end_date', startDate)
      .order('start_date', { ascending: true });

    if (error) throw mapSupabaseError(error, 'Failed to generate who-is-on-leave report');

    return (data ?? [])
      .filter((row) => {
        if (!departmentId) return true;
        const emp = Array.isArray(row.employee) ? row.employee[0] : row.employee;
        return emp?.department_id === departmentId;
      })
      .map((row) => {
        const emp = Array.isArray(row.employee) ? row.employee[0] : row.employee;
        const dept = emp ? (Array.isArray(emp.department) ? emp.department[0] : emp.department) : null;
        const lt = Array.isArray(row.leave_type) ? row.leave_type[0] : row.leave_type;
        return {
          request_no: row.request_no,
          employee_id: emp?.id ?? '',
          employee_no: emp?.employee_no ?? '',
          employee_name: emp?.full_name ?? '',
          department: dept?.name ?? '',
          leave_type: lt?.code ?? '',
          start_date: row.start_date,
          end_date: row.end_date,
          is_half_day: row.is_half_day,
          half_day_period: row.half_day_period ?? '',
          days: Number(row.days),
        };
      });
  }

  // 7. Employee Masterlist report (HR)
  async getEmployeeMasterlistReport(client: AppSupabaseClient, departmentId?: string) {
    let query = client
      .from('employees')
      .select(
        'employee_no, full_name, email, phone, hire_date, start_date, status, department:departments(code, name), position:positions(title), employment_type:employment_types(name), supervisor:employees!employees_supervisor_id_fkey(employee_no, full_name)'
      )
      .order('employee_no', { ascending: true });

    if (departmentId) query = query.eq('department_id', departmentId);

    const { data, error } = await query;
    if (error) throw mapSupabaseError(error, 'Failed to generate employee masterlist');

    return (data ?? []).map((emp) => {
      const dept = Array.isArray(emp.department) ? emp.department[0] : emp.department;
      const pos = Array.isArray(emp.position) ? emp.position[0] : emp.position;
      const et = Array.isArray(emp.employment_type) ? emp.employment_type[0] : emp.employment_type;
      const sup = Array.isArray(emp.supervisor) ? emp.supervisor[0] : emp.supervisor;
      return {
        employee_no: emp.employee_no,
        full_name: emp.full_name,
        email: emp.email,
        phone: emp.phone ?? '',
        department: dept?.name ?? '',
        position: pos?.title ?? '',
        employment_type: et?.name ?? '',
        supervisor: sup?.full_name ?? '',
        hire_date: emp.hire_date,
        start_date: emp.start_date,
        status: emp.status,
      };
    });
  }

  // 8. Turnover Rate report (monthly separations / average active headcount for that month)
  async getTurnoverRateReport(client: AppSupabaseClient, year: number) {
    const [employeesRes, historyRes] = await Promise.all([
      client.from('employees').select('id, hire_date, status'),
      client
        .from('employment_history')
        .select('employee_id, effective_date, to_value')
        .eq('change_type', 'StatusChange')
        .lte('effective_date', `${year}-12-31`),
    ]);

    if (employeesRes.error) throw mapSupabaseError(employeesRes.error);
    if (historyRes.error) throw mapSupabaseError(historyRes.error);

    const employees = employeesRes.data ?? [];
    const separationDateByEmployee = new Map<string, string>();
    const monthlySeparations = Array<number>(12).fill(0);

    for (const row of historyRes.data ?? []) {
      const toVal = row.to_value as { status?: string } | null;
      if (toVal?.status && SEPARATED_EMPLOYMENT_STATUSES.includes(toVal.status as never)) {
        const existing = separationDateByEmployee.get(row.employee_id);
        if (!existing || row.effective_date > existing) {
          separationDateByEmployee.set(row.employee_id, row.effective_date);
        }
        if (row.effective_date.startsWith(`${year}-`)) {
          const mIdx = Number(row.effective_date.slice(5, 7)) - 1;
          if (mIdx >= 0 && mIdx < 12) {
            monthlySeparations[mIdx] += 1;
          }
        }
      }
    }

    return Array.from({ length: 12 }, (_, idx) => {
      const monthStart = formatIsoDate(new Date(Date.UTC(year, idx, 1)));
      const monthEnd = formatIsoDate(new Date(Date.UTC(year, idx + 1, 0)));

      let headcountStart = 0;
      let headcountEnd = 0;

      for (const emp of employees) {
        const sepDate = separationDateByEmployee.get(emp.id);
        const isSeparatedWithoutHistory =
          !sepDate && SEPARATED_EMPLOYMENT_STATUSES.includes(emp.status as never);

        if (emp.hire_date <= monthStart && !isSeparatedWithoutHistory && (!sepDate || sepDate >= monthStart)) {
          headcountStart += 1;
        }
        if (emp.hire_date <= monthEnd && !isSeparatedWithoutHistory && (!sepDate || sepDate > monthEnd)) {
          headcountEnd += 1;
        }
      }

      const avgHeadcount = Number(((headcountStart + headcountEnd) / 2).toFixed(2));
      const separations = monthlySeparations[idx];
      const rate = avgHeadcount > 0 ? Number(((separations / avgHeadcount) * 100).toFixed(2)) : 0;

      return {
        month: `${year}-${String(idx + 1).padStart(2, '0')}`,
        separations,
        average_headcount: avgHeadcount,
        turnover_rate_percent: rate,
      };
    });
  }

  // 9. Probation Due report (Probationary employees reaching 6 months)
  async getProbationDueReport(client: AppSupabaseClient, withinDays = 30) {
    const { data, error } = await client
      .from('employees')
      .select(
        'id, employee_no, full_name, hire_date, status, department:departments(name), position:positions(title), employment_type:employment_types(name)'
      )
      .eq('status', 'Active');

    if (error) throw mapSupabaseError(error, 'Failed to generate probation due report');

    const today = new Date();
    const cutoff = new Date(today.getTime());
    cutoff.setUTCDate(cutoff.getUTCDate() + withinDays);
    const cutoffIso = formatIsoDate(cutoff);

    return (data ?? [])
      .filter((emp) => {
        const et = Array.isArray(emp.employment_type) ? emp.employment_type[0] : emp.employment_type;
        return et?.name?.toLowerCase() === 'probationary';
      })
      .map((emp) => {
        const dept = Array.isArray(emp.department) ? emp.department[0] : emp.department;
        const pos = Array.isArray(emp.position) ? emp.position[0] : emp.position;
        const probationDueDate = getProbationDueDate(emp.hire_date);
        return {
          employee_no: emp.employee_no,
          full_name: emp.full_name,
          department: dept?.name ?? '',
          position: pos?.title ?? '',
          hire_date: emp.hire_date,
          probation_due_date: probationDueDate,
        };
      })
      .filter((row) => row.probation_due_date <= cutoffIso)
      .sort((a, b) => a.probation_due_date.localeCompare(b.probation_due_date));
  }

  serializeCsv(rows: Record<string, unknown>[]): string {
    return toCsv(rows);
  }
}

export const reportService = new ReportService();
