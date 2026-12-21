import { AppSupabaseClient, supabaseAdmin, supabaseAnon } from '../config/supabase';
import { UserProfile } from '../models';
import { AuthenticatedUser } from '../types';
import { BadRequestError, ForbiddenError, mapSupabaseError, UnauthorizedError } from '../utils';

export interface LoginResult {
  access_token: string;
  refresh_token: string;
  expires_at: number | undefined;
  user: UserProfile;
}

export class AuthService {
  async login(email: string, password: string): Promise<LoginResult> {
    const { data, error } = await supabaseAnon.auth.signInWithPassword({ email, password });

    if (error || !data.session || !data.user) {
      throw new UnauthorizedError(error?.message || 'Invalid email or password');
    }

    const profile = await this.getProfileById(data.user.id);
    if (!profile.is_active) {
      throw new ForbiddenError('User account is deactivated');
    }

    return {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      user: profile,
    };
  }

  async refresh(refreshToken: string): Promise<LoginResult> {
    const { data, error } = await supabaseAnon.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.session || !data.user) {
      throw new UnauthorizedError(error?.message || 'Invalid or expired refresh token');
    }

    const profile = await this.getProfileById(data.user.id);
    if (!profile.is_active) {
      throw new ForbiddenError('User account is deactivated');
    }

    return {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      user: profile,
    };
  }

  async logout(client: AppSupabaseClient): Promise<void> {
    const { error } = await client.auth.signOut();
    if (error) {
      throw new BadRequestError(error.message);
    }
  }

  async getMe(user: AuthenticatedUser): Promise<UserProfile> {
    return this.getProfileById(user.id);
  }

  async changePassword(
    user: AuthenticatedUser,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    const { error: verifyErr } = await supabaseAnon.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyErr) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password: newPassword,
    });
    if (error) {
      throw new BadRequestError(error.message);
    }
  }

  private async getProfileById(userId: string): Promise<UserProfile> {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('*, role:roles(id, name, description)')
      .eq('id', userId)
      .single();

    if (error || !data) {
      throw error
        ? mapSupabaseError(error, 'Failed to load user profile')
        : new UnauthorizedError('HRIS user profile not found');
    }

    const roleObj = Array.isArray(data.role) ? data.role[0] : data.role;
    return {
      ...data,
      role: roleObj,
      role_name: roleObj?.name,
    } as UserProfile;
  }
}

export const authService = new AuthService();
