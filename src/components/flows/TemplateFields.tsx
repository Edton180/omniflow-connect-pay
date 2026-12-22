/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Bloco "Modelo do WhatsApp": escolhe um modelo aprovado da conexão oficial e preenche as variáveis.
 * "Novo modelo" cria e manda para aprovação da Meta sem sair do fluxo.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import type { BlockData } from "./flowBlocks";

type Tpl = { name: string; language: string; status: string; category?: string; components?: { type: string; text?: string; format?: string }[] };

const OFFICIAL = ["waba", "whatsapp"];
const body = (t?: Tpl) => (t?.components || []).find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";
const varsOf = (text: string) => Array.from(new Set(Array.from(text.matchAll(/\{\{\s*([\w]+)\s*\}\}/g), (m) => m[1])));
// Só modelos sem mídia e sem variável no cabeçalho: o fluxo preenche apenas o corpo
const plain = (t: Tpl) => {
  const h = (t.components || []).find((c) => String(c.type).toUpperCase() === "HEADER");
  return !h || ((!h.format || String(h.format).toUpperCase() === "TEXT") && !varsOf(h.text || "").length);
};

export function TemplateFields({ d, update, channels }: { d: BlockData; update: (p: Partial<BlockData>) => void; channels: { id: string; name: string; type: string }[] }) {
  const { toast } = useToast();
  const official = channels.filter((c) => OFFICIAL.includes(c.type));
  const [templates, setTemplates] = useState<Tpl[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", category: "UTILITY", text: "", footer: "" });
  const [examples, setExamples] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (channelId: string) => {
    setLoading(true);
    const { data } = await db.functions.invoke("manage-waba-templates", { body: { action: "list", channelId } });
    setTemplates(((data?.templates || []) as Tpl[]).filter(plain));
    setLoading(false);
  }, []);

  useEffect(() => {
    if (d.channel_id) void load(d.channel_id);
  }, [d.channel_id, load]);

  const approved = templates.filter((t) => t.status === "APPROVED");
  const pending = templates.filter((t) => t.status !== "APPROVED");
  const chosen = approved.find((t) => t.name === d.template_name && t.language === (d.template_language || t.language));
  const keys = varsOf(body(chosen));

  const create = async () => {
    const name = draft.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "");
    if (!d.channel_id || !name || !draft.text.trim()) {
      toast({ title: "Preencha o nome e o texto do modelo", variant: "destructive" });
      return;
    }
    const vars = varsOf(draft.text);
    const components: Record<string, unknown>[] = [{ type: "BODY", text: draft.text, ...(vars.length ? { example: { body_text: [vars.map((v) => examples[v] || "exemplo")] } } : {}) }];
    if (draft.footer.trim()) components.push({ type: "FOOTER", text: draft.footer.trim() });
    setSaving(true);
    const { data, error } = await db.functions.invoke("manage-waba-templates", { body: { action: "create", channelId: d.channel_id, templateData: { name, category: draft.category, language: "pt_BR", components } } });
    setSaving(false);
    if (error || data?.success === false) {
      toast({ title: "A Meta recusou o modelo", description: error?.message || data?.error, variant: "destructive" });
      return;
    }
    toast({ title: "Modelo enviado para aprovação", description: "Ele aparece na lista quando a Meta aprovar (em minutos ou até 24 h)." });
    setOpen(false);
    setDraft({ name: "", category: "UTILITY", text: "", footer: "" });
    setExamples({});
    void load(d.channel_id);
  };

  return (
    <div className="space-y-2" data-testid="template-fields">
      <Label>Conexão oficial</Label>
      <Select value={d.channel_id || ""} onValueChange={(v) => update({ channel_id: v, template_name: "", template_language: "", params: {} })}>
        <SelectTrigger><SelectValue placeholder={official.length ? "Escolha a conexão" : "Nenhuma conexão oficial"} /></SelectTrigger>
        <SelectContent>{official.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
      </Select>
      {d.channel_id && (
        <>
          <div className="flex items-center justify-between">
            <Label>Modelo aprovado</Label>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Atualizar modelos" onClick={() => load(d.channel_id!)} disabled={loading}>
                {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              </Button>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setOpen(true)}><Plus className="mr-1 h-3 w-3" />Novo modelo</Button>
            </div>
          </div>
          <Select value={d.template_name ? `${d.template_name}|${d.template_language || ""}` : ""} onValueChange={(v) => { const [name, language] = v.split("|"); update({ template_name: name, template_language: language, params: {} }); }}>
            <SelectTrigger><SelectValue placeholder={approved.length ? "Escolha o modelo" : "Nenhum modelo aprovado"} /></SelectTrigger>
            <SelectContent>
              {approved.map((t) => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</SelectItem>)}
              {/* modelo salvo que a lista não trouxe (conexão fora do ar, modelo apagado na Meta) */}
              {d.template_name && !chosen && <SelectItem value={`${d.template_name}|${d.template_language || ""}`}>{d.template_name} (não encontrado na conexão)</SelectItem>}
            </SelectContent>
          </Select>
          {pending.length > 0 && <p className="text-[11px] text-amber-600">Em análise ou recusados: {pending.map((t) => `${t.name} (${t.status.toLowerCase()})`).join(", ")}</p>}
          {chosen && <p className="whitespace-pre-wrap rounded-md bg-muted p-2 text-xs">{body(chosen)}</p>}
          {keys.map((k) => (
            <div key={k} className="space-y-1">
              <Label className="text-xs">{`Variável {{${k}}}`}</Label>
              <Input value={d.params?.[k] || ""} onChange={(e) => update({ params: { ...(d.params || {}), [k]: e.target.value } })} placeholder="{first_name}, {protocol} ou uma variável do fluxo" />
            </div>
          ))}
        </>
      )}
      <Label>Texto para outras conexões (opcional)</Label>
      <Textarea rows={3} value={d.text || ""} onChange={(e) => update({ text: e.target.value })} placeholder="Enviado quando a conversa não é pela conexão oficial escolhida" />
      <p className="text-[11px] text-muted-foreground">O modelo aprovado sai mesmo depois de 24 h sem resposta do cliente. Cada envio é cobrado pela Meta.</p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Novo modelo do WhatsApp</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Nome (só letras minúsculas, números e _)</Label>
              <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="retorno_orcamento" />
            </div>
            <div className="space-y-1">
              <Label>Categoria</Label>
              <Select value={draft.category} onValueChange={(v) => setDraft({ ...draft, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="UTILITY">Utilidade (avisos, pedidos, atendimento)</SelectItem>
                  <SelectItem value="MARKETING">Marketing (ofertas e novidades)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Texto</Label>
              <Textarea rows={4} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder={"Olá, {{1}}! Seu orçamento {{2}} está pronto. Podemos seguir?"} />
              <p className="text-[11px] text-muted-foreground">Use {"{{1}}"}, {"{{2}}"}... para as partes que mudam. A Meta pede um exemplo de cada.</p>
            </div>
            {varsOf(draft.text).map((v) => (
              <Input key={v} value={examples[v] || ""} onChange={(e) => setExamples({ ...examples, [v]: e.target.value })} placeholder={`Exemplo para {{${v}}}`} />
            ))}
            <div className="space-y-1">
              <Label>Rodapé (opcional)</Label>
              <Input value={draft.footer} onChange={(e) => setDraft({ ...draft, footer: e.target.value })} placeholder="Responda SAIR para não receber mais" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={create} disabled={saving}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Enviar para aprovação</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
