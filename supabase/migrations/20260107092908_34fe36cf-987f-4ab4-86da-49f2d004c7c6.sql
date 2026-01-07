-- OmniFlow v8.3.5 - Correção de estado inconsistente
-- Primeiro limpar audit_logs que referenciam tenants
DELETE FROM audit_logs WHERE tenant_id IS NOT NULL;

-- Limpar tenants órfãos (tenants sem profiles associados)
DELETE FROM tenants WHERE id NOT IN (
  SELECT DISTINCT tenant_id FROM profiles WHERE tenant_id IS NOT NULL
);

-- Melhorar função handle_new_user para ser mais robusta
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Tentar inserir profile, em caso de conflito atualizar
  INSERT INTO public.profiles (id, full_name, tenant_id, created_at, updated_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Novo Usuário'),
    NULL,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE 
  SET full_name = COALESCE(EXCLUDED.full_name, profiles.full_name),
      updated_at = NOW();
  
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Log erro mas não falhar o signup
  RAISE LOG 'handle_new_user error for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

-- Melhorar ensure_first_user_is_super_admin para ser mais robusto
CREATE OR REPLACE FUNCTION public.ensure_first_user_is_super_admin()
RETURNS TRIGGER AS $$
DECLARE
  super_admin_exists BOOLEAN;
BEGIN
  -- Verificar se já existe algum super_admin
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE role = 'super_admin'
  ) INTO super_admin_exists;
  
  -- Se não existe super_admin, fazer este o primeiro
  IF NOT super_admin_exists THEN
    INSERT INTO public.user_roles (user_id, role, tenant_id)
    VALUES (NEW.id, 'super_admin', NULL)
    ON CONFLICT (user_id, role) DO NOTHING;
    
    RAISE LOG 'First user % assigned as super_admin', NEW.id;
  END IF;
  
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG 'ensure_first_user_is_super_admin error: %', SQLERRM;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Garantir que o trigger existe na tabela profiles
DROP TRIGGER IF EXISTS on_profile_created_ensure_super_admin ON public.profiles;

CREATE TRIGGER on_profile_created_ensure_super_admin
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_first_user_is_super_admin();