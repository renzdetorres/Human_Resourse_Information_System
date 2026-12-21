import { ROLES } from '../config/constants';
import { AppSupabaseClient } from '../config/supabase';
import { sanitizeSearchTerm, toCsv, validateEmploymentStatusChange } from '../helpers';
import {
  ChangeAssignmentInput,
  ChangeEmploymentStatusInput,
  CreateDirectHireInput,
  EmployeeFilter,
  EmployeeWithRelations,
  EmploymentHistoryEntry,
  UpdateEmployeeInput,
} from '../models';
import { AuthenticatedUser, EmployeeRow, SupervisorSummary } from '../types';
import { BadRequestError, mapSupabaseError, NotFoundError } from '../utils';

const EMPLOYEE_SELECT =
  '*, department:departments(id, code, name), position:positions(id, title), employment_type:employment_types(id, name), supervisor:employees!employees_supervisor_id_fkey(id, employee_no, full_name), applicant:applicants!employees_applicant_id_fkey(id, applicant_no)';

export class EmployeeService {
  async listEmployees(
    client: AppSupabaseClient,
    filter: EmployeeFilter
  ): Promise<{ items: EmployeeWithRelations[]; total: number; page: number; limit: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('employees')
      .select(EMPLOYEE_SELECT, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filter.department_id) query = query.eq('department_id', filter.department_id);
    if (filter.status) query = query.eq('status', filter.status);
    if (filter.employment_type_id) query = query.eq('employment_type_id', filter.employment_type_id);
    if (filter.supervisor_id) query = query.eq('supervisor_id', filter.supervisor_id);
    if (filter.search) {
      const cleaned = sanitizeSearchTerm(filter.search);
      if (cleaned) {
        const term = `%${cleaned}%`;
        query = query.or(
          `full_name.ilike.${term},email.ilike.${term},employee_no.ilike.${term}`
        );
      }
    }

    const { data, error, count } = await query;
    if (error) {
      throw mapSupabaseError(error, 'Failed to list employees');
    }

    return {
      items: (data ?? []) as EmployeeWithRelations[],
      total: count ?? 0,
      page,
      limit,
    };
  }

  async exportEmployeesCsv(
    client: AppSupabaseClient,
    filter: Omit<EmployeeFilter, 'page' | 'limit'>
  ): Promise<string> {
    const { items } = await this.listEmployees(client, { ...filter, page: 1, limit: 1000 });
    const rows = items.map((emp) => ({
      employee_no: emp.employee_no,
      full_name: emp.full_name,
      email: emp.email,
      department: emp.department?.name ?? '',
      position: emp.position?.title ?? '',
      employment_type: emp.employment_type?.name ?? '',
      supervisor: emp.supervisor?.full_name ?? '',
      hire_date: emp.hire_date,
      start_date: emp.start_date,
      status: emp.status,
      applicant_no: emp.applicant?.applicant_no ?? '',
    }));

    return toCsv(rows, [
      { key: 'employee_no', header: 'Employee ID' },
      { key: 'full_name', header: 'Full Name' },
      { key: 'email', header: 'Email' },
      { key: 'department', header: 'Department' },
      { key: 'position', header: 'Position' },
      { key: 'employment_type', header: 'Employment Type' },
      { key: 'supervisor', header: 'Supervisor' },
      { key: 'hire_date', header: 'Hire Date' },
      { key: 'start_date', header: 'Start Date' },
      { key: 'status', header: 'Status' },
      { key: 'applicant_no', header: 'Applicant ID' },
    ]);
  }

  async getEmployeeById(
    client: AppSupabaseClient,
    employeeId: string,
    actor?: AuthenticatedUser
  ): Promise<EmployeeWithRelations> {
    const { data, error } = await client
      .from('employees')
      .select(EMPLOYEE_SELECT)
      .eq('id', employeeId)
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Employee not found')
        : new NotFoundError('Employee not found');
    }

    const employee = data as EmployeeWithRelations;

    // Employees cannot read their supervisor's full row due to RLS; enrich via safe get_my_supervisor() RPC
    if (
      actor?.employeeId === employee.id &&
      employee.supervisor_id &&
      !employee.supervisor
    ) {
      const supSummary = await this.getMySupervisor(client);
      if (supSummary) {
        employee.supervisor = {
          id: supSummary.id,
          employee_no: supSummary.employee_no,
          full_name: supSummary.full_name,
        };
        employee.supervisor_summary = supSummary;
      }
    }

    return employee;
  }

  async getMyProfile(
    client: AppSupabaseClient,
    actor: AuthenticatedUser
  ): Promise<EmployeeWithRelations> {
    if (!actor.employeeId) {
      throw new NotFoundError('No employee profile is linked to your account');
    }
    return this.getEmployeeById(client, actor.employeeId, actor);
  }

  /**
   * Calls the hardened `get_my_supervisor` RPC to safely retrieve non-PII supervisor details.
   */
  async getMySupervisor(client: AppSupabaseClient): Promise<SupervisorSummary | null> {
    const { data, error } = await client.rpc('get_my_supervisor');
    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch supervisor details');
    }

    const rows = (Array.isArray(data) ? data : data ? [data] : []) as SupervisorSummary[];
    return rows[0] ?? null;
  }

  /**
   * Calls the atomic PostgreSQL `create_direct_hire` RPC:
   * validates HR Admin role & dept/position, generates EMP-YYYY-NNNNN, inserts employee,
   * writes initial `Hire` employment_history, and grants default yearly leave credits.
   */
  async createDirectHire(
    client: AppSupabaseClient,
    input: CreateDirectHireInput
  ): Promise<EmployeeWithRelations> {
    const { data: created, error } = await client.rpc('create_direct_hire', {
      p_first_name: input.first_name,
      p_last_name: input.last_name,
      p_email: input.email,
      p_department_id: input.department_id,
      p_position_id: input.position_id,
      p_employment_type_id: input.employment_type_id,
      p_hire_date: input.hire_date,
      p_start_date: input.start_date,
      p_phone: input.phone ?? null,
      p_supervisor_id: input.supervisor_id ?? null,
      p_birth_date: input.birth_date ?? null,
      p_address: input.address ?? null,
      p_civil_status: input.civil_status ?? null,
      p_remarks: input.remarks ?? null,
    });

    if (error || !created) {
      throw error
        ? mapSupabaseError(error, 'Failed to create direct hire employee')
        : new BadRequestError('Failed to create direct hire employee');
    }

    const row = created as EmployeeRow;
    try {
      return await this.getEmployeeById(client, row.id);
    } catch {
      return row as EmployeeWithRelations;
    }
  }

  async updateEmployee(
    client: AppSupabaseClient,
    employeeId: string,
    input: UpdateEmployeeInput
  ): Promise<EmployeeWithRelations> {
    const { data, error } = await client
      .from('employees')
      .update(input)
      .eq('id', employeeId)
      .select(EMPLOYEE_SELECT)
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to update employee')
        : new NotFoundError('Employee not found');
    }

    return data as EmployeeWithRelations;
  }

  /**
   * Calls the atomic PostgreSQL `change_employee_assignment` RPC (enforced by guard trigger & RLS).
   */
  async changeAssignment(
    client: AppSupabaseClient,
    employeeId: string,
    input: ChangeAssignmentInput
  ): Promise<EmployeeWithRelations> {
    if (input.supervisor_id && input.supervisor_id === employeeId) {
      throw new BadRequestError('An employee cannot be their own supervisor');
    }

    const clearSupervisor = input.supervisor_id === null;

    const { data, error } = await client.rpc('change_employee_assignment', {
      p_employee_id: employeeId,
      p_reason: input.reason,
      p_effective_date: input.effective_date,
      p_department_id: input.department_id ?? null,
      p_position_id: input.position_id ?? null,
      p_employment_type_id: input.employment_type_id ?? null,
      p_supervisor_id: clearSupervisor ? null : (input.supervisor_id ?? null),
      p_clear_supervisor: clearSupervisor,
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to update employee assignment')
        : new BadRequestError('Failed to update employee assignment');
    }

    const row = data as EmployeeRow;
    try {
      return await this.getEmployeeById(client, row.id);
    } catch {
      return row as EmployeeWithRelations;
    }
  }

  /**
   * Calls the atomic PostgreSQL `change_employment_status` RPC (caller resolved from auth.uid()).
   */
  async changeStatus(
    client: AppSupabaseClient,
    employeeId: string,
    input: ChangeEmploymentStatusInput,
    actor: AuthenticatedUser
  ): Promise<EmployeeRow> {
    const current = await this.getEmployeeById(client, employeeId);

    const check = validateEmploymentStatusChange({
      currentStatus: current.status,
      newStatus: input.status,
      reason: input.reason,
      effectiveDate: input.effective_date,
      actorRole: actor.role,
    });

    if (!check.valid) {
      throw new BadRequestError(check.reason);
    }

    const { data, error } = await client.rpc('change_employment_status', {
      p_employee_id: employeeId,
      p_new_status: input.status,
      p_reason: input.reason,
      p_effective_date: input.effective_date,
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to change employment status')
        : new BadRequestError('Failed to change employment status');
    }

    return data as EmployeeRow;
  }

  async getEmploymentHistory(
    client: AppSupabaseClient,
    employeeId: string,
    actor?: AuthenticatedUser
  ): Promise<EmploymentHistoryEntry[]> {
    // Ensure employee is accessible under RLS
    if (actor && actor.role === ROLES.EMPLOYEE && actor.employeeId !== employeeId) {
      throw new NotFoundError('Employee not found');
    }

    const { data, error } = await client
      .from('employment_history')
      .select('*')
      .eq('employee_id', employeeId)
      .order('effective_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch employment history');
    }

    return (data ?? []) as EmploymentHistoryEntry[];
  }
}

export const employeeService = new EmployeeService();
