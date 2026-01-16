import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle, Loader2, RefreshCw, Shield, Trash2, Copy } from "lucide-react";

interface SystemStatus {
  authUsers: number;
  profiles: number;
  userRoles: number;
  tenants: number;
  isInconsistent: boolean;
  loading: boolean;
}

// Token de segurança - mostrado claramente na página
const EXPECTED_SECRET = "OMNIFLOW_DELETE_SECRET_2024";

const EmergencyReset = () => {
  const [status, setStatus] = useState<SystemStatus>({
    authUsers: 0,
    profiles: 0,
    userRoles: 0,
    tenants: 0,
    isInconsistent: false,
    loading: true
  });
  const [secretInput, setSecretInput] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  const checkSystemStatus = async () => {
    setStatus(prev => ({ ...prev, loading: true }));
    
    try {
      // Check profiles count
      const { count: profileCount } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true });

      // Check user_roles count
      const { count: roleCount } = await supabase
        .from('user_roles')
        .select('*', { count: 'exact', head: true });

      // Check tenants count
      const { count: tenantCount } = await supabase
        .from('tenants')
        .select('*', { count: 'exact', head: true });

      // System is inconsistent if profiles is 0 but tenants > 0, or roles is 0
      const isInconsistent = (profileCount === 0 || profileCount === null) && 
                            ((tenantCount && tenantCount > 0) || (roleCount === 0 || roleCount === null));

      setStatus({
        authUsers: -1, // Can't check from client
        profiles: profileCount || 0,
        userRoles: roleCount || 0,
        tenants: tenantCount || 0,
        isInconsistent,
        loading: false
      });
    } catch (error: any) {
      console.error('Error checking system status:', error);
      setStatus(prev => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => {
    checkSystemStatus();
  }, []);

  const copyToken = () => {
    navigator.clipboard.writeText(EXPECTED_SECRET);
    toast({
      title: "Token copiado!",
      description: "Cole o token no campo abaixo",
    });
  };

  const handleEmergencyReset = async () => {
    setErrorDetails(null);
    
    if (secretInput !== EXPECTED_SECRET) {
      toast({
        title: "Token inválido",
        description: "O token de confirmação está incorreto. Use o token mostrado na página.",
        variant: "destructive"
      });
      return;
    }

    // Confirmação adicional
    const confirm1 = window.confirm(
      '⚠️ ATENÇÃO: Esta ação irá DELETAR TODOS os dados do sistema!\n\n' +
      'Isso inclui:\n' +
      '- Todos os usuários\n' +
      '- Todos os tickets e mensagens\n' +
      '- Todos os contatos\n' +
      '- Todas as configurações\n\n' +
      'Deseja continuar?'
    );
    
    if (!confirm1) return;

    const confirm2 = window.prompt(
      'Para confirmar, digite exatamente: CONFIRMAR RESET'
    );
    
    if (confirm2 !== 'CONFIRMAR RESET') {
      toast({
        title: "Operação cancelada",
        description: "Você precisa digitar 'CONFIRMAR RESET' para prosseguir.",
        variant: "destructive"
      });
      return;
    }

    setIsResetting(true);

    try {
      // Try to get session, but don't fail if there's none
      const { data: { session } } = await supabase.auth.getSession();
      
      console.log('🔴 Iniciando reset de emergência...');
      console.log('📋 Session present:', !!session);
      
      // Build request
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
      };
      
      // Add auth header if we have a session
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const requestBody = {
        secret: EXPECTED_SECRET,
        confirmation: 'DELETE_ALL',
        emergency: true // This flag allows reset without auth when system is inconsistent
      };

      console.log('📤 Enviando requisição para delete-all-users...');

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-all-users`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody)
        }
      );

      const responseText = await response.text();
      console.log('📥 Response status:', response.status);
      console.log('📥 Response body:', responseText);

      let result;
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error(`Resposta inválida do servidor: ${responseText}`);
      }

      if (result.success) {
        setResetComplete(true);
        toast({
          title: "✅ Reset completo!",
          description: result.message,
        });
        
        // Clear local auth state
        try {
          await supabase.auth.signOut();
        } catch (e) {
          console.log('Signout error (expected):', e);
        }
        
        localStorage.clear();
        sessionStorage.clear();
        
        // Clear cookies
        document.cookie.split(";").forEach((c) => {
          document.cookie = c
            .replace(/^ +/, "")
            .replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
        });
        
      } else {
        throw new Error(result.error || 'Falha no reset');
      }
    } catch (error: any) {
      console.error('❌ Emergency reset error:', error);
      setErrorDetails(error.message);
      toast({
        title: "Erro no reset",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setIsResetting(false);
    }
  };

  const handleGoToSignup = () => {
    // Clear everything before navigating
    localStorage.clear();
    sessionStorage.clear();
    window.location.href = '/auth';
  };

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
              Todos os dados foram limpos com sucesso. O sistema está pronto para uma nova instalação.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <CheckCircle className="h-4 w-4" />
              <AlertTitle>Próximo passo</AlertTitle>
              <AlertDescription>
                Clique no botão abaixo para criar o primeiro usuário.
                Este usuário será automaticamente configurado como Super Admin.
              </AlertDescription>
            </Alert>
            <Button 
              className="w-full" 
              onClick={handleGoToSignup}
            >
              Criar Primeiro Usuário (Super Admin)
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="w-6 h-6 text-destructive" />
            <CardTitle>Reset de Emergência</CardTitle>
          </div>
          <CardDescription>
            Esta página permite resetar o sistema quando ele está em estado inconsistente
            (sem super admin ou com dados órfãos).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* System Status */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Status do Sistema</h3>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={checkSystemStatus}
                disabled={status.loading}
              >
                <RefreshCw className={`w-4 h-4 mr-1 ${status.loading ? 'animate-spin' : ''}`} />
                Atualizar
              </Button>
            </div>
            
            {status.loading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border bg-card">
                  <div className="text-2xl font-bold">{status.profiles}</div>
                  <div className="text-xs text-muted-foreground">Profiles</div>
                </div>
                <div className="p-3 rounded-lg border bg-card">
                  <div className="text-2xl font-bold">{status.userRoles}</div>
                  <div className="text-xs text-muted-foreground">User Roles</div>
                </div>
                <div className="p-3 rounded-lg border bg-card">
                  <div className="text-2xl font-bold">{status.tenants}</div>
                  <div className="text-xs text-muted-foreground">Tenants</div>
                </div>
                <div className={`p-3 rounded-lg border ${status.isInconsistent ? 'bg-destructive/10 border-destructive' : 'bg-card'}`}>
                  <div className="text-2xl font-bold">
                    {status.isInconsistent ? '⚠️' : '✅'}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {status.isInconsistent ? 'Inconsistente' : 'Normal'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Warning */}
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Atenção: Operação Irreversível!</AlertTitle>
            <AlertDescription>
              Esta ação irá deletar TODOS os dados do sistema:
              <ul className="mt-2 list-disc list-inside text-sm">
                <li>Todos os usuários (auth.users)</li>
                <li>Todos os profiles e roles</li>
                <li>Todos os tenants e seus dados</li>
                <li>Todos os tickets, mensagens e contatos</li>
                <li>Todas as configurações</li>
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

          {/* Reset Form */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="secret">Cole o Token Aqui</Label>
              <Input
                id="secret"
                type="text"
                placeholder="Cole o token de confirmação aqui"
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

            <Button 
              variant="destructive" 
              className="w-full"
              onClick={handleEmergencyReset}
              disabled={isResetting || secretInput !== EXPECTED_SECRET}
            >
              {isResetting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Resetando Sistema...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4 mr-2" />
                  Executar Reset de Emergência
                </>
              )}
            </Button>

            {secretInput && secretInput !== EXPECTED_SECRET && (
              <p className="text-sm text-destructive text-center">
                Token incorreto. Copie o token exato mostrado acima.
              </p>
            )}
          </div>

          {/* Back Button */}
          <div className="pt-4 border-t">
            <Button 
              variant="outline" 
              className="w-full"
              onClick={() => navigate('/auth')}
            >
              Voltar para Login
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default EmergencyReset;
