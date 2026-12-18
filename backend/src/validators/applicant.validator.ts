import { z } from 'zod';
import { APPLICANT_STATUSES } from '../config/constants';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const applicantIdParamSchema = z.object({
  id: z.string().uuid('Invalid applicant ID'),
});

export const createApplicantSchema = z.object({
  first_name: z.string().trim().min(1, 'First name is required').max(100),
  last_name: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().max(30).nullable().optional(),
  position_applied_id: z.string().uuid('Valid position_applied_id is required'),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const updateApplicantSchema = z
  .object({
    first_name: z.string().trim().min(1).max(100).optional(),
    last_name: z.string().trim().min(1).max(100).optional(),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    position_applied_id: z.string().uuid().optional(),
    status: z.enum(APPLICANT_STATUSES).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const convertApplicantSchema = z
  .object({
    department_id: z.string().uuid('Valid department_id is required'),
    position_id: z.string().uuid('Valid position_id is required'),
    employment_type_id: z.string().uuid('Valid employment_type_id is required'),
    supervisor_id: z.string().uuid('Invalid supervisor_id').nullable().optional(),
    hire_date: isoDate,
    start_date: isoDate,
    clearance_confirmed: z.boolean().refine((v) => v === true, {
      message: 'Clearance confirmation is required before converting an applicant',
    }),
    remarks: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((data) => data.start_date >= data.hire_date, {
    message: 'Start date cannot be earlier than hire date',
    path: ['start_date'],
  });

export const listApplicantsQuerySchema = z.object({
  status: z.enum(APPLICANT_STATUSES).optional(),
  position_applied_id: z.string().uuid().optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
