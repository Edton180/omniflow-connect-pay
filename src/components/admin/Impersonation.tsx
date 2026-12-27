import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { useAuth, PARTNER_CLIENT_KEY } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";

/** Recarrega o sistema inteiro: menu, permissões e dados passam a ser os da conta atual. */
const reloadAs = (path: string) => {
  try {
    ["omniflow_sa_tenant", PARTNER_CLIENT_KEY, "omniflow_session_cache"].forEach((k) => localStorage.removeItem(k));
  } catch {
    // armazenamento local indisponível
  }
  window.location.assign(path);
};

/** Super admin: entra como o usuário (ou o administrador da empresa) e abre o painel dele. */
export async function enterAs(target: { user_id?: string; tenant_id?: string }) {
  const { data, error } = await db.auth.impersonate(target);
  if (error) {
    toast({ title: "Não foi possível entrar", description: error.message, variant: "destructive" });
    return;
  }
  toast({ title: `Entrando como ${data?.user?.user_metadata?.full_name || data?.user?.email}` });
  reloadAs("/dashboard");
}

/** Aviso flutuante enquanto o super admin usa a conta de outra pessoa, com o botão para voltar. */
export function ImpersonationBar() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const by = user?.impersonated_by as { name?: string; email?: string } | null | undefined;
  if (!by) return null;
  const who = user?.user_metadata?.full_name || user?.email;

  const back = async () => {
    setBusy(true);
    const { error } = await db.auth.stopImpersonating();
    // Mesmo com erro (sessão encerrada), recarregar leva ao login
    if (error && error.status !== 401) {
      setBusy(false);
      toast({ title: "Não foi possível voltar", description: error.message, variant: "destructive" });
      return;
    }
    reloadAs(error ? "/auth" : "/admin/users");
  };

  return (
    <div role="status" className="fixed inset-x-0 bottom-3 z-[100] mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-2 rounded-full border border-white/20 px-4 py-1.5 text-xs font-medium shadow-lg sm:text-sm"
      // Cores fixas: o tema da empresa (cores, modo escuro) não pode deixar o aviso ilegível
      style={{ backgroundColor: "#4c1d95", color: "#ffffff" }}>
      <ShieldAlert className="h-4 w-4 shrink-0" />
      <span>
        Você está usando a conta de <strong>{who}</strong> ({user?.email}) como super admin.
      </span>
      <Button size="sm" onClick={back} disabled={busy} style={{ backgroundColor: "#ffffff", color: "#4c1d95" }} className="font-semibold hover:opacity-90">Voltar ao super admin</Button>
    </div>
  );
}
