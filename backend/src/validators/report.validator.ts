import { z } from 'zod';
import { isoDateSchema } from './common.validator';

export const reportFormatQuerySchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
  year: z.coerce.number().int().min(2000).max(2999).optional(),
  department_id: z.string().uuid().optional(),
  start_date: isoDateSchema.optional(),
  end_date: isoDateSchema.optional(),
  within_days: z.coerce.number().int().positive().max(365).default(30),
});

export const auditQuerySchema = z.object({
  actor_id: z.string().uuid().optional(),
  table_name: z.string().trim().max(80).optional(),
  action: z.enum(['INSERT', 'UPDATE', 'DELETE']).optional(),
  from_date: isoDateSchema.optional(),
  to_date: isoDateSchema.optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(200).default(50),
});
