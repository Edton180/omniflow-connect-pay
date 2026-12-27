import { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { db } from "@/lib/db";
import { Loader2 } from 'lucide-react';
import { TwoFactorRequired } from '@/components/TwoFactorRequired';

interface AuthGuardProps {
  children: React.ReactNode;
  requireAuth?: boolean;
  requiredRoles?: string[];
  /** Área da plataforma que também abre a tela (equipe da Empresa Master liberada pelo super admin). */
  platformArea?: string;
}

// Pages that should bypass all auth checks
const PUBLIC_PATHS = [
  '/auth',
  '/reset-password',
  '/signup',
  '/force-logout',
  '/emergency-reset',
  '/system-reset',
  '/setup',
  '/payment-required',
  '/manual-payment-proof',
  '/'
];

// Situação da assinatura da empresa (confirmada no servidor), guardada por 1 minuto
const subscriptionCheckCache = new Map<string, { valid: boolean; timestamp: number }>();
const CACHE_TTL = 60 * 1000;

/** Esquece a situação guardada (depois de pagar a fatura). */
export const clearSubscriptionCache = () => subscriptionCheckCache.clear();

export const AuthGuard = ({ children, requireAuth = true, requiredRoles = [], platformArea }: AuthGuardProps) => {
  const { user, roles, loading, isSuperAdmin: userIsSuperAdmin, effectiveTenantId, platformAreas } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isReady, setIsReady] = useState(false);
  const hasInitialized = useRef(false);

  // Check if current path is public
  const isPublicPath = useMemo(() => {
    return PUBLIC_PATHS.some(path => 
      location.pathname === path || 
      location.pathname.startsWith(path + '/')
    );
  }, [location.pathname]);

  // Check if user has required roles
  const hasRequiredRole = useMemo(() => {
    if (requiredRoles.length === 0) return true;
    // Super admin abre tudo, como no menu (ex.: Administração › Configurações da empresa)
    if (userIsSuperAdmin) return true;
    if (platformArea && platformAreas.includes(platformArea)) return true;
    if (roles.length === 0) return false;
    return requiredRoles.some(role => roles.some(r => r.role === role));
  }, [roles, requiredRoles, userIsSuperAdmin, platformArea, platformAreas]);

  // Check if user is super admin (bypasses subscription checks)
  const isSuperAdmin = userIsSuperAdmin;

  // Subscription check
  useEffect(() => {
    if (isPublicPath || loading || !user || isSuperAdmin) return;

    const checkSubscription = async () => {
      const tenantId = effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id;
      if (!tenantId) return;

      const cacheKey = `sub_${tenantId}`;
      const cached = subscriptionCheckCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        if (!cached.valid) navigate('/payment-required', { replace: true });
        return;
      }

      try {
        const { data } = await db.functions.invoke('billing-status', { body: { tenant_id: tenantId } });
        if (data && typeof data.blocked === 'boolean') {
          subscriptionCheckCache.set(cacheKey, { valid: !data.blocked, timestamp: Date.now() });
          if (data.blocked) navigate('/payment-required', { replace: true });
        }
      } catch {
        // Sem resposta: o servidor continua barrando o acesso (402) se a empresa estiver vencida
      }
    };

    checkSubscription();
  }, [user, roles, loading, isPublicPath, isSuperAdmin, navigate, effectiveTenantId]);

  useEffect(() => {
    // Skip checks for public paths
    if (isPublicPath) {
      setIsReady(true);
      return;
    }

    // Wait for auth to finish loading
    if (loading) {
      return;
    }

    // Check authentication requirement
    if (requireAuth && !user) {
      navigate('/auth', { replace: true });
      return;
    }

    // Check role requirements
    if (requiredRoles.length > 0 && !hasRequiredRole) {
      navigate('/dashboard', { replace: true });
      return;
    }

    // All checks passed - render children
    if (!hasInitialized.current) {
      hasInitialized.current = true;
    }
    setIsReady(true);

  }, [user, roles, loading, requireAuth, hasRequiredRole, navigate, location.pathname, isPublicPath, requiredRoles.length]);

  // For public paths, always render immediately
  if (isPublicPath) {
    return <>{children}</>;
  }

  // Only show loading on initial load, not on route changes
  if (loading && !hasInitialized.current) {
    return (
      <div className="min-h-screen flex items-center justify-center gradient-hero transition-opacity duration-300">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-sm text-muted-foreground">Carregando...</span>
        </div>
      </div>
    );
  }

  // Administrador sem a verificação em duas etapas, com a regra ligada pelo Super Admin
  if (requireAuth && user?.two_factor_setup_required) {
    return <TwoFactorRequired />;
  }

  // If still not ready but already initialized, show children (prevents flicker)
  if (!isReady && hasInitialized.current) {
    return <>{children}</>;
  }

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center gradient-hero transition-opacity duration-300">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-sm text-muted-foreground">Carregando...</span>
        </div>
      </div>
    );
  }

  // If auth is required and user is not logged in, don't render
  if (requireAuth && !user) {
    return null;
  }

  // If specific roles are required, check them
  if (requiredRoles.length > 0 && !hasRequiredRole) {
    return null;
  }

  return <>{children}</>;
};
