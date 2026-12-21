import { RoleName } from '../config/constants';
import { RoleRow, UserRow } from '../types';

export interface UserProfile extends UserRow {
  role?: RoleRow;
  role_name?: RoleName;
}

export interface CreateUserInput {
  email: string;
  password: string;
  display_name: string;
  role: RoleName;
  employee_id?: string | null;
}

export interface UpdateUserInput {
  display_name?: string;
  role?: RoleName;
  employee_id?: string | null;
  is_active?: boolean;
}

export interface UserFilter {
  role?: RoleName;
  is_active?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}
