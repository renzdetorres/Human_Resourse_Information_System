import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const PLACEHOLDER_KEYS = new Set([
  'local-anon-key-placeholder',
  'local-service-role-key-placeholder',
  'your-supabase-anon-key',
  'your-supabase-service-role-key',
]);

export function parseEnvironment(rawEnv: NodeJS.ProcessEnv) {
  const environmentSchema = z
    .object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      PORT: z.coerce.number().int().positive().default(4000),
      API_PREFIX: z.string().default('/api/v1'),
      CORS_ORIGIN: z.string().default('http://localhost:5173'),
      LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
      SUPABASE_URL: z.string().url().default('http://127.0.0.1:54321'),
      SUPABASE_ANON_KEY: z.string().min(1).default('local-anon-key-placeholder'),
      SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).default('local-service-role-key-placeholder'),
    })
    .superRefine((data, ctx) => {
      if (data.NODE_ENV === 'production') {
        if (
          data.SUPABASE_URL.includes('127.0.0.1') ||
          data.SUPABASE_URL.includes('localhost') ||
          data.SUPABASE_URL.includes('your-project-ref')
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SUPABASE_URL'],
            message: 'Production SUPABASE_URL must point to a real Supabase project',
          });
        }
        if (PLACEHOLDER_KEYS.has(data.SUPABASE_ANON_KEY)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SUPABASE_ANON_KEY'],
            message: 'Production SUPABASE_ANON_KEY cannot use a placeholder value',
          });
        }
        if (PLACEHOLDER_KEYS.has(data.SUPABASE_SERVICE_ROLE_KEY)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SUPABASE_SERVICE_ROLE_KEY'],
            message: 'Production SUPABASE_SERVICE_ROLE_KEY cannot use a placeholder value',
          });
        }
      }
    });

  const parsed = environmentSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return parsed.data;
}

export const env = parseEnvironment(process.env);
export type Environment = typeof env;
