import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './environment';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppSupabaseClient = SupabaseClient<any, 'public', any>;

/**
 * Public/Anon Supabase client — used for user authentication flows (signIn, refresh)
 * and operations bound by Row Level Security.
 */
export const supabaseAnon: AppSupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Admin/Service-Role Supabase client — backend-only, NEVER expose to frontend.
 * Used for privileged server-side tasks (e.g. HR Admin creating auth accounts
 * or validating JWT tokens).
 */
export const supabaseAdmin: AppSupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Creates a request-scoped Supabase client carrying the authenticated user's JWT
 * so PostgreSQL Row Level Security (RLS) and `auth.uid()` inside audit triggers
 * and RPC functions execute under the real user's identity.
 */
export function createUserSupabaseClient(accessToken: string): AppSupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
