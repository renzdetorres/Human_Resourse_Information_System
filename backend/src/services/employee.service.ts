import { HistoryChangeType } from '../config/constants';
import { AppSupabaseClient } from '../config/supabase';
import { toCsv, validateEmploymentStatusChange } from '../helpers';
import {
  ChangeAssignmentInput,
  ChangeEmploymentStatusInput,
  CreateDirectHireInput,
  EmployeeFilter,
  EmployeeWithRelations,
  EmploymentHistoryEntry,
  UpdateEmployeeInput,
} from '../models';
import { AuthenticatedUser, EmployeeRow } from '../types';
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
      const term = `%${filter.search}%`;
      query = query.or(
        `full_name.ilike.${term},email.ilike.${term},employee_no.ilike.${term}`
      );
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
    employeeId: string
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

    return data as EmployeeWithRelations;
  }

  async createDirectHire(
    client: AppSupabaseClient,
    input: CreateDirectHireInput,
    actor: AuthenticatedUser
  ): Promise<EmployeeWithRelations> {
    const hireYear = Number(input.hire_date.slice(0, 4));
    const { data: employeeNo, error: seqErr } = await client.rpc('next_sequence_id', {
      p_prefix: 'EMP',
      p_year: hireYear,
    });

    if (seqErr || !employeeNo) {
      throw seqErr
        ? mapSupabaseError(seqErr, 'Failed to generate employee ID')
        : new BadRequestError('Failed to generate employee ID');
    }

    const { data: created, error: insertErr } = await client
      .from('employees')
      .insert({
        employee_no: employeeNo,
        first_name: input.first_name,
        last_name: input.last_name,
        email: input.email,
        phone: input.phone ?? null,
        department_id: input.department_id,
        position_id: input.position_id,
        employment_type_id: input.employment_type_id,
        supervisor_id: input.supervisor_id ?? null,
        hire_date: input.hire_date,
        start_date: input.start_date,
        status: 'Active',
        birth_date: input.birth_date ?? null,
        address: input.address ?? null,
        civil_status: input.civil_status ?? null,
      })
      .select(EMPLOYEE_SELECT)
      .single();

    if (insertErr || !created) {
      throw insertErr
        ? mapSupabaseError(insertErr, 'Failed to create employee')
        : new BadRequestError('Failed to create employee');
    }

    // Record initial Hire event in employment_history
    await client.from('employment_history').insert({
      employee_id: created.id,
      change_type: 'Hire',
      from_value: null,
      to_value: {
        employee_no: created.employee_no,
        department_id: created.department_id,
        position_id: created.position_id,
        employment_type_id: created.employment_type_id,
        supervisor_id: created.supervisor_id,
        status: 'Active',
      },
      reason: input.remarks || 'Direct hire',
      effective_date: input.start_date,
      changed_by: actor.id,
    });

    // Grant default yearly leave credits for active paid leave types
    const { data: leaveTypes } = await client
      .from('leave_types')
      .select('id, code, default_credits')
      .eq('is_active', true)
      .gt('default_credits', 0);

    for (const lt of leaveTypes ?? []) {
      await client.rpc('adjust_leave_balance', {
        p_employee_id: created.id,
        p_leave_type_id: lt.id,
        p_year: hireYear,
        p_amount: lt.default_credits,
        p_reason: `Initial yearly leave grant on direct hire (${lt.code})`,
        p_txn_type: 'Grant',
        p_actor_id: actor.id,
      });
    }

    return created as EmployeeWithRelations;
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

  async changeAssignment(
    client: AppSupabaseClient,
    employeeId: string,
    input: ChangeAssignmentInput,
    actor: AuthenticatedUser
  ): Promise<EmployeeWithRelations> {
    const current = await this.getEmployeeById(client, employeeId);

    const patch: Record<string, unknown> = {};
    const fromValue: Record<string, unknown> = {};
    const toValue: Record<string, unknown> = {};
    const changedFields: string[] = [];

    if (input.department_id !== undefined && input.department_id !== current.department_id) {
      patch.department_id = input.department_id;
      fromValue.department_id = current.department_id;
      toValue.department_id = input.department_id;
      changedFields.push('department');
    }
    if (input.position_id !== undefined && input.position_id !== current.position_id) {
      patch.position_id = input.position_id;
      fromValue.position_id = current.position_id;
      toValue.position_id = input.position_id;
      changedFields.push('position');
    }
    if (
      input.employment_type_id !== undefined &&
      input.employment_type_id !== current.employment_type_id
    ) {
      patch.employment_type_id = input.employment_type_id;
      fromValue.employment_type_id = current.employment_type_id;
      toValue.employment_type_id = input.employment_type_id;
      changedFields.push('employment_type');
    }
    if (input.supervisor_id !== undefined && input.supervisor_id !== current.supervisor_id) {
      if (input.supervisor_id === employeeId) {
        throw new BadRequestError('An employee cannot be their own supervisor');
      }
      patch.supervisor_id = input.supervisor_id;
      fromValue.supervisor_id = current.supervisor_id;
      toValue.supervisor_id = input.supervisor_id;
      changedFields.push('supervisor');
    }

    if (changedFields.length === 0) {
      throw new BadRequestError('No assignment changes detected');
    }

    let changeType: HistoryChangeType = 'AssignmentChange';
    if (changedFields.length === 1) {
      const only = changedFields[0];
      if (only === 'department') changeType = 'DepartmentTransfer';
      else if (only === 'position') changeType = 'PositionChange';
      else if (only === 'employment_type') changeType = 'EmploymentTypeChange';
      else if (only === 'supervisor') changeType = 'SupervisorChange';
    }

    const { data: updated, error: updateErr } = await client
      .from('employees')
      .update(patch)
      .eq('id', employeeId)
      .select(EMPLOYEE_SELECT)
      .single();

    if (updateErr || !updated) {
      throw updateErr
        ? mapSupabaseError(updateErr, 'Failed to update employee assignment')
        : new BadRequestError('Failed to update employee assignment');
    }

    const { error: historyErr } = await client.from('employment_history').insert({
      employee_id: employeeId,
      change_type: changeType,
      from_value: fromValue,
      to_value: toValue,
      reason: input.reason,
      effective_date: input.effective_date,
      changed_by: actor.id,
    });

    if (historyErr) {
      throw mapSupabaseError(historyErr, 'Failed to log employment assignment history');
    }

    return updated as EmployeeWithRelations;
  }

  /**
   * Calls the atomic PostgreSQL `change_employment_status` RPC.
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
      p_actor_id: actor.id,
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
    employeeId: string
  ): Promise<EmploymentHistoryEntry[]> {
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
