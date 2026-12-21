import { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../src/config/constants';
import { parseEnvironment } from '../../src/config/environment';
import { sanitizeSearchTerm } from '../../src/helpers';
import { authorize, createRateLimiter, validateBody } from '../../src/middlewares';
import { AuthenticatedRequest } from '../../src/types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  mapSupabaseError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../../src/utils';
import {
  adjustLeaveBalanceSchema,
  changeEmploymentStatusSchema,
  changePasswordSchema,
  createLeaveTypeSchema,
  fileLeaveSchema,
} from '../../src/validators';

describe('Middlewares, Validators, Config & Error Handling', () => {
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

  describe('createRateLimiter middleware', () => {
    it('blocks requests exceeding max within the window with TooManyRequestsError', () => {
      const limiter = createRateLimiter({ windowMs: 60_000, max: 2, skipInTest: false });
      const req = { ip: '127.0.0.1', socket: { remoteAddress: '127.0.0.1' } } as Request;
      const res = { setHeader: vi.fn() } as unknown as Response;
      const next = vi.fn() as unknown as NextFunction;

      limiter(req, res, next);
      limiter(req, res, next);
      limiter(req, res, next);

      expect(next).toHaveBeenNthCalledWith(1);
      expect(next).toHaveBeenNthCalledWith(2);
      expect(next).toHaveBeenNthCalledWith(3, expect.any(TooManyRequestsError));
    });
  });

  describe('Zod validators (hardened DB alignment)', () => {
    it('passes ValidationError to next on invalid status change payload', () => {
      const req = {
        body: { status: 'InvalidStatus', reason: '', effective_date: '2026-02-31' },
      } as AuthenticatedRequest;
      const next = vi.fn() as unknown as NextFunction;

      validateBody(changeEmploymentStatusSchema)(req, {} as Response, next);
      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    it('rejects impossible calendar dates, cross-year leave, and half-day without period', () => {
      const validUuid = '11111111-1111-4111-8111-111111111111';

      // Impossible calendar date
      expect(
        fileLeaveSchema.safeParse({
          leave_type_id: validUuid,
          start_date: '2026-02-30',
          end_date: '2026-02-30',
          reason: 'Family event',
        }).success
      ).toBe(false);

      // Cross-year span
      expect(
        fileLeaveSchema.safeParse({
          leave_type_id: validUuid,
          start_date: '2026-12-30',
          end_date: '2027-01-02',
          reason: 'Holiday trip',
        }).success
      ).toBe(false);

      // Half-day without AM/PM
      expect(
        fileLeaveSchema.safeParse({
          leave_type_id: validUuid,
          start_date: '2026-10-10',
          end_date: '2026-10-10',
          is_half_day: true,
          reason: 'Doctor visit',
        }).success
      ).toBe(false);

      // Valid half-day with AM
      expect(
        fileLeaveSchema.safeParse({
          leave_type_id: validUuid,
          start_date: '2026-10-10',
          end_date: '2026-10-10',
          is_half_day: true,
          half_day_period: 'AM',
          reason: 'Doctor visit',
        }).success
      ).toBe(true);
    });

    it('enforces Grant > 0, unpaid leave type default_credits === 0, and current_password on password change', () => {
      const validUuid = '11111111-1111-4111-8111-111111111111';

      expect(
        adjustLeaveBalanceSchema.safeParse({
          employee_id: validUuid,
          leave_type_id: validUuid,
          year: 2026,
          amount: -2,
          reason: 'Negative grant',
          txn_type: 'Grant',
        }).success
      ).toBe(false);

      expect(
        createLeaveTypeSchema.safeParse({
          code: 'LWOP2',
          name: 'Unpaid Leave 2',
          default_credits: 5,
          is_paid: false,
        }).success
      ).toBe(false);

      expect(
        changePasswordSchema.safeParse({
          new_password: 'NewPassword123',
        }).success
      ).toBe(false);

      expect(
        changePasswordSchema.safeParse({
          current_password: 'SamePassword123',
          new_password: 'SamePassword123',
        }).success
      ).toBe(false);
    });
  });

  describe('Security & environment helpers', () => {
    it('sanitizes PostgREST .or() filter characters in search terms', () => {
      expect(sanitizeSearchTerm('Juan,email.ilike.%admin%(test)*')).toBe('Juan email.ilike.%admin% test');
    });

    it('fails fast in production when placeholder Supabase credentials are used', () => {
      expect(() =>
        parseEnvironment({
          NODE_ENV: 'production',
          SUPABASE_URL: 'http://127.0.0.1:54321',
          SUPABASE_ANON_KEY: 'local-anon-key-placeholder',
          SUPABASE_SERVICE_ROLE_KEY: 'local-service-role-key-placeholder',
        })
      ).toThrow(/Invalid environment configuration/);
    });
  });

  describe('mapSupabaseError', () => {
    it('maps PostgreSQL & PostgREST error codes to semantic HTTP AppErrors', () => {
      expect(mapSupabaseError({ code: '42501', message: 'Denied' })).toBeInstanceOf(ForbiddenError);
      expect(mapSupabaseError({ code: '23505', message: 'Duplicate' })).toBeInstanceOf(ConflictError);
      expect(mapSupabaseError({ code: '23001', message: 'Restrict' })).toBeInstanceOf(ConflictError);
      expect(mapSupabaseError({ code: 'P0002', message: 'Missing' })).toBeInstanceOf(NotFoundError);
      expect(mapSupabaseError({ code: '22008', message: 'Date overflow' })).toBeInstanceOf(BadRequestError);
      expect(mapSupabaseError({ code: 'P0001', message: 'Rule failed' })).toBeInstanceOf(BadRequestError);
      expect(mapSupabaseError({ code: 'PGRST202', message: 'RPC missing' }).code).toBe('RPC_NOT_FOUND');
    });
  });
});
