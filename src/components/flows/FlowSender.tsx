/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Botão "Flow" do atendimento: envia um WhatsApp Flow do número da conversa (waba-flows › send).
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { FormInput, Loader2 } from "lucide-react";

export type FlowItem = { id: string; name: string; status: string; body: string | null; meta_flow_id?: string | null; cta?: string | null; definition?: { screens?: { id?: string }[] } | null };

export function useWabaFlows(tenantId?: string | null, channelId?: string | null, enabled = true) {
  const [list, setList] = useState<FlowItem[] | null>(null);
  useEffect(() => {
    if (!enabled || !tenantId) return;
    let alive = true;
    setList(null);
    db.functions.invoke("waba-flows", { body: { action: "list", tenant_id: tenantId, channel_id: channelId || undefined } }).then(({ data, error }) => {
      if (!alive) return;
      const rows = error ? [] : ((data?.flows ?? []) as FlowItem[]);
      setList(rows.filter((f) => f.status === "PUBLISHED" || f.status === "DRAFT"));
    });
    return () => { alive = false; };
  }, [tenantId, channelId, enabled]);
  return list;
}

export function FlowSender({ ticket, onSent, windowOpen }: { ticket: { id: string; tenant_id: string; channel_id: string }; onSent: () => void; windowOpen: boolean }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useWabaFlows(ticket.tenant_id, ticket.channel_id, open);
  const flow = list?.find((f) => f.id === pick);

  const send = async () => {
    if (!flow) return;
    setBusy(true);
    const { error } = await db.functions.invoke("waba-flows", { body: { action: "send", id: flow.id, ticket_id: ticket.id, message: message.trim() || undefined } });
    setBusy(false);
    if (error) return toast.error("Não foi possível enviar o Flow", { description: error.message });
    toast.success("Flow enviado para a fila do WhatsApp.");
    setOpen(false);
    setPick("");
    setMessage("");
    onSent();
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={!windowOpen} onClick={() => setOpen(true)} title={windowOpen ? "Enviar um formulário (WhatsApp Flow)" : "Flow só pode ser enviado com a janela de 24 h aberta"}>
        <FormInput className="h-4 w-4 mr-1" />Flow
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar WhatsApp Flow</DialogTitle>
            <DialogDescription>O cliente recebe um botão que abre o formulário dentro do WhatsApp. A resposta chega nesta conversa.</DialogDescription>
          </DialogHeader>
          {list === null ? <Loader2 className="h-5 w-5 animate-spin" /> : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum Flow neste número. Crie em Ferramentas › WhatsApp Flows.</p>
          ) : (
            <div className="space-y-3">
              <Select value={pick} onValueChange={(v) => { setPick(v); setMessage(list.find((f) => f.id === v)?.body ?? ""); }}>
                <SelectTrigger><SelectValue placeholder="Escolha o Flow" /></SelectTrigger>
                <SelectContent>
                  {list.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}{f.status === "DRAFT" ? " (rascunho, só para teste)" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
              {flow && (
                <div className="space-y-1">
                  <Label>Mensagem que acompanha o botão</Label>
                  <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={send} disabled={!flow || busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
