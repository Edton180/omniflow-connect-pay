import { useEffect, useState } from "react";
import { ShieldAlert, Undo2 } from "lucide-react";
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

// Quantos cabeçalhos (AppTopBar) mostram o selo: com ele na tela, o aviso flutuante some
let headerChips = 0;
const listeners = new Set<() => void>();
const setHeaderChips = (d: number) => { headerChips += d; listeners.forEach((l) => l()); };

function useImpersonation() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const by = user?.impersonated_by as { name?: string; email?: string } | null | undefined;
  const who = (user?.user_metadata?.full_name as string | undefined) || user?.email || "";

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

  return { active: !!by, who, email: user?.email, busy, back };
}

/** Selo pequeno com o botão de voltar; cores fixas para o tema da empresa não deixar ilegível. */
function Chip({ who, email, busy, back }: { who: string; email?: string; busy: boolean; back: () => void }) {
  return (
    <div role="status" title={`Você está usando a conta de ${who} (${email}) como super admin`}
      className="flex h-8 max-w-[14rem] shrink-0 items-center gap-1 rounded-full pl-2.5 pr-1 text-xs font-medium"
      style={{ backgroundColor: "#4c1d95", color: "#ffffff" }}>
      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="sr-only md:not-sr-only md:truncate"><span className="sr-only">Usando a conta de </span>{who}</span>
      <button type="button" onClick={back} disabled={busy} aria-label="Voltar ao super admin" title="Voltar ao super admin"
        className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2 font-semibold hover:opacity-90 disabled:opacity-60"
        style={{ backgroundColor: "#ffffff", color: "#4c1d95" }}>
        <Undo2 className="h-3.5 w-3.5" aria-hidden /><span className="hidden sm:inline">Voltar</span>
      </button>
    </div>
  );
}

/** No cabeçalho das telas do sistema (AppTopBar). */
export function ImpersonationChip() {
  const s = useImpersonation();
  useEffect(() => {
    if (!s.active) return;
    setHeaderChips(1);
    return () => setHeaderChips(-1);
  }, [s.active]);
  return s.active ? <Chip {...s} /> : null;
}

/** Telas sem cabeçalho (pagamento pendente, assistente inicial): o mesmo selo, pequeno, no canto de cima. */
export function ImpersonationBar() {
  const s = useImpersonation();
  const [, render] = useState(0);
  useEffect(() => {
    const l = () => render((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (!s.active || headerChips > 0) return null;
  return <div className="fixed right-3 top-3 z-[100] shadow-lg rounded-full"><Chip {...s} /></div>;
}
