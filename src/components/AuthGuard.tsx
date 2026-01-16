import { useEffect, useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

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

export const AuthGuard = ({ children, requireAuth = true, requiredRoles = [] }: AuthGuardProps) => {
  const { user, roles, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [checking, setChecking] = useState(true);
  const checkedRef = useRef(false);

  useEffect(() => {
    // Prevent multiple checks
    if (checkedRef.current) return;
    
    const checkAccess = async () => {
      // Skip checks for public paths
      if (PUBLIC_PATHS.some(path => location.pathname === path || location.pathname.startsWith(path + '/'))) {
        setChecking(false);
        return;
      }

      // Wait for auth to finish loading
      if (loading) return;

      checkedRef.current = true;

      // Prevenir acesso ao /setup se já existe super admin
      if (location.pathname === '/setup' && user) {
        try {
          const { data: existingSuperAdmin } = await supabase
            .from('user_roles')
            .select('id')
            .eq('role', 'super_admin')
            .maybeSingle();

          if (existingSuperAdmin) {
            navigate('/dashboard', { replace: true });
            setChecking(false);
            return;
          }
        } catch (error) {
          console.error('Error checking super admin:', error);
        }
      }

      // Check subscription status for authenticated users (except on excluded pages)
      const excludedFromSubscriptionCheck = [
        '/payment-required',
        '/auth',
        '/force-logout',
        '/emergency-reset',
        '/system-reset',
        '/profile'
      ];

      if (user && !excludedFromSubscriptionCheck.some(p => location.pathname.startsWith(p))) {
        try {
          const { data: userRole } = await supabase
            .from('user_roles')
            .select('tenant_id, role')
            .eq('user_id', user.id)
            .maybeSingle();

          // Super admins bypass subscription checks
          if (userRole?.role !== 'super_admin' && userRole?.tenant_id) {
            const { data: tenant } = await supabase
              .from('tenants')
              .select('subscription_status, expiry_date')
              .eq('id', userRole.tenant_id)
              .single();

            // Block only if overdue/expired AND has pending invoices
            if (tenant && (tenant.subscription_status === 'overdue' || tenant.subscription_status === 'expired')) {
              const { data: pendingInvoices } = await supabase
                .from('invoices')
                .select('id')
                .eq('tenant_id', userRole.tenant_id)
                .in('status', ['pending', 'overdue'])
                .limit(1);

              if (pendingInvoices && pendingInvoices.length > 0) {
                navigate('/payment-required', { replace: true });
                setChecking(false);
                return;
              }
            }
          }
        } catch (error) {
          console.error('Error checking subscription:', error);
          // Don't block on errors - allow access and let the page handle it
        }
      }

      // Check authentication requirement
      if (requireAuth && !user) {
        navigate('/auth', { replace: true });
        setChecking(false);
        return;
      }

      // Check role requirements
      if (requiredRoles.length > 0 && roles.length > 0) {
        const hasRequiredRole = requiredRoles.some(role => roles.some(r => r.role === role));
        if (!hasRequiredRole) {
          navigate('/dashboard', { replace: true });
          setChecking(false);
          return;
        }
      }

      setChecking(false);
    };

    checkAccess();
  }, [user, roles, loading, requireAuth, requiredRoles, navigate, location.pathname]);

  // Reset checked ref when path changes
  useEffect(() => {
    checkedRef.current = false;
    setChecking(true);
  }, [location.pathname]);

  // Show loading while checking
  if (loading || checking) {
    return (
      <div className="min-h-screen flex items-center justify-center gradient-hero">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // If auth is required and user is not logged in, don't render
  if (requireAuth && !user) {
    return null;
  }

  // If specific roles are required, check them
  if (requiredRoles.length > 0 && roles.length > 0) {
    const hasRequiredRole = requiredRoles.some(role => roles.some(r => r.role === role));
    if (!hasRequiredRole) {
      return null;
    }
  }

  return <>{children}</>;
};
