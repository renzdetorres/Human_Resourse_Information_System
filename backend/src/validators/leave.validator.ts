import { z } from 'zod';
import { LEAVE_DECISIONS, LEAVE_REQUEST_STATUSES } from '../config/constants';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const leaveRequestIdParamSchema = z.object({
  id: z.string().uuid('Invalid leave request ID'),
});

export const fileLeaveSchema = z
  .object({
    employee_id: z.string().uuid('Invalid employee ID').optional(),
    leave_type_id: z.string().uuid('Valid leave_type_id is required'),
    start_date: isoDate,
    end_date: isoDate,
    is_half_day: z.boolean().default(false),
    half_day_period: z.enum(['AM', 'PM']).nullable().optional(),
    reason: z.string().trim().min(3, 'Reason is required').max(1000),
    allow_unpaid: z.boolean().default(false),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date cannot be earlier than start date',
    path: ['end_date'],
  })
  .refine((data) => !data.is_half_day || data.start_date === data.end_date, {
    message: 'Half-day leave must start and end on the same date',
    path: ['end_date'],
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

export const adjustLeaveBalanceSchema = z.object({
  employee_id: z.string().uuid('Valid employee_id is required'),
  leave_type_id: z.string().uuid('Valid leave_type_id is required'),
  year: z.coerce.number().int().min(2000).max(2999),
  amount: z.coerce.number().refine((v) => v !== 0, {
    message: 'Adjustment amount cannot be zero',
  }),
  reason: z.string().trim().min(3, 'Reason is required').max(500),
  txn_type: z.enum(['Grant', 'Adjustment']).default('Adjustment'),
});

export const listLeaveRequestsQuerySchema = z.object({
  employee_id: z.string().uuid().optional(),
  leave_type_id: z.string().uuid().optional(),
  status: z.enum(LEAVE_REQUEST_STATUSES).optional(),
  start_date: isoDate.optional(),
  end_date: isoDate.optional(),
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
    start_date: isoDate,
    end_date: isoDate,
    is_half_day: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date cannot be earlier than start date',
    path: ['end_date'],
  });
