import { AppSupabaseClient } from '../config/supabase';
import { toCsv } from '../helpers';
import { AuditLog, AuditLogFilter } from '../models';
import { mapSupabaseError } from '../utils';

export class AuditService {
  async listAuditLogs(
    client: AppSupabaseClient,
    filter: AuditLogFilter
  ): Promise<{ items: AuditLog[]; total: number; page: number; limit: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('at', { ascending: false })
      .range(from, to);

    if (filter.actor_id) query = query.eq('actor_id', filter.actor_id);
    if (filter.table_name) query = query.eq('table_name', filter.table_name);
    if (filter.action) query = query.eq('action', filter.action);
    if (filter.from_date) query = query.gte('at', `${filter.from_date}T00:00:00.000Z`);
    if (filter.to_date) query = query.lte('at', `${filter.to_date}T23:59:59.999Z`);

    const { data, error, count } = await query;
    if (error) {
      throw mapSupabaseError(error, 'Failed to fetch audit logs');
    }

    return {
      items: (data ?? []) as AuditLog[],
      total: count ?? 0,
      page,
      limit,
    };
  }

  async exportAuditLogsCsv(
    client: AppSupabaseClient,
    filter: Omit<AuditLogFilter, 'page' | 'limit'>
  ): Promise<string> {
    const { items } = await this.listAuditLogs(client, { ...filter, page: 1, limit: 1000 });
    const rows = items.map((entry) => ({
      id: entry.id,
      at: entry.at,
      actor_id: entry.actor_id ?? 'system',
      action: entry.action,
      table_name: entry.table_name,
      record_id: entry.record_id,
      old_value: entry.old_value ? JSON.stringify(entry.old_value) : '',
      new_value: entry.new_value ? JSON.stringify(entry.new_value) : '',
    }));

    return toCsv(rows, [
      { key: 'id', header: 'ID' },
      { key: 'at', header: 'Timestamp' },
      { key: 'actor_id', header: 'Actor ID' },
      { key: 'action', header: 'Action' },
      { key: 'table_name', header: 'Table' },
      { key: 'record_id', header: 'Record ID' },
      { key: 'old_value', header: 'Old Value' },
      { key: 'new_value', header: 'New Value' },
    ]);
  }
}

export const auditService = new AuditService();
