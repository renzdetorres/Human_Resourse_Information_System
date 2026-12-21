import { NextFunction, Response } from 'express';
import { authService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendSuccess, UnauthorizedError } from '../utils';

export const authController = {
  async login(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password } = req.body as { email: string; password: string };
      const result = await authService.login(email, password);
      sendSuccess(res, result, 'Login successful');
    } catch (err) {
      next(err);
    }
  },

  async refresh(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { refresh_token } = req.body as { refresh_token: string };
      const result = await authService.refresh(refresh_token);
      sendSuccess(res, result, 'Session refreshed');
    } catch (err) {
      next(err);
    }
  },

  async logout(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      await authService.logout(req.supabase);
      sendSuccess(res, null, 'Logged out successfully');
    } catch (err) {
      next(err);
    }
  },

  async me(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const profile = await authService.getMe(req.user);
      sendSuccess(res, profile, 'Profile retrieved');
    } catch (err) {
      next(err);
    }
  },

  async changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const { current_password, new_password } = req.body as {
        current_password: string;
        new_password: string;
      };
      await authService.changePassword(req.user, current_password, new_password);
      sendSuccess(res, null, 'Password updated successfully');
    } catch (err) {
      next(err);
    }
  },
};
