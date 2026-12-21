import { z } from 'zod';
import { booleanQuerySchema, isoDateSchema } from './common.validator';

export const setupIdParamSchema = z.object({
  id: z.string().uuid('Invalid record ID'),
});

export const listSetupQuerySchema = z.object({
  include_inactive: booleanQuerySchema.default(false),
});

export const listPositionsQuerySchema = z.object({
  department_id: z.string().uuid('Invalid department ID').optional(),
  include_inactive: booleanQuerySchema.default(false),
});

export const listHolidaysQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2999).optional(),
  include_inactive: booleanQuerySchema.default(false),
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

export const createLeaveTypeSchema = z
  .object({
    code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
    name: z.string().trim().min(2).max(100),
    default_credits: z.coerce.number().min(0).max(365),
    is_paid: z.boolean().default(true),
  })
  .refine((data) => data.is_paid || data.default_credits === 0, {
    message: 'Unpaid leave types must have default_credits set to 0',
    path: ['default_credits'],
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
  })
  .refine(
    (data) => data.is_paid !== false || data.default_credits === undefined || data.default_credits === 0,
    {
      message: 'Unpaid leave types must have default_credits set to 0',
      path: ['default_credits'],
    }
  );

export const createHolidaySchema = z.object({
  holiday_date: isoDateSchema,
  name: z.string().trim().min(2).max(150),
});

export const updateHolidaySchema = z
  .object({
    holiday_date: isoDateSchema.optional(),
    name: z.string().trim().min(2).max(150).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });
