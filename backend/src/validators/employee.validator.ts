import { z } from 'zod';
import { EMPLOYMENT_STATUSES } from '../config/constants';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const employeeIdParamSchema = z.object({
  id: z.string().uuid('Invalid employee ID'),
});

export const createDirectHireSchema = z
  .object({
    first_name: z.string().trim().min(1, 'First name is required').max(100),
    last_name: z.string().trim().min(1, 'Last name is required').max(100),
    email: z.string().trim().email('Valid email is required'),
    phone: z.string().trim().max(30).nullable().optional(),
    department_id: z.string().uuid('Valid department_id is required'),
    position_id: z.string().uuid('Valid position_id is required'),
    employment_type_id: z.string().uuid('Valid employment_type_id is required'),
    supervisor_id: z.string().uuid('Invalid supervisor_id').nullable().optional(),
    hire_date: isoDate,
    start_date: isoDate,
    birth_date: isoDate.nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    civil_status: z.string().trim().max(50).nullable().optional(),
    remarks: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((data) => data.start_date >= data.hire_date, {
    message: 'Start date cannot be earlier than hire date',
    path: ['start_date'],
  });

export const updateEmployeeSchema = z
  .object({
    first_name: z.string().trim().min(1).max(100).optional(),
    last_name: z.string().trim().min(1).max(100).optional(),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    birth_date: isoDate.nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    civil_status: z.string().trim().max(50).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const changeAssignmentSchema = z
  .object({
    department_id: z.string().uuid().optional(),
    position_id: z.string().uuid().optional(),
    employment_type_id: z.string().uuid().optional(),
    supervisor_id: z.string().uuid().nullable().optional(),
    reason: z.string().trim().min(3, 'Reason is required').max(500),
    effective_date: isoDate,
  })
  .refine(
    (data) =>
      data.department_id !== undefined ||
      data.position_id !== undefined ||
      data.employment_type_id !== undefined ||
      data.supervisor_id !== undefined,
    { message: 'At least one assignment field (department, position, type, supervisor) must change' }
  );

export const changeEmploymentStatusSchema = z.object({
  status: z.enum(EMPLOYMENT_STATUSES),
  reason: z.string().trim().min(3, 'Reason is required for status change').max(500),
  effective_date: isoDate,
});

export const listEmployeesQuerySchema = z.object({
  department_id: z.string().uuid().optional(),
  status: z.enum(EMPLOYMENT_STATUSES).optional(),
  employment_type_id: z.string().uuid().optional(),
  supervisor_id: z.string().uuid().optional(),
  search: z.string().trim().max(100).optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
