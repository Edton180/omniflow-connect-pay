import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Trash2, Loader2, CheckCircle, ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

/**
 * Reset do sistema (só o administrador do sistema): apaga empresas, usuários,
 * conversas, canais e financeiro. Mantém aparência, textos, segredos e o
 * próprio administrador. Pede a senha e a frase de confirmação.
 */
const SystemReset = () => {
  const { roles, loading } = useAuth();
  const isSuperAdmin = roles.some((r) => r.role === "super_admin");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleReset = async () => {
    setRunning(true);
    try {
      const { data, error } = await db.functions.invoke("system-reset", { body: { password, confirmation } });
      if (error) throw error;
      setResult(data?.message || "Sistema limpo.");
      toast({ title: "Sistema resetado", description: data?.message });
    } catch (error: any) {
      toast({ title: "Não foi possível resetar", description: error.message, variant: "destructive" });
    } finally {
      setRunning(false);
      setPassword("");
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <Card className="max-w-md w-full">
          <CardHeader>
            <CardTitle>Acesso restrito</CardTitle>
            <CardDescription>Somente o administrador do sistema pode resetar os dados.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate("/dashboard")}>Voltar ao painel</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="max-w-lg w-full border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" /> Resetar o sistema
          </CardTitle>
          <CardDescription>
            Apaga todas as empresas, usuários, conversas, contatos, canais, faturas e pagamentos.
            Aparência, textos do site, segredos e o seu acesso de administrador são mantidos.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {result ? (
            <Alert>
              <CheckCircle className="h-4 w-4" />
              <AlertTitle>Concluído</AlertTitle>
              <AlertDescription>{result}</AlertDescription>
            </Alert>
          ) : (
            <>
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Não dá para desfazer</AlertTitle>
                <AlertDescription>Faça um backup do banco antes (scripts/backup.sh ou o painel da hospedagem).</AlertDescription>
              </Alert>
              <div className="space-y-2">
                <Label htmlFor="reset-password">Sua senha</Label>
                <Input id="reset-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reset-confirm">Digite DELETAR TUDO para confirmar</Label>
                <Input id="reset-confirm" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="DELETAR TUDO" />
              </div>
              <Button
                variant="destructive"
                className="w-full"
                disabled={running || !password || confirmation !== "DELETAR TUDO"}
                onClick={handleReset}
              >
                {running ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
                Resetar agora
              </Button>
            </>
          )}
          <Button variant="ghost" className="w-full" onClick={() => navigate("/admin/settings")}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Voltar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default SystemReset;
