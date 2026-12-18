import { NextFunction, Response } from 'express';
import { userService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCreated, sendSuccess, UnauthorizedError } from '../utils';

export const userController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const users = await userService.listUsers(req.supabase);
      sendSuccess(res, users, 'Users retrieved');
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
      const created = await userService.createUser(req.body);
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
};
