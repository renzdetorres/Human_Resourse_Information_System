import { NextFunction, Response } from 'express';
import { setupService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCreated, sendSuccess, UnauthorizedError } from '../utils';

function parseBool(val: unknown): boolean {
  return val === true || val === 'true';
}

export const setupController = {
  // Roles
  async listRoles(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const items = await setupService.listRoles(req.supabase);
      sendSuccess(res, items, 'Roles retrieved');
    } catch (err) {
      next(err);
    }
  },

  // Departments
  async listDepartments(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const items = await setupService.listDepartments(
        req.supabase,
        parseBool(req.query.include_inactive)
      );
      sendSuccess(res, items, 'Departments retrieved');
    } catch (err) {
      next(err);
    }
  },

  async createDepartment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.createDepartment(req.supabase, req.body);
      sendCreated(res, item, 'Department created');
    } catch (err) {
      next(err);
    }
  },

  async updateDepartment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.updateDepartment(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, item, 'Department updated');
    } catch (err) {
      next(err);
    }
  },

  // Positions
  async listPositions(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const departmentId = typeof req.query.department_id === 'string' ? req.query.department_id : undefined;
      const items = await setupService.listPositions(
        req.supabase,
        departmentId,
        parseBool(req.query.include_inactive)
      );
      sendSuccess(res, items, 'Positions retrieved');
    } catch (err) {
      next(err);
    }
  },

  async createPosition(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.createPosition(req.supabase, req.body);
      sendCreated(res, item, 'Position created');
    } catch (err) {
      next(err);
    }
  },

  async updatePosition(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.updatePosition(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, item, 'Position updated');
    } catch (err) {
      next(err);
    }
  },

  // Employment Types
  async listEmploymentTypes(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const items = await setupService.listEmploymentTypes(
        req.supabase,
        parseBool(req.query.include_inactive)
      );
      sendSuccess(res, items, 'Employment types retrieved');
    } catch (err) {
      next(err);
    }
  },

  async createEmploymentType(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.createEmploymentType(req.supabase, req.body);
      sendCreated(res, item, 'Employment type created');
    } catch (err) {
      next(err);
    }
  },

  async updateEmploymentType(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.updateEmploymentType(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, item, 'Employment type updated');
    } catch (err) {
      next(err);
    }
  },

  // Employment Statuses
  async listEmploymentStatuses(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const items = await setupService.listEmploymentStatuses(req.supabase);
      sendSuccess(res, items, 'Employment statuses retrieved');
    } catch (err) {
      next(err);
    }
  },

  // Leave Types
  async listLeaveTypes(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const items = await setupService.listLeaveTypes(
        req.supabase,
        parseBool(req.query.include_inactive)
      );
      sendSuccess(res, items, 'Leave types retrieved');
    } catch (err) {
      next(err);
    }
  },

  async createLeaveType(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.createLeaveType(req.supabase, req.body);
      sendCreated(res, item, 'Leave type created');
    } catch (err) {
      next(err);
    }
  },

  async updateLeaveType(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.updateLeaveType(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, item, 'Leave type updated');
    } catch (err) {
      next(err);
    }
  },

  // Holidays
  async listHolidays(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const year = req.query.year ? Number(req.query.year) : undefined;
      const items = await setupService.listHolidays(
        req.supabase,
        year,
        parseBool(req.query.include_inactive)
      );
      sendSuccess(res, items, 'Holidays retrieved');
    } catch (err) {
      next(err);
    }
  },

  async createHoliday(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.createHoliday(req.supabase, req.body);
      sendCreated(res, item, 'Holiday created');
    } catch (err) {
      next(err);
    }
  },

  async updateHoliday(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const item = await setupService.updateHoliday(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, item, 'Holiday updated');
    } catch (err) {
      next(err);
    }
  },
};
