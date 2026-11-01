import { useEffect, useState } from "react";
import { db } from "@/lib/db";
import { Loader2, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

const ForceLogout = () => {
  const [status, setStatus] = useState<'cleaning' | 'done'>('cleaning');

  useEffect(() => {
    const logout = async () => {
      console.log('🔴 Force logout initiated...');
      
      try {
        // Encerra a sessão no servidor
        await db.auth.signOut();
        console.log('✅ Sessão encerrada');
      } catch (error) {
        console.log('⚠️ Erro ao encerrar a sessão (normal se já não havia sessão):', error);
      }
      
      try {
        // Limpar todo o armazenamento local
        localStorage.clear();
        sessionStorage.clear();
        console.log('✅ Storage cleared');
        
        // Limpar cookies
        document.cookie.split(";").forEach((c) => {
          document.cookie = c
            .replace(/^ +/, "")
            .replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
        });
        console.log('✅ Cookies cleared');
        
        // Limpar cache do service worker se existir
        if ('caches' in window) {
          const cacheNames = await caches.keys();
          await Promise.all(cacheNames.map(cacheName => caches.delete(cacheName)));
          console.log('✅ Cache cleared');
        }
        
      } catch (error) {
        console.error('⚠️ Error during cleanup:', error);
      }
      
      setStatus('done');
      console.log('✅ Logout complete, ready to redirect');
    };
    
    logout();
  }, []);

  const handleGoToAuth = () => {
    // Navigate using full page reload to ensure clean state
    window.location.href = '/auth';
  };

  if (status === 'cleaning') {
    return (
      <div className="min-h-screen flex items-center justify-center gradient-hero">
        <div className="text-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-muted-foreground">Limpando sessão...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center gradient-hero">
      <div className="text-center space-y-6 max-w-md mx-auto p-6">
        <div className="mx-auto w-16 h-16 bg-green-100 dark:bg-green-900 rounded-full flex items-center justify-center">
          <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-400" />
        </div>
        <div>
          <h2 className="text-xl font-semibold mb-2">Sessão Limpa!</h2>
          <p className="text-muted-foreground">
            Todos os dados de sessão foram removidos com sucesso.
          </p>
        </div>
        <Button onClick={handleGoToAuth} className="w-full">
          Ir para Login
        </Button>
      </div>
    </div>
  );
};

export default ForceLogout;
