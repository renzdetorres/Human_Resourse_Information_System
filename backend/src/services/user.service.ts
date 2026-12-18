import { AppSupabaseClient, supabaseAdmin } from '../config/supabase';
import { CreateUserInput, UpdateUserInput, UserProfile } from '../models';
import { BadRequestError, ConflictError, mapSupabaseError, NotFoundError } from '../utils';

export class UserService {
  async listUsers(client: AppSupabaseClient): Promise<UserProfile[]> {
    const { data, error } = await client
      .from('users')
      .select('*, role:roles(id, name, description)')
      .order('created_at', { ascending: false });

    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch users');
    }

    return (data ?? []).map((row) => {
      const roleObj = Array.isArray(row.role) ? row.role[0] : row.role;
      return {
        ...row,
        role: roleObj,
        role_name: roleObj?.name,
      } as UserProfile;
    });
  }

  async getUserById(client: AppSupabaseClient, userId: string): Promise<UserProfile> {
    const { data, error } = await client
      .from('users')
      .select('*, role:roles(id, name, description)')
      .eq('id', userId)
      .single();

    if (error || !data) {
      throw error ? mapSupabaseError(error, 'User not found') : new NotFoundError('User not found');
    }

    const roleObj = Array.isArray(data.role) ? data.role[0] : data.role;
    return {
      ...data,
      role: roleObj,
      role_name: roleObj?.name,
    } as UserProfile;
  }

  async createUser(input: CreateUserInput): Promise<UserProfile> {
    const { data: roleRow, error: roleErr } = await supabaseAdmin
      .from('roles')
      .select('id, name, description')
      .eq('name', input.role)
      .single();

    if (roleErr || !roleRow) {
      throw new BadRequestError(`Invalid role: ${input.role}`);
    }

    const { data: authCreated, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: { display_name: input.display_name },
    });

    if (authErr || !authCreated.user) {
      if (authErr?.message.toLowerCase().includes('already')) {
        throw new ConflictError('A user with this email already exists');
      }
      throw new BadRequestError(authErr?.message || 'Failed to create Supabase Auth user');
    }

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('users')
      .insert({
        id: authCreated.user.id,
        role_id: roleRow.id,
        employee_id: input.employee_id ?? null,
        display_name: input.display_name,
        email: input.email,
        is_active: true,
      })
      .select('*, role:roles(id, name, description)')
      .single();

    if (insertErr || !inserted) {
      // Rollback auth user if profile creation fails
      await supabaseAdmin.auth.admin.deleteUser(authCreated.user.id);
      throw insertErr
        ? mapSupabaseError(insertErr, 'Failed to create HRIS user record')
        : new BadRequestError('Failed to create HRIS user record');
    }

    return {
      ...inserted,
      role: roleRow,
      role_name: roleRow.name,
    } as UserProfile;
  }

  async updateUser(
    client: AppSupabaseClient,
    userId: string,
    input: UpdateUserInput
  ): Promise<UserProfile> {
    const patch: Record<string, unknown> = {};

    if (input.display_name !== undefined) patch.display_name = input.display_name;
    if (input.employee_id !== undefined) patch.employee_id = input.employee_id;
    if (input.is_active !== undefined) patch.is_active = input.is_active;

    if (input.role !== undefined) {
      const { data: roleRow, error: roleErr } = await client
        .from('roles')
        .select('id')
        .eq('name', input.role)
        .single();

      if (roleErr || !roleRow) {
        throw new BadRequestError(`Invalid role: ${input.role}`);
      }
      patch.role_id = roleRow.id;
    }

    const { data, error } = await client
      .from('users')
      .update(patch)
      .eq('id', userId)
      .select('*, role:roles(id, name, description)')
      .single();

    if (error || !data) {
      throw error ? mapSupabaseError(error, 'Failed to update user') : new NotFoundError('User not found');
    }

    const roleObj = Array.isArray(data.role) ? data.role[0] : data.role;
    return {
      ...data,
      role: roleObj,
      role_name: roleObj?.name,
    } as UserProfile;
  }
}

export const userService = new UserService();
