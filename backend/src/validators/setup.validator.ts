import { z } from 'zod';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const setupIdParamSchema = z.object({
  id: z.string().uuid('Invalid record ID'),
});

export const createDepartmentSchema = z.object({
  code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2).max(120),
});

export const updateDepartmentSchema = z
  .object({
    code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()).optional(),
    name: z.string().trim().min(2).max(120).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const createPositionSchema = z.object({
  department_id: z.string().uuid('Valid department_id is required'),
  title: z.string().trim().min(2).max(120),
});

export const updatePositionSchema = z
  .object({
    department_id: z.string().uuid().optional(),
    title: z.string().trim().min(2).max(120).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const createEmploymentTypeSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export const updateEmploymentTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const createLeaveTypeSchema = z.object({
  code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2).max(100),
  default_credits: z.coerce.number().min(0).max(365),
  is_paid: z.boolean().default(true),
});

export const updateLeaveTypeSchema = z
  .object({
    code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()).optional(),
    name: z.string().trim().min(2).max(100).optional(),
    default_credits: z.coerce.number().min(0).max(365).optional(),
    is_paid: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const createHolidaySchema = z.object({
  holiday_date: isoDate,
  name: z.string().trim().min(2).max(150),
});

export const updateHolidaySchema = z
  .object({
    holiday_date: isoDate.optional(),
    name: z.string().trim().min(2).max(150).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });
