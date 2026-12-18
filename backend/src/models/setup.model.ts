import {
  DepartmentRow,
  EmploymentStatusRow,
  EmploymentTypeRow,
  HolidayRow,
  LeaveTypeRow,
  PositionRow,
} from '../types';

export type Department = DepartmentRow;
export type Position = PositionRow & { department?: Pick<DepartmentRow, 'id' | 'code' | 'name'> };
export type EmploymentType = EmploymentTypeRow;
export type EmploymentStatusRef = EmploymentStatusRow;
export type LeaveType = LeaveTypeRow;
export type Holiday = HolidayRow;

export interface CreateDepartmentInput {
  code: string;
  name: string;
}

export interface UpdateDepartmentInput {
  code?: string;
  name?: string;
  is_active?: boolean;
}

export interface CreatePositionInput {
  department_id: string;
  title: string;
}

export interface UpdatePositionInput {
  department_id?: string;
  title?: string;
  is_active?: boolean;
}

export interface CreateEmploymentTypeInput {
  name: string;
}

export interface UpdateEmploymentTypeInput {
  name?: string;
  is_active?: boolean;
}

export interface CreateLeaveTypeInput {
  code: string;
  name: string;
  default_credits: number;
  is_paid: boolean;
}

export interface UpdateLeaveTypeInput {
  code?: string;
  name?: string;
  default_credits?: number;
  is_paid?: boolean;
  is_active?: boolean;
}

export interface CreateHolidayInput {
  holiday_date: string;
  name: string;
}

export interface UpdateHolidayInput {
  holiday_date?: string;
  name?: string;
  is_active?: boolean;
}
