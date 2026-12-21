import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getReadableForeground } from "@/lib/color-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { Loader2, Search, Plus, Pencil, Trash2, Clock, Users, CalendarClock } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BusinessHoursConfig } from "@/components/channels/BusinessHoursConfig";
import { QueueDialog } from "./QueueDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const QueueList = () => {
  const { toast } = useToast();
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading, hasAccess } = useTenantAccess();
  const [queues, setQueues] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedQueue, setSelectedQueue] = useState<any>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [queueToDelete, setQueueToDelete] = useState<any>(null);
  const [hoursQueue, setHoursQueue] = useState<any>(null);

  const fetchQueues = async () => {
    if (!tenantId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await db
        .from("queues")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("name");

      if (error) throw error;
      setQueues(data || []);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar filas",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tenantId) {
      fetchQueues();
    }
  }, [tenantId]);

  const handleCreate = () => {
    setSelectedQueue(null);
    setDialogOpen(true);
  };

  const handleEdit = (queue: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedQueue(queue);
    setDialogOpen(true);
  };

  const handleDeleteClick = (queue: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setQueueToDelete(queue);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!queueToDelete) return;

    try {
      const { error } = await db
        .from("queues")
        .delete()
        .eq("id", queueToDelete.id);

      if (error) throw error;

      toast({
        title: "Fila excluída",
        description: "A fila foi excluída com sucesso.",
      });

      fetchQueues();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir fila",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeleteDialogOpen(false);
      setQueueToDelete(null);
    }
  };

  const filteredQueues = queues.filter(queue =>
    queue.name?.toLowerCase().includes(search.toLowerCase()) ||
    queue.description?.toLowerCase().includes(search.toLowerCase())
  );

  if (tenantLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center h-64">
          <Users className="h-16 w-16 text-muted-foreground mb-4" />
          <p className="text-lg font-medium mb-2">Acesso Restrito</p>
          <p className="text-sm text-muted-foreground">
            Você não tem permissão para acessar esta página.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 flex-wrap">
        {isSuperAdmin && tenants.length > 0 && (
          <TenantSelector
            tenants={tenants}
            value={tenantId}
            onChange={setSelectedTenantId}
          />
        )}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar filas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <Button onClick={handleCreate} disabled={!tenantId}>
          <Plus className="mr-2 h-4 w-4" />
          Nova Fila
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : !tenantId ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center h-64">
            <Users className="h-16 w-16 text-muted-foreground mb-4" />
            <p className="text-lg font-medium mb-2">Selecione uma Empresa</p>
            <p className="text-sm text-muted-foreground">
              Escolha uma empresa para gerenciar as filas de atendimento.
            </p>
          </CardContent>
        </Card>
      ) : filteredQueues.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center h-64">
            <Users className="h-16 w-16 text-muted-foreground mb-4" />
            <p className="text-lg font-medium mb-2">Nenhuma fila encontrada</p>
            <p className="text-sm text-muted-foreground mb-4">
              {search ? "Tente ajustar sua busca" : "Crie sua primeira fila de atendimento"}
            </p>
            {!search && (
              <Button onClick={handleCreate}>
                <Plus className="mr-2 h-4 w-4" />
                Criar Primeira Fila
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredQueues.map((queue) => (
            <Card key={queue.id} className="gradient-card hover-scale">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="h-10 w-10 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: queue.color, color: getReadableForeground(queue.color) }}
                    >
                      <Users className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle className="text-base">{queue.name}</CardTitle>
                      {queue.description && (
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {queue.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" title="Horário da fila" aria-label="Horário da fila" onClick={(e) => { e.stopPropagation(); setHoursQueue(queue); }}>
                      <CalendarClock className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={(e) => handleEdit(queue, e)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={(e) => handleDeleteClick(queue, e)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">SLA</span>
                  <div className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    <span>{queue.sla_minutes} min</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Status</span>
                  <Badge variant={queue.is_active ? "default" : "secondary"}>
                    {queue.is_active ? "Ativa" : "Inativa"}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <QueueDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        queue={selectedQueue}
        tenantId={tenantId}
        onSuccess={fetchQueues}
      />

      <Dialog open={!!hoursQueue} onOpenChange={(o) => !o && setHoursQueue(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Horário da fila {hoursQueue?.name}</DialogTitle>
          </DialogHeader>
          {hoursQueue && <BusinessHoursConfig table="queues" channelId={hoursQueue.id} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a fila <strong>{queueToDelete?.name}</strong>?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
