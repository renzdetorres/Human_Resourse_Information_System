import { Request } from 'express';
import { RoleName } from '../config/constants';
import { AppSupabaseClient } from '../config/supabase';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: RoleName;
  roleId: number;
  employeeId: string | null;
  accessToken: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  supabase?: AppSupabaseClient;
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
  search?: string;
}
