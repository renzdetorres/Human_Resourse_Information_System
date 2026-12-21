import { AppSupabaseClient } from '../config/supabase';
import {
  canTransitionApplicantStatus,
  sanitizeSearchTerm,
  validateApplicantConversion,
} from '../helpers';
import {
  ApplicantFilter,
  ApplicantWithRelations,
  ConvertApplicantInput,
  CreateApplicantInput,
  UpdateApplicantInput,
} from '../models';
import { ApplicantHistoryItem, AuthenticatedUser, EmployeeRow } from '../types';
import { BadRequestError, ConflictError, mapSupabaseError, NotFoundError } from '../utils';

export class ApplicantService {
  async listApplicants(
    client: AppSupabaseClient,
    filter: ApplicantFilter
  ): Promise<{ items: ApplicantWithRelations[]; total: number; page: number; limit: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('applicants')
      .select(
        '*, position:positions(id, title, department_id, department:departments(id, code, name)), conversion:applicant_conversions(*)',
        { count: 'exact' }
      )
      .order('applied_at', { ascending: false })
      .range(from, to);

    if (filter.status) {
      query = query.eq('status', filter.status);
    }
    if (filter.position_applied_id) {
      query = query.eq('position_applied_id', filter.position_applied_id);
    }
    if (filter.search) {
      const cleaned = sanitizeSearchTerm(filter.search);
      if (cleaned) {
        const term = `%${cleaned}%`;
        query = query.or(
          `full_name.ilike.${term},email.ilike.${term},applicant_no.ilike.${term}`
        );
      }
    }

    const { data, error, count } = await query;
    if (error) {
      throw mapSupabaseError(error, 'Failed to list applicants');
    }

    return {
      items: (data ?? []) as ApplicantWithRelations[],
      total: count ?? 0,
      page,
      limit,
    };
  }

  async getApplicantById(
    client: AppSupabaseClient,
    applicantId: string
  ): Promise<ApplicantWithRelations> {
    const { data, error } = await client
      .from('applicants')
      .select(
        '*, position:positions(id, title, department_id, department:departments(id, code, name)), conversion:applicant_conversions(*)'
      )
      .eq('id', applicantId)
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Applicant not found')
        : new NotFoundError('Applicant not found');
    }

    return data as ApplicantWithRelations;
  }

  async createApplicant(
    client: AppSupabaseClient,
    input: CreateApplicantInput,
    actor: AuthenticatedUser
  ): Promise<ApplicantWithRelations> {
    const { data, error } = await client
      .from('applicants')
      .insert({
        first_name: input.first_name,
        last_name: input.last_name,
        email: input.email,
        phone: input.phone ?? null,
        position_applied_id: input.position_applied_id,
        notes: input.notes ?? null,
        status: 'New',
        created_by: actor.id,
      })
      .select('*, position:positions(id, title, department_id, department:departments(id, code, name))')
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to create applicant')
        : new BadRequestError('Failed to create applicant');
    }

    return data as ApplicantWithRelations;
  }

  async updateApplicant(
    client: AppSupabaseClient,
    applicantId: string,
    input: UpdateApplicantInput
  ): Promise<ApplicantWithRelations> {
    const existing = await this.getApplicantById(client, applicantId);

    if (existing.status === 'Converted') {
      throw new ConflictError('Converted applicants cannot be modified');
    }

    if (input.status && input.status === 'Converted') {
      throw new BadRequestError(
        'Use the applicant conversion endpoint to convert a Hired applicant to an employee'
      );
    }

    if (input.status && !canTransitionApplicantStatus(existing.status, input.status)) {
      throw new BadRequestError(
        `Invalid applicant status transition from ${existing.status} to ${input.status}`
      );
    }

    const { data, error } = await client
      .from('applicants')
      .update(input)
      .eq('id', applicantId)
      .select('*, position:positions(id, title, department_id, department:departments(id, code, name))')
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to update applicant')
        : new BadRequestError('Failed to update applicant');
    }

    return data as ApplicantWithRelations;
  }

  /**
   * Executes the atomic PostgreSQL `convert_applicant` RPC (caller resolved from auth.uid()):
   * creates employee (`EMP-YYYY-NNNNN`), records conversion, updates applicant status to Converted,
   * writes employment history, and grants initial yearly leave credits.
   */
  async convertApplicant(
    client: AppSupabaseClient,
    applicantId: string,
    input: ConvertApplicantInput,
    actor: AuthenticatedUser
  ): Promise<EmployeeRow> {
    const existing = await this.getApplicantById(client, applicantId);

    const check = validateApplicantConversion({
      applicantStatus: existing.status,
      alreadyConverted: Boolean(existing.conversion),
      clearanceConfirmed: input.clearance_confirmed,
      actorRole: actor.role,
    });

    if (!check.valid) {
      if (existing.status === 'Converted' || existing.conversion) {
        throw new ConflictError(check.reason);
      }
      throw new BadRequestError(check.reason);
    }

    const { data, error } = await client.rpc('convert_applicant', {
      p_applicant_id: applicantId,
      p_department_id: input.department_id,
      p_position_id: input.position_id,
      p_employment_type_id: input.employment_type_id,
      p_hire_date: input.hire_date,
      p_start_date: input.start_date,
      p_supervisor_id: input.supervisor_id ?? null,
      p_clearance_confirmed: input.clearance_confirmed,
      p_remarks: input.remarks ?? null,
    });

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to convert applicant')
        : new BadRequestError('Failed to convert applicant');
    }

    return data as EmployeeRow;
  }

  /**
   * Calls the hardened `get_applicant_history` RPC (HR Admin only).
   */
  async getApplicantHistory(
    client: AppSupabaseClient,
    applicantId: string
  ): Promise<ApplicantHistoryItem[]> {
    // Ensure applicant exists before querying audit history
    await this.getApplicantById(client, applicantId);

    const { data, error } = await client.rpc('get_applicant_history', {
      p_applicant_id: applicantId,
    });

    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch applicant history');
    }

    return (data ?? []) as ApplicantHistoryItem[];
  }
}

export const applicantService = new ApplicantService();
