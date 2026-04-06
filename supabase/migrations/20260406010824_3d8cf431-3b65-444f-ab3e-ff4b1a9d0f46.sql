
-- ============================================================
-- 1. FIX: fiscal_config - restrict SELECT to admins only
-- The existing ALL policy already restricts to admins, but we need
-- to ensure non-admin tenant users cannot read fiscal credentials
-- ============================================================
DROP POLICY IF EXISTS "Admins manage fiscal config" ON public.fiscal_config;

CREATE POLICY "Only admins can access fiscal config"
  ON public.fiscal_config FOR ALL TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin')
    OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin')
    OR (has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id))
  );

-- ============================================================
-- 2. FIX: payment_statistics view - revoke public access, use RPC
-- ============================================================
REVOKE ALL ON public.payment_statistics FROM anon, authenticated;

-- ============================================================
-- 3. FIX: user_roles privilege escalation - restrict tenant_admin
-- from assigning super_admin role
-- ============================================================
DROP POLICY IF EXISTS "Tenant admins can manage tenant roles" ON public.user_roles;

CREATE POLICY "Tenant admins can manage tenant roles"
  ON public.user_roles FOR ALL TO authenticated
  USING (
    has_role(auth.uid(), 'tenant_admin') AND has_tenant_access(auth.uid(), tenant_id)
  )
  WITH CHECK (
    has_role(auth.uid(), 'tenant_admin')
    AND has_tenant_access(auth.uid(), tenant_id)
    AND role IN ('agent', 'tenant_admin')
  );

-- ============================================================
-- 4. FIX: Revoke direct access to evaluation_rankings view
-- ============================================================
REVOKE ALL ON public.evaluation_rankings FROM anon, authenticated;

-- ============================================================
-- 5. FIX: Revoke direct access to agent_performance view  
-- ============================================================
REVOKE ALL ON public.agent_performance FROM anon, authenticated;

-- ============================================================
-- 6. FIX: log_audit trigger function - add search_path
-- ============================================================
CREATE OR REPLACE FUNCTION public.log_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_tenant_id uuid;
  v_old_data jsonb;
  v_new_data jsonb;
  v_entity_id uuid;
BEGIN
  BEGIN
    v_user_id := auth.uid();
  EXCEPTION WHEN OTHERS THEN
    v_user_id := NULL;
  END;

  IF TG_OP = 'DELETE' THEN
    v_old_data := to_jsonb(OLD);
    v_new_data := NULL;
    v_entity_id := OLD.id;
  ELSIF TG_OP = 'INSERT' THEN
    v_old_data := NULL;
    v_new_data := to_jsonb(NEW);
    v_entity_id := NEW.id;
  ELSE
    v_old_data := to_jsonb(OLD);
    v_new_data := to_jsonb(NEW);
    v_entity_id := NEW.id;
  END IF;

  BEGIN
    IF TG_TABLE_NAME = 'tenants' THEN
      v_tenant_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    ELSE
      IF TG_OP = 'DELETE' THEN
        v_tenant_id := (v_old_data->>'tenant_id')::uuid;
      ELSE
        v_tenant_id := (v_new_data->>'tenant_id')::uuid;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_tenant_id := NULL;
  END;

  BEGIN
    INSERT INTO public.audit_logs (
      user_id, tenant_id, action, entity_type, entity_id, old_data, new_data, created_at
    ) VALUES (
      v_user_id, v_tenant_id, TG_OP, TG_TABLE_NAME, v_entity_id, v_old_data, v_new_data, NOW()
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

-- ============================================================  
-- 7. FIX: trigger_check_overdue - add SECURITY DEFINER + search_path
-- ============================================================
CREATE OR REPLACE FUNCTION public.trigger_check_overdue()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.due_date < NOW() AND NEW.status = 'pending' THEN
    NEW.status := 'overdue';
  END IF;
  RETURN NEW;
END;
$function$;
