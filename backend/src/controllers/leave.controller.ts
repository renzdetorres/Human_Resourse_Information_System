import { NextFunction, Response } from 'express';
import { LeaveBalanceFilter, LeaveCalendarFilter, LeaveRequestFilter } from '../models';
import { leaveService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCreated, sendSuccess, UnauthorizedError } from '../utils';

export const leaveController = {
  async previewWorkingDays(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const { start_date, end_date, is_half_day } = req.query as unknown as {
        start_date: string;
        end_date: string;
        is_half_day: boolean;
      };
      const preview = await leaveService.previewWorkingDays(
        req.supabase,
        start_date,
        end_date,
        is_half_day
      );
      sendSuccess(res, preview, 'Working days calculated');
    } catch (err) {
      next(err);
    }
  },

  async calendar(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const items = await leaveService.getLeaveCalendar(
        req.supabase,
        req.query as unknown as LeaveCalendarFilter
      );
      sendSuccess(res, items, 'Leave calendar retrieved');
    } catch (err) {
      next(err);
    }
  },

  async listRequests(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const result = await leaveService.listLeaveRequests(
        req.supabase,
        req.query as unknown as LeaveRequestFilter
      );
      sendSuccess(res, result.items, 'Leave requests retrieved', 200, {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      });
    } catch (err) {
      next(err);
    }
  },

  async getRequestById(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await leaveService.getLeaveRequestById(req.supabase, String(req.params.id));
      sendSuccess(res, item, 'Leave request retrieved');
    } catch (err) {
      next(err);
    }
  },

  async fileLeave(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const created = await leaveService.fileLeave(req.supabase, req.body, req.user);
      sendCreated(res, created, 'Leave request filed');
    } catch (err) {
      next(err);
    }
  },

  async decideLeave(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const decided = await leaveService.decideLeave(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, decided, `Leave request ${decided.status.toLowerCase()}`);
    } catch (err) {
      next(err);
    }
  },

  async cancelLeave(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const cancelled = await leaveService.cancelLeave(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, cancelled, 'Leave request cancelled');
    } catch (err) {
      next(err);
    }
  },

  async listBalances(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const balances = await leaveService.listLeaveBalances(
        req.supabase,
        req.query as unknown as LeaveBalanceFilter
      );
      sendSuccess(res, balances, 'Leave balances retrieved');
    } catch (err) {
      next(err);
    }
  },

  async adjustBalance(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const balance = await leaveService.adjustLeaveBalance(req.supabase, req.body);
      sendSuccess(res, balance, 'Leave balance updated');
    } catch (err) {
      next(err);
    }
  },

  async listTransactions(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const txns = await leaveService.listLeaveTransactions(
        req.supabase,
        req.query as unknown as LeaveBalanceFilter
      );
      sendSuccess(res, txns, 'Leave credit transactions retrieved');
    } catch (err) {
      next(err);
    }
  },
};
