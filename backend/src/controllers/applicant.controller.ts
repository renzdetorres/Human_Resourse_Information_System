import { NextFunction, Response } from 'express';
import { ApplicantFilter } from '../models';
import { applicantService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCreated, sendSuccess, UnauthorizedError } from '../utils';

export const applicantController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const result = await applicantService.listApplicants(
        req.supabase,
        req.query as unknown as ApplicantFilter
      );
      sendSuccess(res, result.items, 'Applicants retrieved', 200, {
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
      const applicant = await applicantService.getApplicantById(
        req.supabase,
        String(req.params.id)
      );
      sendSuccess(res, applicant, 'Applicant retrieved');
    } catch (err) {
      next(err);
    }
  },

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const created = await applicantService.createApplicant(req.supabase, req.body, req.user);
      sendCreated(res, created, 'Applicant created');
    } catch (err) {
      next(err);
    }
  },

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const updated = await applicantService.updateApplicant(
        req.supabase,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, updated, 'Applicant updated');
    } catch (err) {
      next(err);
    }
  },

  async convert(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const employee = await applicantService.convertApplicant(
        req.supabase,
        String(req.params.id),
        req.body,
        req.user
      );
      sendCreated(res, employee, 'Applicant converted to employee successfully');
    } catch (err) {
      next(err);
    }
  },

  async getHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const history = await applicantService.getApplicantHistory(
        req.supabase,
        String(req.params.id)
      );
      sendSuccess(res, history, 'Applicant history retrieved');
    } catch (err) {
      next(err);
    }
  },
};
