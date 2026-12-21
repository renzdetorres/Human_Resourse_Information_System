-- ============================================================================
-- Migration 003: Automatic Audit Trail Triggers & Audit Immutability
-- Every create, update, status change, conversion, leave decision, and credit
-- adjustment is recorded; audit_logs cannot be edited or deleted by any user.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.write_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record_id TEXT;
  v_actor UUID;
  v_old JSONB;
  v_new JSONB;
BEGIN
  v_actor := auth.uid();

  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
    v_record_id := COALESCE(v_new->>'id', v_new->>'code', 'unknown');
    INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, old_value, new_value)
    VALUES (v_actor, 'INSERT', TG_TABLE_NAME, v_record_id, NULL, v_new);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    IF v_old IS DISTINCT FROM v_new THEN
      v_record_id := COALESCE(v_new->>'id', v_new->>'code', 'unknown');
      INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, old_value, new_value)
      VALUES (v_actor, 'UPDATE', TG_TABLE_NAME, v_record_id, v_old, v_new);
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD);
    v_record_id := COALESCE(v_old->>'id', v_old->>'code', 'unknown');
    INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, old_value, new_value)
    VALUES (v_actor, 'DELETE', TG_TABLE_NAME, v_record_id, v_old, NULL);
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

-- Protect audit_logs from UPDATE or DELETE by any user (including app roles)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are immutable and cannot be updated or deleted'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM PUBLIC, authenticated, anon;

-- Attach audit triggers to all 14 operational HRIS tables
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'users',
    'departments',
    'positions',
    'employment_types',
    'leave_types',
    'holidays',
    'applicants',
    'employees',
    'applicant_conversions',
    'employment_history',
    'leave_balances',
    'leave_requests',
    'leave_approvals',
    'leave_transactions'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I;', v_table, v_table);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();',
      v_table,
      v_table
    );
  END LOOP;
END;
$$;
