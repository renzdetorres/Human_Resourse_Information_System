import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../src/config/constants';
import { AppSupabaseClient } from '../../src/config/supabase';
import { ApplicantService } from '../../src/services/applicant.service';
import { EmployeeService } from '../../src/services/employee.service';
import { LeaveService } from '../../src/services/leave.service';
import { ReportService } from '../../src/services/report.service';
import { AuthenticatedUser } from '../../src/types';

const hrActor: AuthenticatedUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'hr@company.com',
  displayName: 'HR Admin',
  role: ROLES.HR_ADMIN,
  roleId: 1,
  employeeId: '22222222-2222-4222-8222-222222222222',
  accessToken: 'jwt-token',
};

const employeeActor: AuthenticatedUser = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'emp@company.com',
  displayName: 'Employee',
  role: ROLES.EMPLOYEE,
  roleId: 3,
  employeeId: '44444444-4444-4444-8444-444444444444',
  accessToken: 'jwt-token',
};

function makeSingleSelectChain(result: { data: unknown; error: unknown }) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue(result),
  };
}

describe('Hardened Supabase RPC Contract Tests (migrations 001-004)', () => {
  describe('ApplicantService RPCs', () => {
    it('convertApplicant calls convert_applicant WITHOUT p_actor_id', async () => {
      const service = new ApplicantService();
      const applicantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const mockEmployee = { id: 'emp-1', employee_no: 'EMP-2026-00001' };

      const rpc = vi.fn().mockResolvedValue({ data: mockEmployee, error: null });
      const from = vi.fn().mockReturnValue(
        makeSingleSelectChain({
          data: { id: applicantId, status: 'Hired', conversion: null },
          error: null,
        })
      );
      const client = { rpc, from } as unknown as AppSupabaseClient;

      const result = await service.convertApplicant(
        client,
        applicantId,
        {
          department_id: 'dept-1',
          position_id: 'pos-1',
          employment_type_id: 'et-1',
          supervisor_id: 'sup-1',
          hire_date: '2026-06-01',
          start_date: '2026-06-15',
          clearance_confirmed: true,
          remarks: 'Cleared',
        },
        hrActor
      );

      expect(result).toEqual(mockEmployee);
      expect(rpc).toHaveBeenCalledWith('convert_applicant', {
        p_applicant_id: applicantId,
        p_department_id: 'dept-1',
        p_position_id: 'pos-1',
        p_employment_type_id: 'et-1',
        p_hire_date: '2026-06-01',
        p_start_date: '2026-06-15',
        p_supervisor_id: 'sup-1',
        p_clearance_confirmed: true,
        p_remarks: 'Cleared',
      });
      expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_actor_id');
    });

    it('getApplicantHistory calls get_applicant_history RPC', async () => {
      const service = new ApplicantService();
      const applicantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const historyRows = [{ audit_id: 1, action: 'INSERT', new_status: 'New' }];

      const rpc = vi.fn().mockResolvedValue({ data: historyRows, error: null });
      const from = vi.fn().mockReturnValue(
        makeSingleSelectChain({ data: { id: applicantId, status: 'New' }, error: null })
      );
      const client = { rpc, from } as unknown as AppSupabaseClient;

      const res = await service.getApplicantHistory(client, applicantId);
      expect(res).toEqual(historyRows);
      expect(rpc).toHaveBeenCalledWith('get_applicant_history', {
        p_applicant_id: applicantId,
      });
    });
  });

  describe('EmployeeService RPCs', () => {
    it('createDirectHire calls atomic create_direct_hire RPC instead of next_sequence_id', async () => {
      const service = new EmployeeService();
      const createdEmp = {
        id: 'emp-new',
        employee_no: 'EMP-2026-00010',
        full_name: 'Maria Santos',
      };

      const rpc = vi.fn().mockResolvedValue({ data: createdEmp, error: null });
      const from = vi.fn().mockReturnValue(
        makeSingleSelectChain({ data: createdEmp, error: null })
      );
      const client = { rpc, from } as unknown as AppSupabaseClient;

      const result = await service.createDirectHire(client, {
        first_name: 'Maria',
        last_name: 'Santos',
        email: 'maria@company.com',
        department_id: 'dept-1',
        position_id: 'pos-1',
        employment_type_id: 'et-1',
        hire_date: '2026-07-01',
        start_date: '2026-07-01',
        supervisor_id: null,
        remarks: 'Direct hire',
      });

      expect(result).toEqual(createdEmp);
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('create_direct_hire', {
        p_first_name: 'Maria',
        p_last_name: 'Santos',
        p_email: 'maria@company.com',
        p_department_id: 'dept-1',
        p_position_id: 'pos-1',
        p_employment_type_id: 'et-1',
        p_hire_date: '2026-07-01',
        p_start_date: '2026-07-01',
        p_phone: null,
        p_supervisor_id: null,
        p_birth_date: null,
        p_address: null,
        p_civil_status: null,
        p_remarks: 'Direct hire',
      });
    });

    it('changeAssignment calls change_employee_assignment RPC with p_clear_supervisor when null', async () => {
      const service = new EmployeeService();
      const empId = 'emp-1';
      const updatedEmp = { id: empId, supervisor_id: null };

      const rpc = vi.fn().mockResolvedValue({ data: updatedEmp, error: null });
      const from = vi.fn().mockReturnValue(
        makeSingleSelectChain({ data: updatedEmp, error: null })
      );
      const client = { rpc, from } as unknown as AppSupabaseClient;

      await service.changeAssignment(client, empId, {
        department_id: 'dept-2',
        position_id: 'pos-2',
        supervisor_id: null,
        reason: 'Department transfer',
        effective_date: '2026-08-01',
      });

      expect(rpc).toHaveBeenCalledWith('change_employee_assignment', {
        p_employee_id: empId,
        p_reason: 'Department transfer',
        p_effective_date: '2026-08-01',
        p_department_id: 'dept-2',
        p_position_id: 'pos-2',
        p_employment_type_id: null,
        p_supervisor_id: null,
        p_clear_supervisor: true,
      });
    });

    it('changeStatus calls change_employment_status WITHOUT p_actor_id', async () => {
      const service = new EmployeeService();
      const empId = 'emp-1';
      const rpc = vi.fn().mockResolvedValue({
        data: { id: empId, status: 'Resigned' },
        error: null,
      });
      const from = vi.fn().mockReturnValue(
        makeSingleSelectChain({ data: { id: empId, status: 'Active' }, error: null })
      );
      const client = { rpc, from } as unknown as AppSupabaseClient;

      await service.changeStatus(
        client,
        empId,
        { status: 'Resigned', reason: 'Career growth', effective_date: '2026-12-31' },
        hrActor
      );

      expect(rpc).toHaveBeenCalledWith('change_employment_status', {
        p_employee_id: empId,
        p_new_status: 'Resigned',
        p_reason: 'Career growth',
        p_effective_date: '2026-12-31',
      });
      expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_actor_id');
    });

    it('getMyProfile enriches supervisor via get_my_supervisor RPC when RLS hides supervisor join', async () => {
      const service = new EmployeeService();
      const supSummary = {
        id: 'sup-1',
        employee_no: 'EMP-2025-00001',
        full_name: 'Ana Supervisor',
        email: 'ana@company.com',
        department_name: 'Engineering',
        position_title: 'Engineering Manager',
      };

      const rpc = vi.fn().mockResolvedValue({ data: [supSummary], error: null });
      const from = vi.fn().mockReturnValue(
        makeSingleSelectChain({
          data: {
            id: employeeActor.employeeId,
            employee_no: 'EMP-2026-00005',
            supervisor_id: 'sup-1',
            supervisor: null,
          },
          error: null,
        })
      );
      const client = { rpc, from } as unknown as AppSupabaseClient;

      const profile = await service.getMyProfile(client, employeeActor);
      expect(rpc).toHaveBeenCalledWith('get_my_supervisor');
      expect(profile.supervisor_summary).toEqual(supSummary);
      expect(profile.supervisor).toEqual({
        id: 'sup-1',
        employee_no: 'EMP-2025-00001',
        full_name: 'Ana Supervisor',
      });
    });
  });

  describe('LeaveService RPCs', () => {
    it('previewWorkingDays delegates to count_working_days RPC', async () => {
      const service = new LeaveService();
      const rpc = vi.fn().mockResolvedValue({ data: 4, error: null });
      const holidaysChain = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({
          data: [{ holiday_date: '2026-12-25' }],
          error: null,
        }),
      };
      const client = { rpc, from: vi.fn().mockReturnValue(holidaysChain) } as unknown as AppSupabaseClient;

      const res = await service.previewWorkingDays(client, '2026-12-21', '2026-12-25', false);
      expect(rpc).toHaveBeenCalledWith('count_working_days', {
        p_start_date: '2026-12-21',
        p_end_date: '2026-12-25',
        p_is_half_day: false,
      });
      expect(res.working_days).toBe(4);
      expect(res.holidays_in_range).toEqual(['2026-12-25']);
    });

    it('fileLeave, decideLeave, cancelLeave, adjustLeaveBalance, and getLeaveCalendar match hardened RPC signatures', async () => {
      const service = new LeaveService();
      const rpc = vi.fn().mockResolvedValue({ data: { id: 'lv-1', status: 'Pending' }, error: null });
      const client = { rpc } as unknown as AppSupabaseClient;

      await service.fileLeave(
        client,
        {
          leave_type_id: 'lt-vl',
          start_date: '2026-10-05',
          end_date: '2026-10-05',
          is_half_day: true,
          half_day_period: 'AM',
          reason: 'Medical checkup',
          allow_unpaid: false,
        },
        employeeActor
      );
      expect(rpc).toHaveBeenLastCalledWith('file_leave', {
        p_employee_id: employeeActor.employeeId,
        p_leave_type_id: 'lt-vl',
        p_start_date: '2026-10-05',
        p_end_date: '2026-10-05',
        p_reason: 'Medical checkup',
        p_is_half_day: true,
        p_half_day_period: 'AM',
        p_allow_unpaid: false,
      });
      expect(rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty('p_actor_id');

      await service.decideLeave(client, 'lv-1', { decision: 'Approved', remarks: 'Enjoy' });
      expect(rpc).toHaveBeenLastCalledWith('decide_leave', {
        p_request_id: 'lv-1',
        p_decision: 'Approved',
        p_remarks: 'Enjoy',
      });
      expect(rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty('p_actor_id');

      await service.cancelLeave(client, 'lv-1', { remarks: 'Plans changed' });
      expect(rpc).toHaveBeenLastCalledWith('cancel_leave', {
        p_request_id: 'lv-1',
        p_remarks: 'Plans changed',
      });
      expect(rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty('p_actor_id');

      await service.adjustLeaveBalance(client, {
        employee_id: 'emp-1',
        leave_type_id: 'lt-vl',
        year: 2026,
        amount: 2,
        reason: 'Carryover credit',
        txn_type: 'Adjustment',
      });
      expect(rpc).toHaveBeenLastCalledWith('adjust_leave_balance', {
        p_employee_id: 'emp-1',
        p_leave_type_id: 'lt-vl',
        p_year: 2026,
        p_amount: 2,
        p_reason: 'Carryover credit',
        p_txn_type: 'Adjustment',
      });
      expect(rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty('p_actor_id');

      rpc.mockResolvedValueOnce({ data: [], error: null });
      await service.getLeaveCalendar(client, {
        start_date: '2026-10-01',
        end_date: '2026-10-31',
        status: 'Approved',
      });
      expect(rpc).toHaveBeenLastCalledWith('get_leave_calendar', {
        p_start_date: '2026-10-01',
        p_end_date: '2026-10-31',
        p_department_id: null,
        p_employee_id: null,
        p_leave_type_id: null,
        p_status: 'Approved',
      });
    });
  });

  describe('ReportService Turnover Calculation', () => {
    it('computes monthly turnover using active headcount per month instead of all historical rows', async () => {
      const service = new ReportService();
      const from = vi.fn().mockImplementation((table: string) => {
        if (table === 'employees') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                { id: 'e1', hire_date: '2025-01-01', status: 'Active' },
                { id: 'e2', hire_date: '2025-01-01', status: 'Resigned' },
                { id: 'e3', hire_date: '2026-06-01', status: 'Active' },
              ],
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          lte: vi.fn().mockResolvedValue({
            data: [
              {
                employee_id: 'e2',
                effective_date: '2026-03-15',
                to_value: { status: 'Resigned' },
              },
            ],
            error: null,
          }),
        };
      });

      const client = { from } as unknown as AppSupabaseClient;
      const report = await service.getTurnoverRateReport(client, 2026);

      // March: e1 + e2 active at start (2), only e1 active at end (1) => avg 1.5, 1 separation => 66.67%
      expect(report[2]).toEqual({
        month: '2026-03',
        separations: 1,
        average_headcount: 1.5,
        turnover_rate_percent: 66.67,
      });
      // April: e1 active at start (1) and end (1), e2 already separated, e3 not hired yet
      expect(report[3]).toEqual({
        month: '2026-04',
        separations: 0,
        average_headcount: 1,
        turnover_rate_percent: 0,
      });
      // July: e1 + e3 active (2)
      expect(report[6]).toEqual({
        month: '2026-07',
        separations: 0,
        average_headcount: 2,
        turnover_rate_percent: 0,
      });
    });
  });
});
