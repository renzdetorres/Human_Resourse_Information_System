import { EmploymentStatus } from '../config/constants';
import { EmployeeRow, EmploymentHistoryRow, SupervisorSummary } from '../types';

export interface EmployeeWithRelations extends EmployeeRow {
  department?: { id: string; code: string; name: string };
  position?: { id: string; title: string };
  employment_type?: { id: string; name: string };
  supervisor?: { id: string; employee_no: string; full_name: string } | null;
  supervisor_summary?: SupervisorSummary | null;
  applicant?: { id: string; applicant_no: string } | null;
}

export interface CreateDirectHireInput {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  department_id: string;
  position_id: string;
  employment_type_id: string;
  supervisor_id?: string | null;
  hire_date: string;
  start_date: string;
  birth_date?: string | null;
  address?: string | null;
  civil_status?: string | null;
  remarks?: string | null;
}

export interface UpdateEmployeeInput {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string | null;
  birth_date?: string | null;
  address?: string | null;
  civil_status?: string | null;
}

export interface ChangeAssignmentInput {
  department_id?: string;
  position_id?: string;
  employment_type_id?: string;
  supervisor_id?: string | null;
  reason: string;
  effective_date: string;
}

export interface ChangeEmploymentStatusInput {
  status: EmploymentStatus;
  reason: string;
  effective_date: string;
}

export interface EmployeeFilter {
  department_id?: string;
  status?: EmploymentStatus;
  employment_type_id?: string;
  supervisor_id?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export type EmploymentHistoryEntry = EmploymentHistoryRow;
