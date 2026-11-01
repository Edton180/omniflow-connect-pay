/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Nova senha pelo link recebido por e-mail (Esqueci minha senha).
 */
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { AuthorCredit } from "@/components/common/AuthorCredit";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") || "";
  const [email, setEmail] = useState(params.get("email") || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (password !== confirm) return setError("As senhas não conferem.");
    setLoading(true);
    const { data, error: err } = await db.auth.resetPassword({ email: email.trim(), token, password });
    setLoading(false);
    if (err) return setError(err.message);
    toast.success(data?.message || "Senha alterada.");
    navigate("/auth", { replace: true });
  };

  return (
    <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <Card className="border-border/50 shadow-xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-primary" /> Criar nova senha</CardTitle>
            <CardDescription>Escolha uma senha com pelo menos 8 caracteres.</CardDescription>
          </CardHeader>
          <CardContent>
            {!token ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">Este link está incompleto. Peça um novo em "Esqueci minha senha" na tela de login.</p>
                <Button className="w-full" onClick={() => navigate("/auth")}>Ir para o login</Button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="rp-email">E-mail</Label>
                  <Input id="rp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rp-pass">Nova senha</Label>
                  <Input id="rp-pass" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rp-confirm">Repita a nova senha</Label>
                  <Input id="rp-confirm" type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button type="submit" className="w-full gradient-primary" disabled={loading}>Salvar nova senha</Button>
              </form>
            )}
          </CardContent>
        </Card>
        <AuthorCredit className="mt-4 text-center" />
      </div>
    </div>
  );
}
