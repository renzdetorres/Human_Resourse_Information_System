import { AppSupabaseClient } from '../config/supabase';
import {
  CreateDepartmentInput,
  CreateEmploymentTypeInput,
  CreateHolidayInput,
  CreateLeaveTypeInput,
  CreatePositionInput,
  Department,
  EmploymentStatusRef,
  EmploymentType,
  Holiday,
  LeaveType,
  Position,
  UpdateDepartmentInput,
  UpdateEmploymentTypeInput,
  UpdateHolidayInput,
  UpdateLeaveTypeInput,
  UpdatePositionInput,
} from '../models';
import { RoleRow } from '../types';
import { mapSupabaseError, NotFoundError } from '../utils';

/**
 * Manages reference & setup tables per PLAN.md:
 * Roles, Departments, Positions, Employment Types, Employment Statuses, Leave Types, Holidays.
 * Records are deactivated (is_active = false) instead of deleted to preserve historical integrity.
 */
export class SetupService {
  // --- Roles (Reference Table) ---
  async listRoles(client: AppSupabaseClient): Promise<RoleRow[]> {
    const { data, error } = await client
      .from('roles')
      .select('*')
      .order('id', { ascending: true });

    if (error) throw mapSupabaseError(error, 'Failed to list roles');
    return (data ?? []) as RoleRow[];
  }

  // --- Departments ---
  async listDepartments(client: AppSupabaseClient, includeInactive = false): Promise<Department[]> {
    let query = client.from('departments').select('*').order('name', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);

    const { data, error } = await query;
    if (error) throw mapSupabaseError(error, 'Failed to list departments');
    return (data ?? []) as Department[];
  }

  async createDepartment(client: AppSupabaseClient, input: CreateDepartmentInput): Promise<Department> {
    const { data, error } = await client
      .from('departments')
      .insert({ code: input.code, name: input.name, is_active: true })
      .select('*')
      .single();

    if (error || !data) throw mapSupabaseError(error ?? {}, 'Failed to create department');
    return data as Department;
  }

  async updateDepartment(
    client: AppSupabaseClient,
    id: string,
    input: UpdateDepartmentInput
  ): Promise<Department> {
    const { data, error } = await client
      .from('departments')
      .update(input)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw error ? mapSupabaseError(error, 'Failed to update department') : new NotFoundError('Department not found');
    }
    return data as Department;
  }

  // --- Positions ---
  async listPositions(
    client: AppSupabaseClient,
    departmentId?: string,
    includeInactive = false
  ): Promise<Position[]> {
    let query = client
      .from('positions')
      .select('*, department:departments(id, code, name)')
      .order('title', { ascending: true });

    if (departmentId) query = query.eq('department_id', departmentId);
    if (!includeInactive) query = query.eq('is_active', true);

    const { data, error } = await query;
    if (error) throw mapSupabaseError(error, 'Failed to list positions');
    return (data ?? []) as Position[];
  }

  async createPosition(client: AppSupabaseClient, input: CreatePositionInput): Promise<Position> {
    const { data, error } = await client
      .from('positions')
      .insert({ department_id: input.department_id, title: input.title, is_active: true })
      .select('*, department:departments(id, code, name)')
      .single();

    if (error || !data) throw mapSupabaseError(error ?? {}, 'Failed to create position');
    return data as Position;
  }

  async updatePosition(
    client: AppSupabaseClient,
    id: string,
    input: UpdatePositionInput
  ): Promise<Position> {
    const { data, error } = await client
      .from('positions')
      .update(input)
      .eq('id', id)
      .select('*, department:departments(id, code, name)')
      .single();

    if (error || !data) {
      throw error ? mapSupabaseError(error, 'Failed to update position') : new NotFoundError('Position not found');
    }
    return data as Position;
  }

  // --- Employment Types ---
  async listEmploymentTypes(
    client: AppSupabaseClient,
    includeInactive = false
  ): Promise<EmploymentType[]> {
    let query = client.from('employment_types').select('*').order('name', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);

    const { data, error } = await query;
    if (error) throw mapSupabaseError(error, 'Failed to list employment types');
    return (data ?? []) as EmploymentType[];
  }

  async createEmploymentType(
    client: AppSupabaseClient,
    input: CreateEmploymentTypeInput
  ): Promise<EmploymentType> {
    const { data, error } = await client
      .from('employment_types')
      .insert({ name: input.name, is_active: true })
      .select('*')
      .single();

    if (error || !data) throw mapSupabaseError(error ?? {}, 'Failed to create employment type');
    return data as EmploymentType;
  }

  async updateEmploymentType(
    client: AppSupabaseClient,
    id: string,
    input: UpdateEmploymentTypeInput
  ): Promise<EmploymentType> {
    const { data, error } = await client
      .from('employment_types')
      .update(input)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to update employment type')
        : new NotFoundError('Employment type not found');
    }
    return data as EmploymentType;
  }

  // --- Employment Statuses (Reference Table) ---
  async listEmploymentStatuses(client: AppSupabaseClient): Promise<EmploymentStatusRef[]> {
    const { data, error } = await client
      .from('employment_statuses')
      .select('*')
      .order('code', { ascending: true });

    if (error) throw mapSupabaseError(error, 'Failed to list employment statuses');
    return (data ?? []) as EmploymentStatusRef[];
  }

  // --- Leave Types ---
  async listLeaveTypes(client: AppSupabaseClient, includeInactive = false): Promise<LeaveType[]> {
    let query = client.from('leave_types').select('*').order('code', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);

    const { data, error } = await query;
    if (error) throw mapSupabaseError(error, 'Failed to list leave types');
    return (data ?? []) as LeaveType[];
  }

  async createLeaveType(client: AppSupabaseClient, input: CreateLeaveTypeInput): Promise<LeaveType> {
    const { data, error } = await client
      .from('leave_types')
      .insert({
        code: input.code,
        name: input.name,
        default_credits: input.default_credits,
        is_paid: input.is_paid,
        is_active: true,
      })
      .select('*')
      .single();

    if (error || !data) throw mapSupabaseError(error ?? {}, 'Failed to create leave type');
    return data as LeaveType;
  }

  async updateLeaveType(
    client: AppSupabaseClient,
    id: string,
    input: UpdateLeaveTypeInput
  ): Promise<LeaveType> {
    const { data, error } = await client
      .from('leave_types')
      .update(input)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw error ? mapSupabaseError(error, 'Failed to update leave type') : new NotFoundError('Leave type not found');
    }
    return data as LeaveType;
  }

  // --- Holidays ---
  async listHolidays(client: AppSupabaseClient, year?: number, includeInactive = false): Promise<Holiday[]> {
    let query = client.from('holidays').select('*').order('holiday_date', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);
    if (year) {
      query = query
        .gte('holiday_date', `${year}-01-01`)
        .lte('holiday_date', `${year}-12-31`);
    }

    const { data, error } = await query;
    if (error) throw mapSupabaseError(error, 'Failed to list holidays');
    return (data ?? []) as Holiday[];
  }

  async createHoliday(client: AppSupabaseClient, input: CreateHolidayInput): Promise<Holiday> {
    const { data, error } = await client
      .from('holidays')
      .insert({ holiday_date: input.holiday_date, name: input.name, is_active: true })
      .select('*')
      .single();

    if (error || !data) throw mapSupabaseError(error ?? {}, 'Failed to create holiday');
    return data as Holiday;
  }

  async updateHoliday(
    client: AppSupabaseClient,
    id: string,
    input: UpdateHolidayInput
  ): Promise<Holiday> {
    const { data, error } = await client
      .from('holidays')
      .update(input)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw error ? mapSupabaseError(error, 'Failed to update holiday') : new NotFoundError('Holiday not found');
    }
    return data as Holiday;
  }
}

export const setupService = new SetupService();
