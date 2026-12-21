import { NextFunction, Response } from 'express';
import { UserFilter } from '../models';
import { userService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCreated, sendSuccess, UnauthorizedError } from '../utils';

export const userController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const result = await userService.listUsers(
        req.supabase,
        req.query as unknown as UserFilter
      );
      sendSuccess(res, result.items, 'Users retrieved', 200, {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const user = await userService.getUserById(req.supabase, String(req.params.id));
      sendSuccess(res, user, 'User retrieved');
    } catch (err) {
      next(err);
    }
  },

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const created = await userService.createUser(req.supabase, req.body);
      sendCreated(res, created, 'User account created');
    } catch (err) {
      next(err);
    }
  },

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const updated = await userService.updateUser(req.supabase, String(req.params.id), req.body);
      sendSuccess(res, updated, 'User updated');
    } catch (err) {
      next(err);
    }
  },

  async resetPassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const { new_password } = req.body as { new_password: string };
      await userService.resetUserPassword(req.supabase, String(req.params.id), new_password);
      sendSuccess(res, null, 'User password reset successfully');
    } catch (err) {
      next(err);
    }
  },
};
