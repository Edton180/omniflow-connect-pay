import { createContext, useContext } from "react";
import { AppSidebar } from "./AppSidebar";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppTopBar } from "./AppTopBar";
import { motion, AnimatePresence } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { Lock, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { featureForPath, useFeatureAccess } from "@/hooks/useFeatureAccess";
import { usePartner } from "@/hooks/usePartner";
import { usePresence } from "@/hooks/usePresence";

interface AppLayoutProps {
  children: React.ReactNode;
}

// Evita menu e barra em dobro quando uma tela já dentro do layout usa <AppLayout> de novo.
const InsideLayout = createContext(false);

export function AppLayout({ children }: AppLayoutProps) {
  if (useContext(InsideLayout)) return <>{children}</>;
  return <InsideLayout.Provider value><AppShell>{children}</AppShell></InsideLayout.Provider>;
}

function AppShell({ children }: AppLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isSuperAdmin, effectiveTenantId } = useAuth();
  // Online em qualquer tela: a distribuição automática das filas só entrega a quem está online
  usePresence(isSuperAdmin ? null : effectiveTenantId);
  const { hasFeature, loading } = useFeatureAccess();
  const feature = featureForPath(location.pathname);
  const { partnerClientId, client, enterPartnerClient } = usePartner();
  const blocked = !isSuperAdmin && !loading && feature !== null && !hasFeature(feature);

  return (
    // relative: campos invisíveis dos botões liga/desliga e listas (position:absolute) ficam presos aqui
    // dentro; sem isso eles esticavam a página e a rolagem descia para uma área vazia abaixo do sistema.
    <div className="relative flex h-screen w-full overflow-hidden bg-background">
      <AppSidebar />
      <main className="relative flex min-w-0 flex-1 flex-col overflow-y-auto">
        <AppTopBar />
        {partnerClientId && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-100 px-4 py-2 text-sm text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
            <span className="flex items-center gap-2">
              <Store className="h-4 w-4" />
              Você está na empresa-cliente <strong>{client?.name ?? "…"}</strong>
            </span>
            <Button size="sm" variant="outline" onClick={() => enterPartnerClient(null)}>Voltar para minha empresa</Button>
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ 
              duration: 0.2,
              ease: [0.4, 0, 0.2, 1]
            }}
            className="flex-1"
          >
            {blocked ? (
              <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
                <Lock className="h-10 w-10 text-muted-foreground" />
                <h1 className="text-xl font-semibold">Esta tela não está liberada para você</h1>
                <p className="max-w-md text-sm text-muted-foreground">Ela não faz parte do plano da empresa ou do seu perfil de acesso. Fale com o administrador da empresa.</p>
                <Button variant="outline" onClick={() => navigate("/dashboard")}>Voltar ao painel</Button>
              </div>
            ) : (
              // Erro numa tela não derruba o menu: o restante do sistema continua navegável
              <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
