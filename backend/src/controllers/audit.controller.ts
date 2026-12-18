import { NextFunction, Response } from 'express';
import { AuditLogFilter } from '../models';
import { auditService } from '../services';
import { AuthenticatedRequest } from '../types';
import { sendCsv, sendSuccess, UnauthorizedError } from '../utils';

export const auditController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.supabase) throw new UnauthorizedError();
      const query = req.query as unknown as AuditLogFilter & { format?: 'json' | 'csv' };

      if (query.format === 'csv') {
        const csv = await auditService.exportAuditLogsCsv(req.supabase, query);
        sendCsv(res, 'audit-logs.csv', csv);
        return;
      }

      const result = await auditService.listAuditLogs(req.supabase, query);
      sendSuccess(res, result.items, 'Audit logs retrieved', 200, {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      });
    } catch (err) {
      next(err);
    }
  },
};
