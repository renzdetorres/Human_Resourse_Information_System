import { z } from 'zod';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const reportFormatQuerySchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
  year: z.coerce.number().int().min(2000).max(2999).optional(),
  department_id: z.string().uuid().optional(),
  start_date: isoDate.optional(),
  end_date: isoDate.optional(),
  within_days: z.coerce.number().int().positive().max(365).default(30),
});

export const auditQuerySchema = z.object({
  actor_id: z.string().uuid().optional(),
  table_name: z.string().trim().max(80).optional(),
  action: z.enum(['INSERT', 'UPDATE', 'DELETE']).optional(),
  from_date: isoDate.optional(),
  to_date: isoDate.optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(200).default(50),
});
