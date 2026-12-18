import { NextFunction, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../src/config/constants';
import { authorize, validateBody } from '../../src/middlewares';
import { AuthenticatedRequest } from '../../src/types';
import {
  ConflictError,
  ForbiddenError,
  mapSupabaseError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../src/utils';
import { changeEmploymentStatusSchema } from '../../src/validators';

describe('Middlewares & Error Handling', () => {
  describe('authorize middleware', () => {
    it('passes when user role is permitted', () => {
      const req = {
        user: {
          id: 'u-1',
          email: 'hr@company.com',
          displayName: 'HR Admin',
          role: ROLES.HR_ADMIN,
          roleId: 1,
          employeeId: null,
          accessToken: 'tok',
        },
      } as AuthenticatedRequest;
      const next = vi.fn() as unknown as NextFunction;

      authorize(ROLES.HR_ADMIN)(req, {} as Response, next);
      expect(next).toHaveBeenCalledWith();
    });

    it('rejects with ForbiddenError when role is not permitted', () => {
      const req = {
        user: {
          id: 'u-2',
          email: 'emp@company.com',
          displayName: 'Employee',
          role: ROLES.EMPLOYEE,
          roleId: 3,
          employeeId: 'e-1',
          accessToken: 'tok',
        },
      } as AuthenticatedRequest;
      const next = vi.fn() as unknown as NextFunction;

      authorize(ROLES.HR_ADMIN, ROLES.SUPERVISOR)(req, {} as Response, next);
      expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
    });

    it('rejects with UnauthorizedError when req.user is missing', () => {
      const req = {} as AuthenticatedRequest;
      const next = vi.fn() as unknown as NextFunction;

      authorize(ROLES.HR_ADMIN)(req, {} as Response, next);
      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
    });
  });

  describe('validateBody middleware', () => {
    it('passes ValidationError to next on invalid payload', () => {
      const req = {
        body: { status: 'InvalidStatus', reason: '', effective_date: 'not-a-date' },
      } as AuthenticatedRequest;
      const next = vi.fn() as unknown as NextFunction;

      validateBody(changeEmploymentStatusSchema)(req, {} as Response, next);
      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });
  });

  describe('mapSupabaseError', () => {
    it('maps PostgreSQL error codes to semantic HTTP AppErrors', () => {
      expect(mapSupabaseError({ code: '42501', message: 'Denied' })).toBeInstanceOf(ForbiddenError);
      expect(mapSupabaseError({ code: '23505', message: 'Duplicate' })).toBeInstanceOf(ConflictError);
      expect(mapSupabaseError({ code: 'P0002', message: 'Missing' })).toBeInstanceOf(NotFoundError);
    });
  });
});
