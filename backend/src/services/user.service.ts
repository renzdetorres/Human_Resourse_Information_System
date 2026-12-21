import { AppSupabaseClient, supabaseAdmin } from '../config/supabase';
import { sanitizeSearchTerm } from '../helpers';
import { CreateUserInput, UpdateUserInput, UserFilter, UserProfile } from '../models';
import { BadRequestError, ConflictError, mapSupabaseError, NotFoundError } from '../utils';

export class UserService {
  async listUsers(
    client: AppSupabaseClient,
    filter: UserFilter = {}
  ): Promise<{ items: UserProfile[]; total: number; page: number; limit: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let roleId: number | undefined;
    if (filter.role) {
      const { data: roleRow, error: roleErr } = await client
        .from('roles')
        .select('id')
        .eq('name', filter.role)
        .single();

      if (roleErr || !roleRow) {
        throw new BadRequestError(`Invalid role filter: ${filter.role}`);
      }
      roleId = roleRow.id;
    }

    let query = client
      .from('users')
      .select('*, role:roles(id, name, description)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (roleId !== undefined) query = query.eq('role_id', roleId);
    if (filter.is_active !== undefined) query = query.eq('is_active', filter.is_active);
    if (filter.search) {
      const cleaned = sanitizeSearchTerm(filter.search);
      if (cleaned) {
        const term = `%${cleaned}%`;
        query = query.or(`display_name.ilike.${term},email.ilike.${term}`);
      }
    }

    const { data, error, count } = await query;

    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch users');
    }

    const items = (data ?? []).map((row) => {
      const roleObj = Array.isArray(row.role) ? row.role[0] : row.role;
      return {
        ...row,
        role: roleObj,
        role_name: roleObj?.name,
      } as UserProfile;
    });

    return {
      items,
      total: count ?? items.length,
      page,
      limit,
    };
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

  /**
   * Creates the Supabase Auth user with `supabaseAdmin`, then inserts the HRIS profile
   * into `public.users` via the HR Admin's JWT-scoped `client` so `audit_logs.actor_id`
   * accurately records who provisioned the account.
   */
  async createUser(client: AppSupabaseClient, input: CreateUserInput): Promise<UserProfile> {
    const { data: roleRow, error: roleErr } = await client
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

    const { data: inserted, error: insertErr } = await client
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

    // Sync active status to Supabase Auth so deactivated accounts cannot refresh sessions
    if (input.is_active !== undefined) {
      const { error: authSyncErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        ban_duration: input.is_active ? 'none' : '876000h',
      });
      if (authSyncErr) {
        throw new BadRequestError(`User updated, but failed to sync auth status: ${authSyncErr.message}`);
      }
    }

    const roleObj = Array.isArray(data.role) ? data.role[0] : data.role;
    return {
      ...data,
      role: roleObj,
      role_name: roleObj?.name,
    } as UserProfile;
  }

  async resetUserPassword(
    client: AppSupabaseClient,
    userId: string,
    newPassword: string
  ): Promise<void> {
    // Verify target user exists in HRIS
    await this.getUserById(client, userId);

    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: newPassword,
    });
    if (error) {
      throw new BadRequestError(error.message || 'Failed to reset user password');
    }
  }
}

export const userService = new UserService();
