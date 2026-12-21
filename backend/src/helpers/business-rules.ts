import {
  ApplicantStatus,
  EmploymentStatus,
  ID_PREFIXES,
  PROBATION_MONTHS,
  RoleName,
  ROLES,
} from '../config/constants';

/**
 * Formats sequential IDs per PLAN.md: APP-YYYY-NNNNN, EMP-YYYY-NNNNN, LV-YYYY-NNNNN
 */
export function formatSequenceId(
  prefix: (typeof ID_PREFIXES)[keyof typeof ID_PREFIXES],
  year: number,
  sequenceNo: number
): string {
  if (!Number.isInteger(sequenceNo) || sequenceNo < 1) {
    throw new Error('Sequence number must be a positive integer');
  }
  return `${prefix}-${year}-${String(sequenceNo).padStart(5, '0')}`;
}

/**
 * Parses an ISO YYYY-MM-DD string as a UTC Date without timezone drift.
 */
export function parseIsoDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid ISO date format (expected YYYY-MM-DD): ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  return dt;
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calculates working days between startDate and endDate (inclusive),
 * excluding Saturdays, Sundays, and dates present in `holidays`.
 * Supports half-day requests (0.5 day on a single valid working day).
 */
export function calculateWorkingDays(
  startDate: string,
  endDate: string,
  holidays: string[] = [],
  isHalfDay = false
): number {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);

  if (end < start) {
    throw new Error('End date cannot be earlier than start date');
  }

  if (isHalfDay && startDate !== endDate) {
    throw new Error('Half-day leave must start and end on the same date');
  }

  const holidaySet = new Set(holidays);
  let count = 0;

  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const dayOfWeek = cursor.getUTCDay(); // 0 = Sun, 6 = Sat
    const iso = formatIsoDate(cursor);
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidaySet.has(iso)) {
      count += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  if (isHalfDay) {
    return count > 0 ? 0.5 : 0;
  }

  return count;
}

export interface LeaveSplitResult {
  allowed: boolean;
  paidDays: number;
  unpaidDays: number;
  reason?: string;
}

/**
 * Evaluates leave credits per PLAN.md:
 * - Unpaid leave types (e.g. LWOP): all days go to unpaidDays.
 * - Paid leave types: if remaining >= days, all paid; if short, blocked unless HR approves unpaid overflow.
 */
export function evaluateLeaveCredits(params: {
  requestedDays: number;
  remainingCredits: number;
  isPaidLeaveType: boolean;
  allowUnpaidOverflow: boolean;
  actorRole: RoleName;
}): LeaveSplitResult {
  const { requestedDays, remainingCredits, isPaidLeaveType, allowUnpaidOverflow, actorRole } = params;

  if (requestedDays <= 0) {
    return {
      allowed: false,
      paidDays: 0,
      unpaidDays: 0,
      reason: 'Requested working days must be greater than zero',
    };
  }

  if (!isPaidLeaveType) {
    return { allowed: true, paidDays: 0, unpaidDays: requestedDays };
  }

  const safeRemaining = Math.max(0, Number(remainingCredits));
  if (safeRemaining >= requestedDays) {
    return { allowed: true, paidDays: requestedDays, unpaidDays: 0 };
  }

  if (allowUnpaidOverflow && actorRole === ROLES.HR_ADMIN) {
    const unpaid = Number((requestedDays - safeRemaining).toFixed(2));
    return { allowed: true, paidDays: safeRemaining, unpaidDays: unpaid };
  }

  return {
    allowed: false,
    paidDays: 0,
    unpaidDays: 0,
    reason: `Insufficient leave credits: requested ${requestedDays}, remaining ${safeRemaining}`,
  };
}

/**
 * Validates whether an applicant can be converted to an employee per PLAN.md.
 */
export function validateApplicantConversion(params: {
  applicantStatus: ApplicantStatus;
  alreadyConverted: boolean;
  clearanceConfirmed: boolean;
  actorRole: RoleName;
}): { valid: boolean; reason?: string } {
  if (params.actorRole !== ROLES.HR_ADMIN) {
    return { valid: false, reason: 'Only HR Admin can convert an applicant to an employee' };
  }
  if (params.alreadyConverted || params.applicantStatus === 'Converted') {
    return { valid: false, reason: 'Applicant has already been converted to an employee' };
  }
  if (params.applicantStatus !== 'Hired') {
    return {
      valid: false,
      reason: `Only applicants with status Hired can be converted (current: ${params.applicantStatus})`,
    };
  }
  if (!params.clearanceConfirmed) {
    return { valid: false, reason: 'Clearance confirmation is required before conversion' };
  }
  return { valid: true };
}

/**
 * Validates allowed pipeline transitions for applicants.
 */
const ALLOWED_APPLICANT_TRANSITIONS: Record<ApplicantStatus, readonly ApplicantStatus[]> = {
  New: ['Screening', 'Interview', 'Rejected'],
  Screening: ['Interview', 'Hired', 'Rejected'],
  Interview: ['Hired', 'Rejected'],
  Hired: ['Converted', 'Rejected'],
  Rejected: ['Screening'],
  Converted: [],
};

export function canTransitionApplicantStatus(
  from: ApplicantStatus,
  to: ApplicantStatus
): boolean {
  if (from === to) return true;
  return ALLOWED_APPLICANT_TRANSITIONS[from].includes(to);
}

/**
 * Validates employment status changes per PLAN.md.
 */
export function validateEmploymentStatusChange(params: {
  currentStatus: EmploymentStatus;
  newStatus: EmploymentStatus;
  reason: string;
  effectiveDate: string;
  actorRole: RoleName;
}): { valid: boolean; reason?: string } {
  if (params.actorRole !== ROLES.HR_ADMIN) {
    return { valid: false, reason: 'Only HR Admin can change employment status' };
  }
  if (params.currentStatus === params.newStatus) {
    return { valid: false, reason: `Employee already has status ${params.newStatus}` };
  }
  if (!params.reason || params.reason.trim().length === 0) {
    return { valid: false, reason: 'Reason is required for employment status change' };
  }
  try {
    parseIsoDate(params.effectiveDate);
  } catch {
    return { valid: false, reason: 'Valid effective date (YYYY-MM-DD) is required' };
  }
  return { valid: true };
}

/**
 * Validates whether an actor can decide (approve/reject) a leave request.
 */
export function canDecideLeave(params: {
  actorRole: RoleName;
  actorEmployeeId: string | null;
  requestEmployeeId: string;
  employeeSupervisorId: string | null;
  currentStatus: string;
}): { allowed: boolean; reason?: string } {
  if (params.currentStatus !== 'Pending') {
    return { allowed: false, reason: `Only Pending requests can be decided (current: ${params.currentStatus})` };
  }
  if (params.actorEmployeeId && params.actorEmployeeId === params.requestEmployeeId) {
    return { allowed: false, reason: 'Self-approval of own leave request is not allowed' };
  }
  if (params.actorRole === ROLES.HR_ADMIN) {
    return { allowed: true };
  }
  if (
    params.actorRole === ROLES.SUPERVISOR &&
    params.actorEmployeeId &&
    params.employeeSupervisorId === params.actorEmployeeId
  ) {
    return { allowed: true };
  }
  return { allowed: false, reason: 'Only HR Admin or the employee’s direct supervisor can decide this request' };
}

/**
 * Validates whether an actor can cancel a leave request per PLAN.md.
 */
export function canCancelLeave(params: {
  actorRole: RoleName;
  actorEmployeeId: string | null;
  requestEmployeeId: string;
  currentStatus: string;
  startDate: string;
  todayIso: string;
}): { allowed: boolean; refundsCredits: boolean; reason?: string } {
  if (params.currentStatus === 'Pending') {
    const isOwner = params.actorEmployeeId === params.requestEmployeeId;
    if (params.actorRole === ROLES.HR_ADMIN || isOwner) {
      return { allowed: true, refundsCredits: false };
    }
    return { allowed: false, refundsCredits: false, reason: 'Only the employee or HR Admin can cancel a pending request' };
  }

  if (params.currentStatus === 'Approved') {
    if (params.actorRole !== ROLES.HR_ADMIN) {
      return { allowed: false, refundsCredits: false, reason: 'Only HR Admin can cancel an approved leave request' };
    }
    if (params.todayIso >= params.startDate) {
      return {
        allowed: false,
        refundsCredits: false,
        reason: 'Approved leave can only be cancelled before its start date',
      };
    }
    return { allowed: true, refundsCredits: true };
  }

  return {
    allowed: false,
    refundsCredits: false,
    reason: `Cannot cancel a leave request with status ${params.currentStatus}`,
  };
}

/**
 * Computes probation end date (hire_date + 6 months) and whether it falls within `withinDays`.
 */
export function getProbationDueDate(hireDateIso: string, months = PROBATION_MONTHS): string {
  const dt = parseIsoDate(hireDateIso);
  dt.setUTCMonth(dt.getUTCMonth() + months);
  return formatIsoDate(dt);
}

/**
 * Converts an array of flat records into RFC-4180 CSV text for reports & exports.
 */
export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns?: { key: keyof T; header: string }[]
): string {
  if (rows.length === 0 && (!columns || columns.length === 0)) {
    return '';
  }

  const cols =
    columns ??
    Object.keys(rows[0]).map((key) => ({ key: key as keyof T, header: key }));

  const escapeCell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerLine = cols.map((c) => escapeCell(c.header)).join(',');
  const dataLines = rows.map((row) => cols.map((c) => escapeCell(row[c.key])).join(','));

  return [headerLine, ...dataLines].join('\r\n');
}

/**
 * Strips PostgREST `.or()` filter syntax characters from user search strings
 * to prevent filter injection or malformed queries.
 */
export function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()*\\]/g, ' ').replace(/\s+/g, ' ').trim();
}
