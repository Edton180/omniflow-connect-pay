import { AppSidebar } from "./AppSidebar";
import { motion, AnimatePresence } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { featureForPath, useFeatureAccess } from "@/hooks/useFeatureAccess";

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isSuperAdmin } = useAuth();
  const { hasFeature, loading } = useFeatureAccess();
  const feature = featureForPath(location.pathname);
  const blocked = !isSuperAdmin && !loading && feature !== null && !hasFeature(feature);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      <AppSidebar />
      <main className="flex-1 overflow-y-auto pt-16 md:pt-0">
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
            className="min-h-full"
          >
            {blocked ? (
              <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
                <Lock className="h-10 w-10 text-muted-foreground" />
                <h1 className="text-xl font-semibold">Este recurso não faz parte do seu plano</h1>
                <p className="max-w-md text-sm text-muted-foreground">Fale com o suporte para ampliar o plano e liberar esta tela.</p>
                <Button variant="outline" onClick={() => navigate("/dashboard")}>Voltar ao painel</Button>
              </div>
            ) : children}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
