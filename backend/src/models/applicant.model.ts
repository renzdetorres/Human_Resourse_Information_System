import { ApplicantStatus } from '../config/constants';
import { ApplicantConversionRow, ApplicantRow } from '../types';

export interface ApplicantWithRelations extends ApplicantRow {
  position?: {
    id: string;
    title: string;
    department_id: string;
    department?: {
      id: string;
      code: string;
      name: string;
    };
  };
  conversion?: ApplicantConversionRow | null;
}

export interface CreateApplicantInput {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  position_applied_id: string;
  notes?: string | null;
}

export interface UpdateApplicantInput {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string | null;
  position_applied_id?: string;
  status?: ApplicantStatus;
  notes?: string | null;
}

export interface ConvertApplicantInput {
  department_id: string;
  position_id: string;
  employment_type_id: string;
  supervisor_id?: string | null;
  hire_date: string;
  start_date: string;
  clearance_confirmed: boolean;
  remarks?: string | null;
}

export interface ApplicantFilter {
  status?: ApplicantStatus;
  position_applied_id?: string;
  search?: string;
  page?: number;
  limit?: number;
}
