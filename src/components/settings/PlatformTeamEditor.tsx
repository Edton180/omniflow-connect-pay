import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";

type Area = { key: string; label: string; description: string };
type Member = { id: string; full_name: string | null; email: string; is_active: boolean; roles: string[]; areas: string[] };

/**
 * Equipe da Empresa Master: o super admin escolhe o que cada pessoa da empresa dele pode fazer na
 * plataforma (empresas, revenda, suporte, cobrança, site). Servidor e configurações do sistema
 * continuam só com o super admin. Vale sempre para a Empresa Master, qualquer que seja a empresa aberta no topo.
 */
export function PlatformTeamEditor() {
  const { toast } = useToast();
  const [master, setMaster] = useState<string | null>(null);
  const [masterName, setMasterName] = useState("");
  const [areas, setAreas] = useState<Area[]>([]);
  const [members, setMembers] = useState<Member[]>([]);

  useEffect(() => {
    db.functions.invoke("platform-team", { body: { action: "list" } }).then(({ data }) => {
      if (!data?.success) return;
      setMaster(data.master_id);
      setMasterName(data.master_name || "");
      setAreas(data.areas || []);
      setMembers(data.members || []);
    });
  }, []);

  if (!master) return null;

  const toggle = async (m: Member, key: string, on: boolean) => {
    const next = on ? [...new Set([...m.areas, key])] : m.areas.filter((a) => a !== key);
    setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, areas: next } : x)));
    const { data, error } = await db.functions.invoke("platform-team", { body: { action: "set", user_id: m.id, areas: next } });
    if (error || !data?.success) {
      setMembers((prev) => prev.map((x) => (x.id === m.id ? m : x)));
      toast({ title: "Não foi possível salvar", description: error?.message || data?.error, variant: "destructive" });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Equipe da plataforma{masterName ? ` (${masterName})` : ""}</CardTitle>
        <CardDescription>
          Cadastre as pessoas da sua empresa (a Empresa Master) em Usuários (atendentes, supervisores, gerentes) e marque aqui o que cada uma
          também pode fazer na plataforma. Servidor, backup, atualização, domínios e configurações do sistema ficam só com você.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {members.length === 0 && (
          <p className="text-sm text-muted-foreground">Ninguém da sua empresa ainda. Cadastre em Usuários, logo abaixo, e volte aqui.</p>
        )}
        {members.map((m) => (
          <div key={m.id} className="rounded-md border p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="font-medium">{m.full_name || m.email}</span>
              <span className="text-sm text-muted-foreground">{m.email}</span>
              {!m.is_active && <StatusBadge label="Desativado" tone="warning" />}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {areas.map((a) => (
                <label key={a.key} className="flex cursor-pointer items-start gap-2 text-sm" title={a.description}>
                  <Checkbox checked={m.areas.includes(a.key)} onCheckedChange={(v) => toggle(m, a.key, v === true)} aria-label={`${a.label} para ${m.full_name || m.email}`} />
                  <span>
                    {a.label}
                    <span className="block text-xs text-muted-foreground">{a.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
