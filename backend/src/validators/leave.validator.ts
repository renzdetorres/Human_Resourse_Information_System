import { z } from 'zod';
import { LEAVE_DECISIONS, LEAVE_REQUEST_STATUSES } from '../config/constants';
import { booleanQuerySchema, isoDateSchema } from './common.validator';

export const leaveRequestIdParamSchema = z.object({
  id: z.string().uuid('Invalid leave request ID'),
});

export const fileLeaveSchema = z
  .object({
    employee_id: z.string().uuid('Invalid employee ID').optional(),
    leave_type_id: z.string().uuid('Valid leave_type_id is required'),
    start_date: isoDateSchema,
    end_date: isoDateSchema,
    is_half_day: z.boolean().default(false),
    half_day_period: z.enum(['AM', 'PM']).nullable().optional(),
    reason: z.string().trim().min(3, 'Reason is required').max(1000),
    allow_unpaid: z.boolean().default(false),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date cannot be earlier than start date',
    path: ['end_date'],
  })
  .refine((data) => data.start_date.slice(0, 4) === data.end_date.slice(0, 4), {
    message: 'Leave requests cannot span across different calendar years',
    path: ['end_date'],
  })
  .refine((data) => !data.is_half_day || data.start_date === data.end_date, {
    message: 'Half-day leave must start and end on the same date',
    path: ['end_date'],
  })
  .refine((data) => !data.is_half_day || data.half_day_period === 'AM' || data.half_day_period === 'PM', {
    message: 'half_day_period (AM or PM) is required for half-day leave',
    path: ['half_day_period'],
  })
  .refine((data) => data.is_half_day || !data.half_day_period, {
    message: 'half_day_period should only be specified when is_half_day is true',
    path: ['half_day_period'],
  });

export const decideLeaveSchema = z
  .object({
    decision: z.enum(LEAVE_DECISIONS),
    remarks: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (data) => data.decision !== 'Rejected' || (data.remarks && data.remarks.trim().length > 0),
    {
      message: 'Remarks are required when rejecting a leave request',
      path: ['remarks'],
    }
  );

export const cancelLeaveSchema = z.object({
  remarks: z.string().trim().max(1000).nullable().optional(),
});

export const adjustLeaveBalanceSchema = z
  .object({
    employee_id: z.string().uuid('Valid employee_id is required'),
    leave_type_id: z.string().uuid('Valid leave_type_id is required'),
    year: z.coerce.number().int().min(2000).max(2999),
    amount: z.coerce.number().refine((v) => v !== 0, {
      message: 'Adjustment amount cannot be zero',
    }),
    reason: z.string().trim().min(3, 'Reason is required').max(500),
    txn_type: z.enum(['Grant', 'Adjustment']).default('Adjustment'),
  })
  .refine((data) => data.txn_type !== 'Grant' || data.amount > 0, {
    message: 'Grant amount must be greater than zero',
    path: ['amount'],
  });

export const listLeaveRequestsQuerySchema = z.object({
  employee_id: z.string().uuid().optional(),
  leave_type_id: z.string().uuid().optional(),
  status: z.enum(LEAVE_REQUEST_STATUSES).optional(),
  start_date: isoDateSchema.optional(),
  end_date: isoDateSchema.optional(),
  year: z.coerce.number().int().min(2000).max(2999).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const listLeaveBalancesQuerySchema = z.object({
  employee_id: z.string().uuid().optional(),
  leave_type_id: z.string().uuid().optional(),
  year: z.coerce.number().int().min(2000).max(2999).optional(),
});

export const previewWorkingDaysQuerySchema = z
  .object({
    start_date: isoDateSchema,
    end_date: isoDateSchema,
    is_half_day: booleanQuerySchema.default(false),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date cannot be earlier than start date',
    path: ['end_date'],
  })
  .refine((data) => !data.is_half_day || data.start_date === data.end_date, {
    message: 'Half-day leave must start and end on the same date',
    path: ['end_date'],
  });

export const leaveCalendarQuerySchema = z
  .object({
    start_date: isoDateSchema,
    end_date: isoDateSchema,
    department_id: z.string().uuid().optional(),
    employee_id: z.string().uuid().optional(),
    leave_type_id: z.string().uuid().optional(),
    status: z.enum(['Pending', 'Approved']).optional(),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date cannot be earlier than start date',
    path: ['end_date'],
  });
