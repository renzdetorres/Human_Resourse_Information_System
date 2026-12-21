import { NextFunction, Response } from 'express';
import { EmployeeFilter } from '../models';
import { employeeService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCreated, sendCsv, sendSuccess, UnauthorizedError } from '../utils';

export const employeeController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const query = req.query as unknown as EmployeeFilter & { format?: 'json' | 'csv' };

      if (query.format === 'csv') {
        const csv = await employeeService.exportEmployeesCsv(req.supabase, query);
        sendCsv(res, 'employees.csv', csv);
        return;
      }

      const result = await employeeService.listEmployees(req.supabase, query);
      sendSuccess(res, result.items, 'Employees retrieved', 200, {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      });
    } catch (err) {
      next(err);
    }
  },

  async getMe(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const profile = await employeeService.getMyProfile(req.supabase, req.user);
      sendSuccess(res, profile, 'Employee profile retrieved');
    } catch (err) {
      next(err);
    }
  },

  async getMySupervisor(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const supervisor = await employeeService.getMySupervisor(req.supabase);
      sendSuccess(res, supervisor, 'Supervisor details retrieved');
    } catch (err) {
      next(err);
    }
  },

  async getById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const employee = await employeeService.getEmployeeById(
        req.supabase,
        String(req.params.id),
        req.user
      );
      sendSuccess(res, employee, 'Employee retrieved');
    } catch (err) {
      next(err);
    }
  },

  async createDirectHire(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const employee = await employeeService.createDirectHire(req.supabase, req.body);
      sendCreated(res, employee, 'Employee created successfully');
    } catch (err) {
      next(err);
    }
  },

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const updated = await employeeService.updateEmployee(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, updated, 'Employee updated');
    } catch (err) {
      next(err);
    }
  },

  async changeAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const updated = await employeeService.changeAssignment(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, updated, 'Employee assignment updated');
    } catch (err) {
      next(err);
    }
  },

  async changeStatus(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const updated = await employeeService.changeStatus(
        req.supabase,
        String(req.params.id),
        req.body,
        req.user
      );
      sendSuccess(res, updated, 'Employment status updated');
    } catch (err) {
      next(err);
    }
  },

  async getHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const history = await employeeService.getEmploymentHistory(
        req.supabase,
        String(req.params.id),
        req.user
      );
      sendSuccess(res, history, 'Employment history retrieved');
    } catch (err) {
      next(err);
    }
  },
};
