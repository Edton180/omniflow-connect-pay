import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Loader2, Users } from "lucide-react";

interface QueueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  queue?: any;
  tenantId?: string | null;
  onSuccess: () => void;
}

export const QueueDialog = ({ open, onOpenChange, queue, tenantId, onSuccess }: QueueDialogProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    color: "#8B5CF6",
    sla_minutes: 30,
    is_active: true,
    routing_message: "Você foi direcionado para: {queue_name}",
    distribution_mode: "manual",
    max_tickets_per_agent: null as number | null,
    overflow_minutes: null as number | null,
  });
  const [tenantUsers, setTenantUsers] = useState<any[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  useEffect(() => {
    if (open && tenantId) {
      // Fetch tenant users
      db.from("profiles").select("id, full_name").eq("tenant_id", tenantId).then(({ data }) => setTenantUsers(data || []));
      // Fetch existing queue members
      if (queue?.id) {
        db.from("queue_members").select("user_id").eq("queue_id", queue.id).then(({ data }) => setSelectedMembers((data || []).map((m: any) => m.user_id)));
      } else {
        setSelectedMembers([]);
      }
    }
  }, [open, tenantId, queue?.id]);

  useEffect(() => {
    if (queue) {
      setFormData({
        name: queue.name || "",
        description: queue.description || "",
        color: queue.color || "#8B5CF6",
        sla_minutes: queue.sla_minutes || 30,
        is_active: queue.is_active ?? true,
        routing_message: queue.routing_message || "Você foi direcionado para: {queue_name}",
        distribution_mode: queue.distribution_mode || "manual",
        max_tickets_per_agent: queue.max_tickets_per_agent ?? null,
        overflow_minutes: queue.overflow_minutes ?? null,
      });
    } else {
      setFormData({
        name: "",
        description: "",
        color: "#8B5CF6",
        sla_minutes: 30,
        is_active: true,
        routing_message: "Você foi direcionado para: {queue_name}",
        distribution_mode: "manual",
        max_tickets_per_agent: null,
        overflow_minutes: null,
      });
    }
  }, [queue, open]);

  const toggleMember = (userId: string) => {
    setSelectedMembers((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!tenantId) {
      toast({
        title: "Erro",
        description: "Nenhuma empresa selecionada",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      const dataToSave = {
        ...formData,
        tenant_id: tenantId,
      };

      let savedQueueId: string | null = null;

      if (queue) {
        const { error } = await db
          .from("queues")
          .update(dataToSave)
          .eq("id", queue.id);

        if (error) throw error;
        savedQueueId = queue.id;

        toast({
          title: "Fila atualizada",
          description: "A fila foi atualizada com sucesso.",
        });
      } else {
        const { data: insertedData, error } = await db
          .from("queues")
          .insert([dataToSave])
          .select("id");

        if (error) throw error;
        savedQueueId = insertedData?.[0]?.id || null;

        toast({
          title: "Fila criada",
          description: "A fila foi criada com sucesso.",
        });
      }

      // Save queue members
      if (savedQueueId) {
        await db.from("queue_members").delete().eq("queue_id", savedQueueId);
        if (selectedMembers.length > 0) {
          await db.from("queue_members").insert(
            selectedMembers.map((userId) => ({ queue_id: savedQueueId!, user_id: userId, tenant_id: tenantId! }))
          );
        }
      }

      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{queue ? "Editar Fila" : "Nova Fila"}</DialogTitle>
          <DialogDescription>
            {queue ? "Atualize as informações da fila" : "Cadastre uma nova fila de atendimento"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nome *</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="routing_message">Mensagem de Direcionamento</Label>
            <Textarea
              id="routing_message"
              value={formData.routing_message}
              onChange={(e) => setFormData({ ...formData, routing_message: e.target.value })}
              rows={2}
              placeholder="Você foi direcionado para: {queue_name}"
            />
            <p className="text-xs text-muted-foreground">
              Use <code className="bg-muted px-1 py-0.5 rounded">{'{queue_name}'}</code> para incluir o nome da opção selecionada
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="color">Cor</Label>
              <Input
                id="color"
                type="color"
                value={formData.color}
                onChange={(e) => setFormData({ ...formData, color: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="sla_minutes">SLA (minutos)</Label>
              <Input
                id="sla_minutes"
                type="number"
                min="1"
                value={formData.sla_minutes}
                onChange={(e) => setFormData({ ...formData, sla_minutes: parseInt(e.target.value) })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Distribuição</Label>
              <Select value={formData.distribution_mode} onValueChange={(v) => setFormData({ ...formData, distribution_mode: v })}>
                <SelectTrigger aria-label="Distribuição"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manual (quem aceitar)</SelectItem>
                  <SelectItem value="round_robin">Rodízio</SelectItem>
                  <SelectItem value="least_busy">Menor carga</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="max_tickets_per_agent">Limite por atendente</Label>
              <Input
                id="max_tickets_per_agent"
                type="number"
                min="1"
                placeholder="Sem limite"
                disabled={formData.distribution_mode === "manual"}
                value={formData.max_tickets_per_agent ?? ""}
                onChange={(e) => setFormData({ ...formData, max_tickets_per_agent: e.target.value ? parseInt(e.target.value) : null })}
              />
            </div>
          </div>
          {formData.distribution_mode !== "manual" && (
            <>
              <p className="-mt-2 text-xs text-muted-foreground">
                Novos atendimentos vão direto para um membro da fila que esteja online. Sem ninguém online ou com todos no limite, o atendimento espera na fila.
              </p>
              <div className="space-y-2">
                <Label htmlFor="overflow_minutes">Transbordo (minutos offline)</Label>
                <Input
                  id="overflow_minutes"
                  type="number"
                  min="1"
                  placeholder="Desligado"
                  value={formData.overflow_minutes ?? ""}
                  onChange={(e) => setFormData({ ...formData, overflow_minutes: e.target.value ? parseInt(e.target.value) : null })}
                />
                <p className="text-xs text-muted-foreground">
                  Se o responsável ficar offline por esse tempo com o cliente esperando resposta, o atendimento passa para outro membro online da fila, com uma nota interna.
                </p>
              </div>
            </>
          )}

          <div className="flex items-center space-x-2">
            <Switch
              id="is_active"
              checked={formData.is_active}
              onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
            />
            <Label htmlFor="is_active">Fila Ativa</Label>
          </div>

          {/* Queue Members */}
          {tenantUsers.length > 0 && (
            <div className="space-y-2">
              <Label className="flex items-center gap-2"><Users className="h-4 w-4" /> Membros da Fila ({selectedMembers.length})</Label>
              <div className="border rounded-lg max-h-40 overflow-y-auto p-2 space-y-1">
                {tenantUsers.map((user) => (
                  <label key={user.id} className="flex items-center space-x-2 p-1.5 rounded hover:bg-muted/50 cursor-pointer">
                    <Checkbox checked={selectedMembers.includes(user.id)} onCheckedChange={() => toggleMember(user.id)} />
                    <span className="text-sm">{user.full_name || "Sem nome"}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Quem atende esta fila. Na distribuição automática, só membros online recebem.</p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={loading || !tenantId}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {queue ? "Atualizar" : "Criar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
