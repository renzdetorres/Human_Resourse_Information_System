export const ROLES = {
  HR_ADMIN: 'hr_admin',
  SUPERVISOR: 'supervisor',
  EMPLOYEE: 'employee',
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

export const APPLICANT_STATUSES = [
  'New',
  'Screening',
  'Interview',
  'Hired',
  'Rejected',
  'Converted',
] as const;

export type ApplicantStatus = (typeof APPLICANT_STATUSES)[number];

export const EMPLOYMENT_STATUSES = [
  'Active',
  'Suspended',
  'Resigned',
  'Terminated',
  'Retired',
] as const;

export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export const SEPARATED_EMPLOYMENT_STATUSES: readonly EmploymentStatus[] = [
  'Resigned',
  'Terminated',
  'Retired',
];

export const LEAVE_REQUEST_STATUSES = [
  'Pending',
  'Approved',
  'Rejected',
  'Cancelled',
] as const;

export type LeaveRequestStatus = (typeof LEAVE_REQUEST_STATUSES)[number];

export const LEAVE_DECISIONS = ['Approved', 'Rejected'] as const;
export type LeaveDecision = (typeof LEAVE_DECISIONS)[number];

export const LEAVE_TXN_TYPES = [
  'Grant',
  'Deduction',
  'Adjustment',
  'Reversal',
] as const;

export type LeaveTxnType = (typeof LEAVE_TXN_TYPES)[number];

export const HISTORY_CHANGE_TYPES = [
  'Hire',
  'Conversion',
  'StatusChange',
  'DepartmentTransfer',
  'PositionChange',
  'EmploymentTypeChange',
  'SupervisorChange',
  'AssignmentChange',
] as const;

export type HistoryChangeType = (typeof HISTORY_CHANGE_TYPES)[number];

export const DEFAULT_LEAVE_CREDITS = {
  VL: 15,
  SL: 15,
  EL: 3,
  LWOP: 0,
} as const;

export const ID_PREFIXES = {
  APPLICANT: 'APP',
  EMPLOYEE: 'EMP',
  LEAVE_REQUEST: 'LV',
} as const;

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
} as const;

export const PROBATION_MONTHS = 6;
