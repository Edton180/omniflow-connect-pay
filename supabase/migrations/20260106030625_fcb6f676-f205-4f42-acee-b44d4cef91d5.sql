-- Corrigir função log_audit para tratar melhor operações em tabelas sem tenant_id
CREATE OR REPLACE FUNCTION public.log_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
  v_tenant_id uuid;
  v_old_data jsonb;
  v_new_data jsonb;
  v_entity_id uuid;
BEGIN
  -- Capturar user_id do contexto
  BEGIN
    v_user_id := auth.uid();
  EXCEPTION WHEN OTHERS THEN
    v_user_id := NULL;
  END;

  -- Determinar dados baseado na operação
  IF TG_OP = 'DELETE' THEN
    v_old_data := to_jsonb(OLD);
    v_new_data := NULL;
    v_entity_id := OLD.id;
  ELSIF TG_OP = 'INSERT' THEN
    v_old_data := NULL;
    v_new_data := to_jsonb(NEW);
    v_entity_id := NEW.id;
  ELSE -- UPDATE
    v_old_data := to_jsonb(OLD);
    v_new_data := to_jsonb(NEW);
    v_entity_id := NEW.id;
  END IF;

  -- Tentar obter tenant_id de forma segura
  BEGIN
    IF TG_TABLE_NAME = 'tenants' THEN
      v_tenant_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    ELSE
      -- Usar JSONB para acessar tenant_id de forma segura
      IF TG_OP = 'DELETE' THEN
        v_tenant_id := (v_old_data->>'tenant_id')::uuid;
      ELSE
        v_tenant_id := (v_new_data->>'tenant_id')::uuid;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_tenant_id := NULL;
  END;

  -- Inserir log
  BEGIN
    INSERT INTO public.audit_logs (
      user_id,
      tenant_id,
      action,
      entity_type,
      entity_id,
      old_data,
      new_data,
      created_at
    ) VALUES (
      v_user_id,
      v_tenant_id,
      TG_OP,
      TG_TABLE_NAME,
      v_entity_id,
      v_old_data,
      v_new_data,
      NOW()
    );
  EXCEPTION WHEN OTHERS THEN
    -- Silenciar erros de audit para não quebrar operações principais
    NULL;
  END;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- Recriar função ensure_first_user_is_super_admin robusta
CREATE OR REPLACE FUNCTION public.ensure_first_user_is_super_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Se não existe nenhum super_admin no sistema, tornar este usuário super_admin
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin') THEN
    INSERT INTO public.user_roles (user_id, role, tenant_id)
    VALUES (NEW.id, 'super_admin', NULL)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- Garantir que o trigger existe
DROP TRIGGER IF EXISTS trigger_ensure_first_super_admin ON public.profiles;
CREATE TRIGGER trigger_ensure_first_super_admin
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_first_user_is_super_admin();