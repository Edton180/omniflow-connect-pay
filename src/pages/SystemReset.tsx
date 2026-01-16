import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Trash2, RefreshCw, Shield, Loader2, Copy, CheckCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

const EXPECTED_SECRET = "OMNIFLOW_DELETE_SECRET_2024";

const SystemReset = () => {
  const [deleting, setDeleting] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [loading, setLoading] = useState(true);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [secretInput, setSecretInput] = useState("");
  const [resetComplete, setResetComplete] = useState(false);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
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

  const copyToken = () => {
    navigator.clipboard.writeText(EXPECTED_SECRET);
    toast({
      title: "Token copiado!",
      description: "Cole o token no campo abaixo",
    });
  };

  const handleResetSystem = async () => {
    setErrorDetails(null);
    
    // Allow if super_admin OR recovery mode (no super_admin exists)
    if (!isSuperAdmin && !isRecoveryMode) {
      toast({
        title: "Acesso negado",
        description: "Apenas Super Admins podem executar esta operação.",
        variant: "destructive",
      });
      return;
    }

    if (secretInput !== EXPECTED_SECRET) {
      toast({
        title: "Token inválido",
        description: "O token de confirmação está incorreto.",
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
      console.log('🔴 Getting current session...');
      const { data: { session } } = await supabase.auth.getSession();
      
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
      };
      
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      console.log('📤 Calling delete-all-users function...');
      
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-all-users`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ 
            secret: EXPECTED_SECRET,
            confirmation: 'DELETE_ALL',
            emergency: isRecoveryMode
          })
        }
      );

      const responseText = await response.text();
      console.log('📥 Response:', response.status, responseText);

      let data;
      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(`Resposta inválida: ${responseText}`);
      }

      if (!data.success) {
        throw new Error(data.error || 'Erro ao resetar sistema');
      }

      // Fazer logout
      console.log('Signing out...');
      try {
        await supabase.auth.signOut();
      } catch (e) {
        console.log('Signout error (expected):', e);
      }
      
      // Limpar storage
      console.log('Clearing storage...');
      localStorage.clear();
      sessionStorage.clear();

      setResetComplete(true);
      
      toast({
        title: "✅ Sistema Resetado!",
        description: data.message,
      });
      
    } catch (error: any) {
      console.error('❌ Error resetting system:', error);
      setErrorDetails(error.message);
      toast({
        title: "Erro ao resetar sistema",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleGoToAuth = () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.href = '/auth';
  };

  if (loading) {
    return (
      <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (resetComplete) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-green-100 dark:bg-green-900 rounded-full flex items-center justify-center mb-4">
              <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-400" />
            </div>
            <CardTitle className="text-green-600 dark:text-green-400">
              Sistema Resetado!
            </CardTitle>
            <CardDescription>
              Todos os dados foram limpos. O primeiro usuário a se cadastrar será automaticamente Super Admin.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button 
              className="w-full" 
              onClick={handleGoToAuth}
            >
              Ir para Cadastro
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!isVisible && !isSuperAdmin && !isRecoveryMode) {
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
          <CardContent className="space-y-4">
            <Button
              onClick={() => navigate('/dashboard')}
              variant="outline"
              className="w-full"
            >
              Voltar ao Dashboard
            </Button>
            <Button
              onClick={() => navigate('/emergency-reset')}
              variant="ghost"
              className="w-full text-muted-foreground"
            >
              Usar Reset de Emergência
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
            {isRecoveryMode && (
              <span className="block mt-2 text-yellow-600 font-medium">
                ⚠️ Modo de recuperação ativado - nenhum Super Admin detectado
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>⚠️ ATENÇÃO - Esta ação é IRREVERSÍVEL!</AlertTitle>
            <AlertDescription>
              Ao executar o reset, você irá:
              <ul className="mt-2 list-disc list-inside space-y-1">
                <li>Deletar todos os usuários do sistema (auth.users)</li>
                <li>Limpar todas as tabelas do banco de dados</li>
                <li>Remover todos os perfis, roles e permissões</li>
                <li>Apagar tickets, mensagens, contatos e canais</li>
                <li>Eliminar planos, pagamentos e assinaturas</li>
              </ul>
            </AlertDescription>
          </Alert>

          {/* Token Display */}
          <div className="p-4 rounded-lg bg-muted border">
            <div className="flex items-center justify-between mb-2">
              <Label className="text-sm font-medium">Token de Confirmação:</Label>
              <Button
                variant="ghost"
                size="sm"
                onClick={copyToken}
              >
                <Copy className="w-4 h-4 mr-1" />
                Copiar
              </Button>
            </div>
            <code className="block p-2 bg-background rounded text-sm font-mono break-all">
              {EXPECTED_SECRET}
            </code>
          </div>

          {/* Token Input */}
          <div className="space-y-2">
            <Label htmlFor="secret">Cole o Token Aqui</Label>
            <Input
              id="secret"
              type="text"
              placeholder="Cole o token de confirmação"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
            />
          </div>

          {errorDetails && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Erro</AlertTitle>
              <AlertDescription className="text-xs break-all">
                {errorDetails}
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-4">
            <Button
              onClick={handleResetSystem}
              disabled={deleting || secretInput !== EXPECTED_SECRET}
              variant="destructive"
              className="w-full h-12 text-lg"
            >
              {deleting ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Resetando Sistema...
                </>
              ) : (
                <>
                  <Trash2 className="mr-2 h-5 w-5" />
                  Resetar Sistema Completamente
                </>
              )}
            </Button>

            {secretInput && secretInput !== EXPECTED_SECRET && (
              <p className="text-sm text-destructive text-center">
                Token incorreto. Copie o token exato mostrado acima.
              </p>
            )}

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
