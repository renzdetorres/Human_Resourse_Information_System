import { NextFunction, Response } from 'express';
import { auditService, reportService } from '../services';
import { AuthenticatedRequest } from '../types';
import { BadRequestError, sendCsv, sendSuccess, UnauthorizedError } from '../utils';

function respondReport(
  res: Response,
  format: 'json' | 'csv' | undefined,
  filename: string,
  rows: Record<string, unknown>[],
  message: string
): void {
  if (format === 'csv') {
    sendCsv(res, filename, reportService.serializeCsv(rows));
    return;
  }
  sendSuccess(res, rows, message);
}

export const reportController = {
  async dashboard(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase || !req.user) throw new UnauthorizedError();
      const summary = await reportService.getDashboardSummary(req.supabase, req.user);
      sendSuccess(res, summary, 'Dashboard summary retrieved');
    } catch (err) {
      next(err);
    }
  },

  async headcount(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const rows = await reportService.getHeadcountReport(req.supabase);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        'headcount-report.csv',
        rows,
        'Headcount report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async leaveSummary(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const year = Number(req.query.year ?? new Date().getUTCFullYear());
      const rows = await reportService.getLeaveSummaryReport(req.supabase, year);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        `leave-summary-${year}.csv`,
        rows,
        'Leave summary report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async applicantPipeline(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const rows = await reportService.getApplicantPipelineReport(req.supabase);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        'applicant-pipeline-report.csv',
        rows,
        'Applicant pipeline report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async employeeMovement(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const year = Number(req.query.year ?? new Date().getUTCFullYear());
      const rows = await reportService.getEmployeeMovementReport(req.supabase, year);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        `employee-movement-${year}.csv`,
        rows,
        'Employee movement report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async leaveBalances(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const year = Number(req.query.year ?? new Date().getUTCFullYear());
      const rows = await reportService.getLeaveBalanceReport(req.supabase, year);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        `leave-balances-${year}.csv`,
        rows,
        'Leave balance report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async whoIsOnLeave(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const startDate = req.query.start_date as string | undefined;
      const endDate = req.query.end_date as string | undefined;
      if (!startDate || !endDate) {
        throw new BadRequestError('start_date and end_date query parameters are required');
      }
      const departmentId = req.query.department_id as string | undefined;
      const rows = await reportService.getWhoIsOnLeaveReport(
        req.supabase,
        startDate,
        endDate,
        departmentId
      );
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        `who-is-on-leave-${startDate}-to-${endDate}.csv`,
        rows,
        'Approved leave report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async employeeMasterlist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const departmentId = req.query.department_id as string | undefined;
      const rows = await reportService.getEmployeeMasterlistReport(req.supabase, departmentId);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        'employee-masterlist.csv',
        rows,
        'Employee masterlist report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async turnoverRate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const year = Number(req.query.year ?? new Date().getUTCFullYear());
      const rows = await reportService.getTurnoverRateReport(req.supabase, year);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        `turnover-rate-${year}.csv`,
        rows,
        'Turnover rate report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async probationDue(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const withinDays = Number(req.query.within_days ?? 30);
      const rows = await reportService.getProbationDueReport(req.supabase, withinDays);
      respondReport(
        res,
        req.query.format as 'json' | 'csv' | undefined,
        'probation-due-report.csv',
        rows,
        'Probation due report generated'
      );
    } catch (err) {
      next(err);
    }
  },

  async auditReport(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const format = req.query.format as 'json' | 'csv' | undefined;
      const filter = {
        actor_id: req.query.actor_id as string | undefined,
        table_name: req.query.table_name as string | undefined,
        action: req.query.action as string | undefined,
        from_date: req.query.from_date as string | undefined,
        to_date: req.query.to_date as string | undefined,
      };
      if (format === 'csv') {
        const csv = await auditService.exportAuditLogsCsv(req.supabase, filter);
        sendCsv(res, 'audit-report.csv', csv);
        return;
      }
      const result = await auditService.listAuditLogs(req.supabase, filter);
      sendSuccess(res, result.items, 'Audit report generated', 200, {
        total: result.total,
      });
    } catch (err) {
      next(err);
    }
  },
};
