import { NextFunction, Response } from 'express';
import { RoleName } from '../config/constants';
import { createUserSupabaseClient, supabaseAdmin } from '../config/supabase';
import { AuthenticatedRequest } from '../types';
import { ForbiddenError, UnauthorizedError } from '../utils';

interface UserRoleJoinRow {
  id: string;
  email: string;
  display_name: string;
  role_id: number;
  employee_id: string | null;
  is_active: boolean;
  role: { name: RoleName } | { name: RoleName }[] | null;
}

/**
 * Extracts and verifies a Supabase Bearer JWT, resolves the HRIS role & employee link
 * from `public.users`, and attaches both `req.user` and a JWT-scoped `req.supabase` client.
 */
export async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Access token is empty');
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !authData.user) {
      throw new UnauthorizedError('Invalid or expired access token');
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('users')
      .select('id, email, display_name, role_id, employee_id, is_active, role:roles(name)')
      .eq('id', authData.user.id)
      .single<UserRoleJoinRow>();

    if (profileError || !profile) {
      throw new UnauthorizedError('User account is not provisioned in HRIS');
    }

    if (!profile.is_active) {
      throw new ForbiddenError('User account is deactivated');
    }

    const roleName = Array.isArray(profile.role)
      ? profile.role[0]?.name
      : profile.role?.name;

    if (!roleName) {
      throw new ForbiddenError('User role is not configured');
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      displayName: profile.display_name,
      role: roleName,
      roleId: profile.role_id,
      employeeId: profile.employee_id,
      accessToken: token,
    };

    req.supabase = createUserSupabaseClient(token);
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Role-Based Access Control guard enforcing PLAN.md roles (`hr_admin`, `supervisor`, `employee`).
 */
export function authorize(...allowedRoles: RoleName[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new ForbiddenError(
          `Access denied. Required role: ${allowedRoles.join(' or ')}`
        )
      );
      return;
    }

    next();
  };
}
