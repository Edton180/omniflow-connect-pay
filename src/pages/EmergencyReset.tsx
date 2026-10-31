import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { KeyRound, Copy } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";

const COMMANDS = [
  { title: "Instalação com Docker", cmd: "docker compose exec omniflow php artisan omniflow:admin seu@email.com --password='NovaSenha123'" },
  { title: "VPS ou hospedagem (terminal / SSH)", cmd: "php artisan omniflow:admin seu@email.com --password='NovaSenha123'" },
];

/**
 * Recuperação de acesso. Por segurança não existe reset sem login: quem tem
 * acesso ao servidor recria ou redefine o administrador por um comando.
 */
const EmergencyReset = () => {
  const navigate = useNavigate();
  const { toast } = useToast();

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Comando copiado" });
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="max-w-2xl w-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-primary" /> Recuperar o acesso de administrador</CardTitle>
          <CardDescription>
            Perdeu a senha ou o administrador foi removido? Rode um dos comandos abaixo na pasta do OmniFlow no servidor.
            Se o e-mail já existir, a senha é redefinida e o papel de administrador do sistema é devolvido; se não existir, a conta é criada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {COMMANDS.map((c) => (
            <div key={c.title} className="space-y-1">
              <p className="text-sm font-medium">{c.title}</p>
              <div className="flex gap-2">
                <code className="flex-1 rounded bg-muted p-2 text-xs font-mono break-all">{c.cmd}</code>
                <Button size="icon" variant="outline" onClick={() => copy(c.cmd)}><Copy className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Na hospedagem sem terminal (cPanel), use o "Terminal" do painel ou peça ao suporte para rodar o comando.
            Para apagar todos os dados, entre como administrador e use Administração › Resetar sistema.
          </p>
          <Button className="w-full" onClick={() => navigate("/auth")}>Ir para o login</Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default EmergencyReset;
