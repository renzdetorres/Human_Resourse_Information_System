import { z } from 'zod';
import { ROLES } from '../config/constants';
import { booleanQuerySchema } from './common.validator';

const roleEnum = z.enum([ROLES.HR_ADMIN, ROLES.SUPERVISOR, ROLES.EMPLOYEE]);

export const userIdParamSchema = z.object({
  id: z.string().uuid('Invalid user ID'),
});

export const listUsersQuerySchema = z.object({
  role: roleEnum.optional(),
  is_active: booleanQuerySchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

export const createUserSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  display_name: z.string().trim().min(2, 'Display name is required').max(120),
  role: roleEnum,
  employee_id: z.string().uuid('Invalid employee ID').nullable().optional(),
});

export const updateUserSchema = z
  .object({
    display_name: z.string().trim().min(2).max(120).optional(),
    role: roleEnum.optional(),
    employee_id: z.string().uuid('Invalid employee ID').nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const resetUserPasswordSchema = z.object({
  new_password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
});
