/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Quem pode usar os disparos (gestão completa, criador de campanhas, sem acesso) e se as
 * campanhas de quem só cria precisam de aprovação antes do envio; e o nível de cada um nos modelos de mensagem.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";

interface User { id: string; name: string; admin: boolean; level: "full" | "creator" | "none"; templates: "full" | "own" | "use" }

export const ACCESS_LABEL: Record<string, string> = {
  full: "Gestão completa",
  creator: "Criador de campanhas",
  none: "Sem acesso",
};

export const TEMPLATE_ACCESS_LABEL: Record<string, string> = {
  full: "Modelos: todos",
  own: "Modelos: os seus",
  use: "Modelos: só usar",
};

export function CampaignPermissions({ tenantId, open, onOpenChange, onSaved }: { tenantId: string | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  const { toast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [approval, setApproval] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !tenantId) return;
    setLoading(true);
    db.functions.invoke("broadcast", { body: { action: "permissions", tenant_id: tenantId } }).then(({ data, error }) => {
      setLoading(false);
      if (error) { toast({ title: "Não foi possível abrir", description: error.message, variant: "destructive" }); return; }
      setUsers(data.users ?? []);
      setApproval(!!data.approval);
    });
  }, [open, tenantId, toast]);

  const save = async () => {
    setSaving(true);
    const { error } = await db.functions.invoke("broadcast", {
      body: { action: "permissions", tenant_id: tenantId, approval, users: users.filter((u) => !u.admin).map((u) => ({ id: u.id, level: u.level, templates: u.templates })) },
    });
    setSaving(false);
    if (error) { toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Permissões salvas" });
    onSaved?.();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Permissões dos disparos</DialogTitle>
          <DialogDescription>
            Gestão completa cria, dispara, aprova, pausa, cancela, exporta e arquiva qualquer campanha. Criador de campanhas cria e
            cuida só das próprias. Nos modelos de mensagem, "os seus" cria e edita só os próprios e "só usar" usa os prontos.
            Administradores sempre têm acesso completo.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
          <div>
            <Label htmlFor="broadcast-approval">Aprovar antes de enviar</Label>
            <p className="text-xs text-muted-foreground">Campanhas de quem é criador esperam um gestor aprovar ou recusar.</p>
          </div>
          <Switch id="broadcast-approval" checked={approval} onCheckedChange={setApproval} />
        </div>
        {loading ? (
          <div className="py-6 text-center"><Loader2 className="h-5 w-5 animate-spin inline" /></div>
        ) : (
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-2 border rounded-md p-2">
                <span className="text-sm truncate">{u.name}</span>
                {u.admin ? (
                  <Badge variant="secondary">Administrador · {ACCESS_LABEL.full}</Badge>
                ) : (
                  <div className="flex flex-wrap gap-1.5 justify-end">
                    <Select value={u.level} onValueChange={(v) => setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, level: v as User["level"] } : x)))}>
                      <SelectTrigger className="w-[190px] h-8" aria-label={`Disparos de ${u.name}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(ACCESS_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={u.templates} onValueChange={(v) => setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, templates: v as User["templates"] } : x)))}>
                      <SelectTrigger className="w-[190px] h-8" aria-label={`Modelos de ${u.name}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(TEMPLATE_ACCESS_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving || loading}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
