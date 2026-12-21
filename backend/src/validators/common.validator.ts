import { z } from 'zod';
import { parseIsoDate } from '../helpers';

/**
 * Strict ISO calendar date validator (`YYYY-MM-DD`) that rejects impossible dates
 * such as `2026-02-31` or `2026-13-01`.
 */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine(
    (value) => {
      try {
        parseIsoDate(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Invalid calendar date' }
  );

export const booleanQuerySchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');
