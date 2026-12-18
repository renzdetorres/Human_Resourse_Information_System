import { describe, expect, it } from 'vitest';
import { ID_PREFIXES, ROLES } from '../../src/config/constants';
import {
  calculateWorkingDays,
  canCancelLeave,
  canDecideLeave,
  canTransitionApplicantStatus,
  evaluateLeaveCredits,
  formatSequenceId,
  getProbationDueDate,
  toCsv,
  validateApplicantConversion,
  validateEmploymentStatusChange,
} from '../../src/helpers';

describe('Employee Core HRIS Business Rules (PLAN.md)', () => {
  describe('ID formatting', () => {
    it('formats APP, EMP, and LV IDs as PREFIX-YYYY-NNNNN', () => {
      expect(formatSequenceId(ID_PREFIXES.APPLICANT, 2026, 1)).toBe('APP-2026-00001');
      expect(formatSequenceId(ID_PREFIXES.EMPLOYEE, 2026, 42)).toBe('EMP-2026-00042');
      expect(formatSequenceId(ID_PREFIXES.LEAVE_REQUEST, 2026, 12345)).toBe('LV-2026-12345');
    });
  });

  describe('Working-day calculation', () => {
    it('counts Dec 21-25, 2026 as 4 working days when Dec 25 is a holiday (PLAN.md scenario)', () => {
      const days = calculateWorkingDays('2026-12-21', '2026-12-25', ['2026-12-25'], false);
      expect(days).toBe(4);
    });

    it('excludes Saturdays and Sundays', () => {
      // 2026-12-18 (Fri) to 2026-12-21 (Mon) -> Fri + Mon = 2 days
      expect(calculateWorkingDays('2026-12-18', '2026-12-21', [])).toBe(2);
    });

    it('supports half-day leave (0.5 day) on a working day', () => {
      expect(calculateWorkingDays('2026-12-21', '2026-12-21', [], true)).toBe(0.5);
    });

    it('returns 0 for half-day leave on a holiday or weekend', () => {
      expect(calculateWorkingDays('2026-12-25', '2026-12-25', ['2026-12-25'], true)).toBe(0);
      expect(calculateWorkingDays('2026-12-20', '2026-12-20', [], true)).toBe(0);
    });

    it('rejects end date earlier than start date and multi-day half-day requests', () => {
      expect(() => calculateWorkingDays('2026-12-25', '2026-12-21')).toThrow();
      expect(() => calculateWorkingDays('2026-12-21', '2026-12-22', [], true)).toThrow();
    });
  });

  describe('Leave credit evaluation', () => {
    it('allows paid leave when remaining credits cover requested days', () => {
      const result = evaluateLeaveCredits({
        requestedDays: 4,
        remainingCredits: 15,
        isPaidLeaveType: true,
        allowUnpaidOverflow: false,
        actorRole: ROLES.EMPLOYEE,
      });
      expect(result).toEqual({ allowed: true, paidDays: 4, unpaidDays: 0 });
    });

    it('blocks insufficient paid leave credits for standard employees', () => {
      const result = evaluateLeaveCredits({
        requestedDays: 5,
        remainingCredits: 2,
        isPaidLeaveType: true,
        allowUnpaidOverflow: true,
        actorRole: ROLES.EMPLOYEE,
      });
      expect(result.allowed).toBe(false);
    });

    it('splits paid and unpaid days when HR Admin explicitly approves unpaid overflow', () => {
      const result = evaluateLeaveCredits({
        requestedDays: 5,
        remainingCredits: 2,
        isPaidLeaveType: true,
        allowUnpaidOverflow: true,
        actorRole: ROLES.HR_ADMIN,
      });
      expect(result).toEqual({ allowed: true, paidDays: 2, unpaidDays: 3 });
    });

    it('assigns all days as unpaid for unpaid leave types (LWOP)', () => {
      const result = evaluateLeaveCredits({
        requestedDays: 3,
        remainingCredits: 0,
        isPaidLeaveType: false,
        allowUnpaidOverflow: false,
        actorRole: ROLES.EMPLOYEE,
      });
      expect(result).toEqual({ allowed: true, paidDays: 0, unpaidDays: 3 });
    });
  });

  describe('Applicant conversion & pipeline', () => {
    it('allows HR Admin to convert a Hired applicant with clearance confirmed', () => {
      const res = validateApplicantConversion({
        applicantStatus: 'Hired',
        alreadyConverted: false,
        clearanceConfirmed: true,
        actorRole: ROLES.HR_ADMIN,
      });
      expect(res.valid).toBe(true);
    });

    it('blocks double conversion, non-Hired applicants, missing clearance, and non-HR roles', () => {
      expect(
        validateApplicantConversion({
          applicantStatus: 'Converted',
          alreadyConverted: true,
          clearanceConfirmed: true,
          actorRole: ROLES.HR_ADMIN,
        }).valid
      ).toBe(false);

      expect(
        validateApplicantConversion({
          applicantStatus: 'Interview',
          alreadyConverted: false,
          clearanceConfirmed: true,
          actorRole: ROLES.HR_ADMIN,
        }).valid
      ).toBe(false);

      expect(
        validateApplicantConversion({
          applicantStatus: 'Hired',
          alreadyConverted: false,
          clearanceConfirmed: false,
          actorRole: ROLES.HR_ADMIN,
        }).valid
      ).toBe(false);

      expect(
        validateApplicantConversion({
          applicantStatus: 'Hired',
          alreadyConverted: false,
          clearanceConfirmed: true,
          actorRole: ROLES.SUPERVISOR,
        }).valid
      ).toBe(false);
    });

    it('enforces valid applicant stage transitions', () => {
      expect(canTransitionApplicantStatus('New', 'Screening')).toBe(true);
      expect(canTransitionApplicantStatus('Interview', 'Hired')).toBe(true);
      expect(canTransitionApplicantStatus('Converted', 'Hired')).toBe(false);
    });
  });

  describe('Employment status changes', () => {
    it('requires HR Admin role, reason, valid effective date, and distinct status', () => {
      expect(
        validateEmploymentStatusChange({
          currentStatus: 'Active',
          newStatus: 'Resigned',
          reason: 'Voluntary resignation',
          effectiveDate: '2026-12-31',
          actorRole: ROLES.HR_ADMIN,
        }).valid
      ).toBe(true);

      expect(
        validateEmploymentStatusChange({
          currentStatus: 'Active',
          newStatus: 'Resigned',
          reason: 'Voluntary resignation',
          effectiveDate: '2026-12-31',
          actorRole: ROLES.SUPERVISOR,
        }).valid
      ).toBe(false);

      expect(
        validateEmploymentStatusChange({
          currentStatus: 'Active',
          newStatus: 'Active',
          reason: 'No change',
          effectiveDate: '2026-12-31',
          actorRole: ROLES.HR_ADMIN,
        }).valid
      ).toBe(false);
    });
  });

  describe('Leave decision and cancellation authorization', () => {
    it('blocks self-approval even by HR Admin or Supervisor', () => {
      const res = canDecideLeave({
        actorRole: ROLES.HR_ADMIN,
        actorEmployeeId: 'emp-1',
        requestEmployeeId: 'emp-1',
        employeeSupervisorId: 'emp-sup',
        currentStatus: 'Pending',
      });
      expect(res.allowed).toBe(false);
    });

    it('allows direct supervisor to approve own team but blocks unrelated supervisor', () => {
      expect(
        canDecideLeave({
          actorRole: ROLES.SUPERVISOR,
          actorEmployeeId: 'emp-sup',
          requestEmployeeId: 'emp-1',
          employeeSupervisorId: 'emp-sup',
          currentStatus: 'Pending',
        }).allowed
      ).toBe(true);

      expect(
        canDecideLeave({
          actorRole: ROLES.SUPERVISOR,
          actorEmployeeId: 'emp-other-sup',
          requestEmployeeId: 'emp-1',
          employeeSupervisorId: 'emp-sup',
          currentStatus: 'Pending',
        }).allowed
      ).toBe(false);
    });

    it('handles Pending cancellation by employee and pre-start Approved cancellation by HR with credit refund', () => {
      expect(
        canCancelLeave({
          actorRole: ROLES.EMPLOYEE,
          actorEmployeeId: 'emp-1',
          requestEmployeeId: 'emp-1',
          currentStatus: 'Pending',
          startDate: '2026-12-21',
          todayIso: '2026-12-18',
        })
      ).toEqual({ allowed: true, refundsCredits: false });

      expect(
        canCancelLeave({
          actorRole: ROLES.HR_ADMIN,
          actorEmployeeId: 'emp-hr',
          requestEmployeeId: 'emp-1',
          currentStatus: 'Approved',
          startDate: '2026-12-21',
          todayIso: '2026-12-18',
        })
      ).toEqual({ allowed: true, refundsCredits: true });

      expect(
        canCancelLeave({
          actorRole: ROLES.HR_ADMIN,
          actorEmployeeId: 'emp-hr',
          requestEmployeeId: 'emp-1',
          currentStatus: 'Approved',
          startDate: '2026-12-21',
          todayIso: '2026-12-21',
        }).allowed
      ).toBe(false);
    });
  });

  describe('Probation due & CSV helper', () => {
    it('calculates 6-month probation due date and escapes CSV cells properly', () => {
      expect(getProbationDueDate('2026-06-15')).toBe('2026-12-15');
      const csv = toCsv([
        { name: 'Dela Cruz, Juan', role: 'HR "Lead"' },
      ]);
      expect(csv).toBe('name,role\r\n"Dela Cruz, Juan","HR ""Lead"""');
    });
  });
});
