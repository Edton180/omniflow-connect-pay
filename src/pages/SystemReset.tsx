import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Trash2, RefreshCw, Shield } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

const SystemReset = () => {
  const [deleting, setDeleting] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [loading, setLoading] = useState(true);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const { roles, user } = useAuth();
  
  const isSuperAdmin = roles.some(r => r.role === 'super_admin');

  useEffect(() => {
    checkVisibility();
    checkRecoveryMode();
  }, []);

  const checkRecoveryMode = async () => {
    try {
      // Check if there's any super_admin in the system
      const { data: superAdmins, error } = await supabase
        .from('user_roles')
        .select('id')
        .eq('role', 'super_admin')
        .limit(1);
      
      // If no super_admin exists, enable recovery mode
      if (!error && (!superAdmins || superAdmins.length === 0)) {
        console.log('⚠️ No super_admin found - enabling recovery mode');
        setIsRecoveryMode(true);
      }
    } catch (error) {
      console.error('Error checking recovery mode:', error);
    }
  };

  const checkVisibility = async () => {
    try {
      const { data } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', 'show_system_reset')
        .maybeSingle();
      
      // Default to visible if no setting exists
      setIsVisible(data?.value !== false);
    } catch (error) {
      console.error('Error checking visibility:', error);
      setIsVisible(true);
    } finally {
      setLoading(false);
    }
  };

  const handleResetSystem = async () => {
    // Allow if super_admin OR recovery mode (no super_admin exists)
    if (!isSuperAdmin && !isRecoveryMode) {
      toast({
        title: "Acesso negado",
        description: "Apenas Super Admins podem executar esta operação.",
        variant: "destructive",
      });
      return;
    }

    const confirmation = window.prompt(
      'Esta ação vai DELETAR TODOS os usuários e dados do sistema!\n\nPara confirmar, digite: DELETAR TUDO'
    );

    if (confirmation !== 'DELETAR TUDO') {
      toast({
        title: "Operação cancelada",
        description: "Você precisa digitar exatamente 'DELETAR TUDO' para confirmar.",
        variant: "destructive",
      });
      return;
    }

    setDeleting(true);
    try {
      console.log('Getting current session...');
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      
      if (sessionError || !session) {
        throw new Error('Você precisa estar autenticado para executar esta operação');
      }

      console.log('Calling delete-all-users function with auth...');
      
      const { data, error } = await supabase.functions.invoke('delete-all-users', {
        body: { 
          secret: 'OMNIFLOW_DELETE_SECRET_2024',
          confirmation: 'DELETE_ALL'
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });
      
      console.log('Function response:', { data, error });

      if (error) {
        console.error('Error from function:', error);
        throw new Error(error.message || 'Erro ao chamar função de reset');
      }

      if (data && !data.success) {
        throw new Error(data.error || 'Erro ao resetar sistema');
      }

      // Fazer logout
      console.log('Signing out...');
      await supabase.auth.signOut();
      
      // Limpar storage
      console.log('Clearing localStorage...');
      localStorage.clear();
      sessionStorage.clear();

      toast({
        title: "✅ Sistema Resetado!",
        description: data?.message || "Todos os dados foram deletados. Você será redirecionado para fazer o primeiro cadastro.",
      });

      // Aguardar e redirecionar
      setTimeout(() => {
        window.location.href = '/auth';
      }, 2000);
      
    } catch (error: any) {
      console.error('Error deleting users:', error);
      toast({
        title: "Erro ao resetar sistema",
        description: error.message || "Ocorreu um erro ao tentar deletar os dados.",
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isVisible && !isSuperAdmin) {
    return (
      <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-6 w-6 text-muted-foreground" />
              <CardTitle>Acesso Restrito</CardTitle>
            </div>
            <CardDescription>
              Esta funcionalidade está desabilitada pelo administrador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => navigate('/dashboard')}
              variant="outline"
              className="w-full"
            >
              Voltar ao Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Allow access if super_admin OR recovery mode
  if (!isSuperAdmin && !isRecoveryMode) {
    return (
      <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-6 w-6 text-destructive" />
              <CardTitle className="text-destructive">Acesso Negado</CardTitle>
            </div>
            <CardDescription>
              Apenas Super Admins podem acessar esta página.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => navigate('/dashboard')}
              variant="outline"
              className="w-full"
            >
              Voltar ao Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl border-destructive/50">
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-destructive" />
            <CardTitle className="text-destructive">Reset Completo do Sistema</CardTitle>
          </div>
          <CardDescription>
            Esta página permite resetar completamente o sistema, deletando TODOS os usuários e dados.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 space-y-2">
            <h3 className="font-semibold text-destructive flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              ⚠️ ATENÇÃO - Esta ação é IRREVERSÍVEL!
            </h3>
            <p className="text-sm text-muted-foreground">
              Ao clicar no botão abaixo, você irá:
            </p>
            <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1 ml-2">
              <li>Deletar todos os usuários do sistema (auth.users)</li>
              <li>Limpar todas as tabelas do banco de dados</li>
              <li>Remover todos os perfis, roles e permissões</li>
              <li>Apagar tickets, mensagens, contatos e canais</li>
              <li>Eliminar planos, pagamentos e assinaturas</li>
            </ul>
            <p className="text-sm text-muted-foreground font-semibold mt-3">
              Após o reset, você poderá cadastrar um novo primeiro usuário que automaticamente se tornará super_admin.
            </p>
          </div>

          <div className="space-y-4">
            <Button
              onClick={handleResetSystem}
              disabled={deleting}
              variant="destructive"
              className="w-full h-12 text-lg"
            >
              {deleting ? (
                <>
                  <RefreshCw className="mr-2 h-5 w-5 animate-spin" />
                  Resetando Sistema...
                </>
              ) : (
                <>
                  <Trash2 className="mr-2 h-5 w-5" />
                  Resetar Sistema Completamente
                </>
              )}
            </Button>

            <Button
              onClick={() => navigate('/dashboard')}
              variant="outline"
              className="w-full"
              disabled={deleting}
            >
              Cancelar
            </Button>
          </div>

          <div className="text-xs text-center text-muted-foreground border-t pt-4">
            <p>Esta é uma função administrativa crítica.</p>
            <p>Use apenas se você tem certeza do que está fazendo.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default SystemReset;