import { AuditLogRow } from '../types';

export type AuditLog = AuditLogRow;

export interface AuditLogFilter {
  actor_id?: string;
  table_name?: string;
  action?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  limit?: number;
}
