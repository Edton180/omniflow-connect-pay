import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Loader2 } from 'lucide-react';

interface AuthGuardProps {
  children: React.ReactNode;
  requireAuth?: boolean;
  requiredRoles?: string[];
}

// Pages that should bypass all auth checks
const PUBLIC_PATHS = [
  '/auth',
  '/signup',
  '/force-logout',
  '/emergency-reset',
  '/system-reset',
  '/setup',
  '/payment-required',
  '/manual-payment-proof',
  '/'
];

// Cache for subscription checks (avoid repeated DB calls)
const subscriptionCheckCache = new Map<string, { valid: boolean; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export const AuthGuard = ({ children, requireAuth = true, requiredRoles = [] }: AuthGuardProps) => {
  const { user, roles, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isReady, setIsReady] = useState(false);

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
    if (roles.length === 0) return false;
    return requiredRoles.some(role => roles.some(r => r.role === role));
  }, [roles, requiredRoles]);

  // Check if user is super admin (bypasses subscription checks)
  const isSuperAdmin = useMemo(() => {
    return roles.some(r => r.role === 'super_admin');
  }, [roles]);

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
    setIsReady(true);

  }, [user, roles, loading, requireAuth, hasRequiredRole, navigate, location.pathname, isPublicPath, requiredRoles.length]);

  // Reset ready state on path change
  useEffect(() => {
    if (!isPublicPath) {
      setIsReady(false);
    }
  }, [location.pathname, isPublicPath]);

  // Show loading while auth is loading or checking
  if (loading || (!isReady && !isPublicPath)) {
    return (
      <div className="min-h-screen flex items-center justify-center gradient-hero">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-sm text-muted-foreground">Carregando...</span>
        </div>
      </div>
    );
  }

  // For public paths, always render
  if (isPublicPath) {
    return <>{children}</>;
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
