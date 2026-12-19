/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TwoFactorCard } from "@/components/profile/TwoFactorCard";
import { useAuth } from "@/hooks/useAuth";

/** Tela única para o administrador que precisa ligar a verificação em duas etapas (regra do Super Admin). */
export function TwoFactorRequired() {
  const { signOut } = useAuth();

  return (
    <div className="min-h-screen flex items-center justify-center gradient-hero p-4">
      <div className="w-full max-w-xl space-y-4">
        <div className="rounded-lg border bg-background p-4 flex gap-3">
          <ShieldAlert className="h-6 w-6 text-primary shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">Ligue a verificação em duas etapas para continuar</p>
            <p className="text-sm text-muted-foreground">
              Neste sistema ela é obrigatória para administradores. Siga os passos abaixo com um aplicativo
              autenticador (Google Authenticator, Microsoft Authenticator ou Authy) e guarde os códigos de recuperação.
            </p>
          </div>
        </div>
        <TwoFactorCard />
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => signOut()}>Sair</Button>
          <Button onClick={() => window.location.reload()}>Já liguei, continuar</Button>
        </div>
      </div>
    </div>
  );
}
