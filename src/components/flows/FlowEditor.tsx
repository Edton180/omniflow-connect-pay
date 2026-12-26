import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow, Background, Controls, addEdge, applyEdgeChanges, applyNodeChanges,
  type Connection, type Edge, type EdgeChange, type NodeChange, type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowLeft, ClipboardPaste, Copy, Download, FlaskConical, LayoutGrid, Loader2, Plus, Save, Sparkles, Trash2, Undo2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { BLOCKS, SummaryContext, autoLayout, nodeTypes, type BlockData, type FlowNode } from "./flowBlocks";
import { TRIGGERS } from "./flowTriggers";
import { FlowTester } from "./FlowTester";
import { TemplateFields } from "./TemplateFields";

export type FlowRow = {
  id: string;
  tenant_id: string;
  name: string;
  is_active: boolean;
  trigger_type: string | null;
  trigger_value: string | null;
  trigger_options?: { match?: "exact" | "contains" } | null;
  channel_ids: string[] | null;
  nodes: FlowNode[] | null;
  edges: Edge[] | null;
};

type Snapshot = { nodes: FlowNode[]; edges: Edge[] };

/** Blocos copiados ficam no navegador: dá para colar em outro fluxo, até em outra aba. */
const CLIPBOARD = "omniflow:flow-clipboard";

const VARS = "{name} {first_name} {greeting} {protocol} {email} {phone}";

/** Editor visual: blocos ligados por setas; o servidor segue o desenho (FlowRunner). */
export function FlowEditor({ flow, onBack }: { flow: FlowRow; onBack: () => void }) {
  const { toast } = useToast();
  const [nodes, setNodes] = useState<FlowNode[]>(flow.nodes?.length ? flow.nodes : [{ id: "start", type: "start", position: { x: 0, y: 0 }, data: {} }]);
  const [edges, setEdges] = useState<Edge[]>(flow.edges || []);
  const [meta, setMeta] = useState({ name: flow.name, is_active: flow.is_active, trigger_type: flow.trigger_type || "new_ticket", trigger_value: flow.trigger_value || "", trigger_options: flow.trigger_options || {}, channel_ids: flow.channel_ids || [] });
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [queues, setQueues] = useState<{ id: string; name: string }[]>([]);
  const [agents, setAgents] = useState<{ id: string; full_name: string }[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string; type: string }[]>([]);
  const [aiAgents, setAiAgents] = useState<{ id: string; name: string }[]>([]);
  const [flows, setFlows] = useState<{ id: string; name: string }[]>([]);
  const [columns, setColumns] = useState<{ id: string; name: string }[]>([]);
  const [forms, setForms] = useState<{ id: string; name: string }[]>([]);
  const [sequences, setSequences] = useState<{ id: string; name: string }[]>([]);
  const history = useRef<Snapshot[]>([]);
  const rf = useRef<ReactFlowInstance<FlowNode, Edge> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const [q, a, c, ai, f, col, wf, sq] = await Promise.all([
        db.from("queues").select("id, name, is_active").eq("tenant_id", flow.tenant_id).order("name"),
        db.from("profiles").select("id, full_name").eq("tenant_id", flow.tenant_id).order("full_name"),
        db.from("channels").select("id, name, type").eq("tenant_id", flow.tenant_id).order("name"),
        db.functions.invoke("ai-agents", { body: { action: "list", tenant_id: flow.tenant_id } }),
        db.from("flows").select("id, name").eq("tenant_id", flow.tenant_id).neq("id", flow.id).order("name"),
        db.from("crm_columns").select("id, name, pipeline:crm_pipelines(name, deleted_at)").eq("tenant_id", flow.tenant_id).order("position"),
        db.functions.invoke("waba-flows", { body: { action: "list", tenant_id: flow.tenant_id } }),
        db.from("sequences").select("id, name").eq("tenant_id", flow.tenant_id).order("name"),
      ]);
      setSequences(sq.data || []);
      setForms(wf.data?.flows ?? []);
      // Etapas de todos os painéis ativos, com o nome do painel na frente
      setColumns((col.data || [])
        .filter((x: { pipeline?: { deleted_at: string | null } | null }) => !x.pipeline?.deleted_at)
        .map((x: { id: string; name: string; pipeline?: { name: string } | null }) => ({ id: x.id, name: x.pipeline ? `${x.pipeline.name} › ${x.name}` : x.name })));
      setAiAgents(ai.data?.agents ?? []);
      setFlows(f.data || []);
      setQueues((q.data || []).filter((x: { is_active: boolean | null }) => x.is_active !== false));
      setAgents(a.data || []);
      setChannels(c.data || []);
    })();
  }, [flow.tenant_id]);

  const ctx = useMemo(() => ({
    queues: Object.fromEntries(queues.map((q) => [q.id, q.name])),
    agents: Object.fromEntries(agents.map((a) => [a.id, a.full_name])),
    aiAgents: Object.fromEntries(aiAgents.map((a) => [a.id, a.name])),
    flows: Object.fromEntries(flows.map((f) => [f.id, f.name])),
    columns: Object.fromEntries(columns.map((c) => [c.id, c.name])),
    forms: Object.fromEntries(forms.map((f) => [f.id, f.name])),
    sequences: Object.fromEntries(sequences.map((s) => [s.id, s.name])),
  }), [queues, agents, aiAgents, flows, columns, forms, sequences]);

  /** Guarda o estado atual antes de uma mudança, para o Desfazer. */
  const remember = useCallback(() => {
    history.current = [...history.current.slice(-49), { nodes, edges }];
  }, [nodes, edges]);

  const undo = () => {
    const last = history.current.pop();
    if (last) {
      setNodes(last.nodes);
      setEdges(last.edges);
    }
  };

  const onNodesChange = useCallback((changes: NodeChange<FlowNode>[]) => {
    // Início não sai do quadro: o fluxo sempre começa por ele
    const allowed = changes.filter((c) => !(c.type === "remove" && nodes.find((n) => n.id === c.id)?.type === "start"));
    if (allowed.some((c) => c.type === "remove")) remember();
    setNodes((ns) => applyNodeChanges(allowed, ns));
  }, [nodes, remember]);

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    if (changes.some((c) => c.type === "remove")) remember();
    setEdges((es) => applyEdgeChanges(changes, es));
  }, [remember]);

  const onConnect = useCallback((c: Connection) => {
    remember();
    // Cada saída leva a um bloco só: ligar de novo troca o destino
    setEdges((es) => addEdge({ ...c, id: crypto.randomUUID() }, es.filter((e) => !(e.source === c.source && (e.sourceHandle || null) === (c.sourceHandle || null)))));
  }, [remember]);

  const add = (type: string) => {
    remember();
    const center = rf.current?.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 }) || { x: 0, y: 0 };
    const id = crypto.randomUUID();
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { id, type, position: { x: center.x - 120 + Math.random() * 40, y: center.y - 40 + Math.random() * 40 }, data: BLOCKS[type].initial(), selected: true }]);
    setSelected(id);
  };

  const update = (patch: Partial<BlockData>) => {
    setNodes((ns) => ns.map((n) => (n.id === selected ? { ...n, data: { ...n.data, ...patch } } : n)));
  };

  const removeSelected = () => {
    const node = nodes.find((n) => n.id === selected);
    if (!node || node.type === "start") return;
    remember();
    setNodes((ns) => ns.filter((n) => n.id !== node.id));
    setEdges((es) => es.filter((e) => e.source !== node.id && e.target !== node.id));
    setSelected(null);
  };

  // Precisa ser estável e só mudar o estado quando a seleção muda: o quadro chama isto a cada render
  const onSelectionChange = useCallback(({ nodes: sel }: { nodes: FlowNode[] }) => {
    setSelected(sel.length === 1 ? sel[0].id : null);
    const ids = sel.map((n) => n.id);
    setPicked((old) => (old.length === ids.length && old.every((id, i) => id === ids[i]) ? old : ids));
  }, []);

  /** Copia os blocos selecionados (Shift + arrastar seleciona vários) e as ligações entre eles. */
  const copyBlocks = useCallback(() => {
    const ids = new Set(picked.length ? picked : selected ? [selected] : []);
    const chosen = nodes.filter((n) => ids.has(n.id) && n.type !== "start");
    if (!chosen.length) {
      toast({ title: "Selecione os blocos para copiar", description: "Clique num bloco; Ctrl + clique ou Shift + arrastar pega vários." });
      return;
    }
    const keep = new Set(chosen.map((n) => n.id));
    const links = edges.filter((e) => keep.has(e.source) && keep.has(e.target));
    localStorage.setItem(CLIPBOARD, JSON.stringify({ nodes: chosen.map(({ id, type, position, data }) => ({ id, type, position, data })), edges: links.map(({ source, target, sourceHandle }) => ({ source, target, sourceHandle: sourceHandle || null })) }));
    toast({ title: chosen.length === 1 ? "Bloco copiado" : `${chosen.length} blocos copiados`, description: "Cole neste ou em outro fluxo com Colar (Ctrl+V)." });
  }, [nodes, edges, picked, selected, toast]);

  const pasteBlocks = useCallback(() => {
    type Clip = { nodes: FlowNode[]; edges: { source: string; target: string; sourceHandle: string | null }[] };
    const data = ((): Clip | null => {
      try {
        return JSON.parse(localStorage.getItem(CLIPBOARD) || "null");
      } catch {
        return null;
      }
    })();
    const valid = (data?.nodes || []).filter((n) => n.type && BLOCKS[n.type] && n.type !== "start");
    if (!valid.length) {
      toast({ title: "Nada copiado ainda", description: "Selecione blocos e clique em Copiar." });
      return;
    }
    remember();
    const ids = new Map(valid.map((n) => [n.id, crypto.randomUUID()]));
    const fresh = valid.map((n) => ({ ...n, id: ids.get(n.id)!, position: { x: n.position.x + 60, y: n.position.y + 60 }, data: JSON.parse(JSON.stringify(n.data)), selected: true }));
    const links = (data?.edges || []).filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => ({ id: crypto.randomUUID(), source: ids.get(e.source)!, target: ids.get(e.target)!, sourceHandle: e.sourceHandle }));
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), ...fresh]);
    setEdges((es) => [...es, ...links]);
    toast({ title: fresh.length === 1 ? "Bloco colado" : `${fresh.length} blocos colados`, description: "Ligue os blocos colados ao resto do fluxo." });
  }, [remember, toast]);

  // Ctrl+C / Ctrl+V no quadro (fora dos campos de texto)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!(e.ctrlKey || e.metaKey) || el?.closest("input, textarea, [contenteditable=true]")) return;
      if (e.key.toLowerCase() === "c" && !window.getSelection()?.toString()) { e.preventDefault(); copyBlocks(); }
      if (e.key.toLowerCase() === "v") { e.preventDefault(); pasteBlocks(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copyBlocks, pasteBlocks]);

  /** Pede à IA 5 jeitos de dizer a mensagem do bloco selecionado. */
  const generateVariations = async (text: string) => {
    if (!text.trim()) {
      toast({ title: "Escreva a mensagem primeiro", variant: "destructive" });
      return;
    }
    setGenerating(true);
    const { data, error } = await db.functions.invoke("ai-suggestions", { body: { action: "variations", tenant_id: flow.tenant_id, messages: [{ role: "user", content: text }] } });
    setGenerating(false);
    const list: string[] = data?.variations || [];
    if (error || !list.length) {
      toast({ title: "Não foi possível gerar as variações", description: error?.message || data?.error || "Confira os provedores em Chatbot › Provedores de IA.", variant: "destructive" });
      return;
    }
    update({ variations: list });
    toast({ title: `${list.length} variações criadas`, description: "Revise e ajuste antes de salvar." });
  };

  const organize = () => {
    remember();
    setNodes((ns) => autoLayout(ns, edges));
    setTimeout(() => rf.current?.fitView({ padding: 0.2, maxZoom: 1 }), 50);
  };

  const problems = useMemo(() => {
    const list: string[] = [];
    for (const n of nodes) {
      const d = n.data;
      if (n.type !== "start" && !edges.some((e) => e.target === n.id)) list.push(`"${BLOCKS[n.type!]?.label}" não está ligado a nada`);
      if (n.type === "queue" && !d.queue_id) list.push("Transferir para fila: escolha a fila");
      if (n.type === "agent" && !d.agent_id) list.push("Transferir para atendente: escolha o atendente");
      if (n.type === "menu" && !d.source_url && !(d.options || []).length) list.push("Menu sem opções");
      if (n.type === "menu" && d.source_url && !/^https?:\/\//.test(d.source_url)) list.push("Menu de outro sistema: o endereço começa com http ou https");
      if (n.type === "template" && (!d.channel_id || !d.template_name) && !(d.text || "").trim()) list.push("Modelo do WhatsApp: escolha a conexão e o modelo");
      if (n.type === "media" && !d.url) list.push("Arquivo ou mídia: falta o endereço do arquivo");
      if (n.type === "location" && (!d.latitude || !d.longitude)) list.push("Localização: faltam as coordenadas");
      if (n.type === "contact" && !d.phone) list.push("Cartão de contato: falta o telefone");
      if (n.type === "pix" && !d.key) list.push("Cobrança Pix: falta a chave");
      if (n.type === "ai" && !d.ai_agent_id) list.push("Transferir para IA: escolha o agente");
      if (n.type === "subflow" && !d.flow_id) list.push("Ir para outro fluxo: escolha o fluxo");
      if (n.type === "hours" && !(d.days || []).length) list.push("Horário: marque ao menos um dia");
      if (n.type === "webhook" && !/^https?:\/\//.test(d.url || "")) list.push("Webhook: informe o endereço (http ou https)");
      if (n.type === "waba_form" && !d.flow_id) list.push("Formulário do WhatsApp: escolha o formulário");
      if (n.type === "sequence" && !d.sequence_id) list.push("Inscrever em sequência: escolha a sequência");
      if (n.type === "crm" && !d.column_id) list.push("Oportunidade no CRM: escolha a coluna");
      if ((n.type === "note" || n.type === "schedule" || n.type === "ai_reply") && !(d.text || "").trim()) list.push(`${BLOCKS[n.type!].label}: falta o texto`);
    }
    if (meta.trigger_type === "keyword" && !meta.trigger_value.trim()) list.push("Informe as palavras que iniciam o fluxo");
    if (meta.trigger_type === "ad" && !meta.channel_ids.length) list.push("Anúncio: confira as conexões (vale para WhatsApp oficial e por QR Code)");
    return list;
  }, [nodes, edges, meta]);

  const save = async () => {
    if (!meta.name.trim()) {
      toast({ title: "Dê um nome ao fluxo", variant: "destructive" });
      return;
    }
    setSaving(true);
    const clean = nodes.map(({ id, type, position, data }) => ({ id, type, position, data }));
    const lines = edges.map(({ id, source, target, sourceHandle }) => ({ id, source, target, sourceHandle: sourceHandle || null }));
    const { error } = await db.from("flows").update({ ...meta, name: meta.name.trim(), nodes: clean, edges: lines, updated_at: new Date().toISOString() }).eq("id", flow.id);
    setSaving(false);
    toast(error ? { title: "Não foi possível salvar", description: error.message, variant: "destructive" } : { title: "Fluxo salvo" });
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ name: meta.name, trigger_type: meta.trigger_type, trigger_value: meta.trigger_value, trigger_options: meta.trigger_options, nodes, edges }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${meta.name || "fluxo"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.nodes) || !Array.isArray(data.edges) || !data.nodes.some((n: FlowNode) => n.type === "start")) throw new Error("Arquivo sem blocos ou sem Início");
      const valid = data.nodes.filter((n: FlowNode) => n.type && BLOCKS[n.type]);
      remember();
      setNodes(valid);
      setEdges(data.edges);
      setTimeout(() => rf.current?.fitView({ padding: 0.2, maxZoom: 1 }), 50);
      toast({ title: "Fluxo importado", description: "Confira e clique em Salvar." });
    } catch (e) {
      toast({ title: "Arquivo inválido", description: (e as Error).message, variant: "destructive" });
    }
  };

  const node = nodes.find((n) => n.id === selected);
  const d = node?.data || {};
  const groups = ["Mensagens", "Perguntas", "Lógica", "Atendimento", "Integrações"] as const;

  return (
    <div className="flex h-[calc(100vh-8rem)] min-h-[560px] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" />Fluxos</Button>
        <Input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} className="h-9 w-64 font-semibold" aria-label="Nome do fluxo" />
        <label className="flex items-center gap-2 text-sm"><Switch checked={meta.is_active} onCheckedChange={(v) => setMeta({ ...meta, is_active: v })} />Ativo</label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={undo} disabled={!history.current.length}><Undo2 className="mr-1 h-4 w-4" />Desfazer</Button>
          <Button variant="outline" size="sm" onClick={copyBlocks} title="Copiar blocos selecionados (Ctrl+C)"><Copy className="mr-1 h-4 w-4" />Copiar</Button>
          <Button variant="outline" size="sm" onClick={pasteBlocks} title="Colar blocos copiados deste ou de outro fluxo (Ctrl+V)"><ClipboardPaste className="mr-1 h-4 w-4" />Colar</Button>
          <Button variant="outline" size="sm" onClick={organize}><LayoutGrid className="mr-1 h-4 w-4" />Organizar</Button>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="mr-1 h-4 w-4" />Importar</Button>
          <Button variant="outline" size="sm" onClick={exportJson}><Download className="mr-1 h-4 w-4" />Exportar</Button>
          <Button variant="outline" size="sm" onClick={() => setTesting(true)} title="Conversar com o fluxo como se fosse o cliente, sem enviar nada"><FlaskConical className="mr-1 h-4 w-4" />Testar</Button>
          <Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}Salvar</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ""; }} />
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[220px_1fr_280px]">
        <aside className="space-y-3 overflow-y-auto rounded-xl border bg-card p-3">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
              {Object.entries(BLOCKS).filter(([k, b]) => b.group === g && k !== "start").map(([k, b]) => (
                <button key={k} type="button" onClick={() => add(k)} className="mb-1 flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
                  <b.icon className="h-4 w-4 shrink-0" style={{ color: b.color }} />
                  <span className="truncate" title={b.label}>{b.label}</span>
                  <Plus className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          ))}
        </aside>

        <div className="min-h-[400px] overflow-hidden rounded-xl border bg-muted/30">
          <SummaryContext.Provider value={ctx}>
            <ReactFlow<FlowNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeDragStart={remember}
              onSelectionChange={onSelectionChange}
              onInit={(inst) => { rf.current = inst; }}
              defaultEdgeOptions={{ animated: true, style: { strokeWidth: 2 } }}
              deleteKeyCode={["Delete", "Backspace"]}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </SummaryContext.Provider>
        </div>

        <aside className="space-y-3 overflow-y-auto rounded-xl border bg-card p-3 text-sm">
          {!node ? (
            <>
              <p className="font-semibold">Quando o fluxo começa</p>
              <Select value={meta.trigger_type} onValueChange={(v) => setMeta({ ...meta, trigger_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(TRIGGERS).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
              {meta.trigger_type === "new_ticket" && <p className="text-[11px] text-muted-foreground">Dentro do horário de atendimento da conexão.</p>}
              {meta.trigger_type === "keyword" && (
                <>
                  <Input value={meta.trigger_value} onChange={(e) => setMeta({ ...meta, trigger_value: e.target.value })} placeholder="Palavras separadas por vírgula (ex.: promoção, cupom)" />
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox checked={meta.trigger_options.match === "contains"} onCheckedChange={(v) => setMeta({ ...meta, trigger_options: { ...meta.trigger_options, match: v ? "contains" : "exact" } })} />
                    Vale também com a palavra no meio da frase
                  </label>
                </>
              )}
              {meta.trigger_type === "ad" && (
                <>
                  <Input value={meta.trigger_value} onChange={(e) => setMeta({ ...meta, trigger_value: e.target.value })} placeholder="Números dos anúncios (opcional, separados por vírgula)" />
                  <p className="text-[11px] text-muted-foreground">Conversa que começa pelo botão "Enviar mensagem" de um anúncio do Facebook ou do Instagram. Vazio = qualquer anúncio. O número do anúncio aparece no Gerenciador de Anúncios.</p>
                </>
              )}
              {meta.trigger_type === "off_hours" && <p className="text-[11px] text-muted-foreground">Substitui o aviso de fora do horário da conexão. Use para colher o pedido e dizer quando a equipe responde. Feriados contam como fora do horário.</p>}
              <p className="pt-2 font-semibold">Conexões</p>
              <p className="text-xs text-muted-foreground">Nenhuma marcada = vale para todas.</p>
              {channels.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <Checkbox checked={meta.channel_ids.includes(c.id)} onCheckedChange={(v) => setMeta({ ...meta, channel_ids: v ? [...meta.channel_ids, c.id] : meta.channel_ids.filter((x) => x !== c.id) })} />
                  {c.name} <span className="text-xs text-muted-foreground">({c.type})</span>
                </label>
              ))}
              <p className="pt-2 font-semibold">Avisos</p>
              {problems.length ? problems.map((p, i) => <p key={i} className="text-xs text-amber-600">⚠️ {p}</p>) : <p className="text-xs text-emerald-600">✓ Tudo ligado</p>}
              <p className="pt-2 text-xs text-muted-foreground">Clique num bloco para editar. Arraste da bolinha de saída até outro bloco para ligar. Delete apaga o que estiver selecionado.</p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="font-semibold">{BLOCKS[node.type!]?.label}</p>
                {node.type !== "start" && <Button variant="ghost" size="icon" onClick={removeSelected} aria-label="Apagar bloco"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
              </div>

              {node.type === "start" && (
                <div className="space-y-1">
                  <Label>Número de teste (opcional)</Label>
                  <Input value={d.test_phone || ""} onChange={(e) => update({ test_phone: e.target.value })} placeholder="5511999990000" />
                  <p className="text-xs text-muted-foreground">Preenchido, o fluxo só responde a esse número. Apague para liberar para todos.</p>
                </div>
              )}

              {["message", "question", "menu", "queue", "agent", "end", "pix", "ai", "stop_bot", "ai_reply", "note", "schedule", "task", "waba_form"].includes(node.type!) && (
                <div className="space-y-1">
                  <Label>{node.type === "question" ? "Pergunta" : node.type === "ai_reply" ? "Pedido para a IA" : node.type === "note" ? "Anotação" : node.type === "task" ? "Título da tarefa" : "Mensagem"}</Label>
                  <Textarea rows={4} value={d.text || ""} onChange={(e) => update({ text: e.target.value })} />
                  <p className="text-[11px] text-muted-foreground">Variáveis: {VARS}{node.type === "queue" ? " {queue_name}" : ""} e as do fluxo, como {"{nome}"}.</p>
                </div>
              )}

              {node.type === "message" && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label>Variações (opcional)</Label>
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => generateVariations(d.text || "")} disabled={generating}>
                      {generating ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Sparkles className="mr-1 h-3 w-3" />}Gerar 5 com IA
                    </Button>
                  </div>
                  {(d.variations || []).map((v, i) => (
                    <div key={i} className="flex gap-1">
                      <Textarea rows={2} value={v} onChange={(e) => update({ variations: (d.variations || []).map((x, j) => (j === i ? e.target.value : x)) })} />
                      <Button variant="ghost" size="icon" aria-label="Remover variação" onClick={() => update({ variations: (d.variations || []).filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  {(d.variations || []).length < 10 && <Button variant="outline" size="sm" onClick={() => update({ variations: [...(d.variations || []), ""] })}><Plus className="mr-1 h-4 w-4" />Variação</Button>}
                  <p className="text-[11px] text-muted-foreground">A cada envio sai um texto sorteado entre a mensagem e as variações, para não parecer robô.</p>
                </div>
              )}

              {node.type === "media" && (
                <>
                  <Label>Tipo</Label>
                  <Select value={d.media_type || "image"} onValueChange={(v) => update({ media_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="image">Imagem</SelectItem>
                      <SelectItem value="video">Vídeo</SelectItem>
                      <SelectItem value="audio">Áudio</SelectItem>
                      <SelectItem value="document">Documento</SelectItem>
                    </SelectContent>
                  </Select>
                  <Label>Endereço do arquivo</Label>
                  <Input value={d.url || ""} onChange={(e) => update({ url: e.target.value })} placeholder="https://..." />
                  <Label>Legenda</Label>
                  <Input value={d.caption || ""} onChange={(e) => update({ caption: e.target.value })} />
                </>
              )}

              {(node.type === "question" || node.type === "menu") && (
                <div className="space-y-1">
                  <Label>Guardar a resposta como</Label>
                  <Input value={d.variable || ""} onChange={(e) => update({ variable: e.target.value })} placeholder={node.type === "menu" ? "setor (opcional)" : "nome"} />
                </div>
              )}

              {node.type === "question" && (
                <>
                  <Label>Salvar também no contato</Label>
                  <Select value={d.save_to || "none"} onValueChange={(v) => update({ save_to: v === "none" ? "" : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Não salvar</SelectItem>
                      <SelectItem value="name">Nome</SelectItem>
                      <SelectItem value="email">E-mail</SelectItem>
                      <SelectItem value="phone">Telefone</SelectItem>
                      {d.save_to?.startsWith("custom:") && <SelectItem value={d.save_to}>Campo personalizado: {d.save_to.slice(7)}</SelectItem>}
                      <SelectItem value="custom">Campo personalizado…</SelectItem>
                    </SelectContent>
                  </Select>
                  {d.save_to?.startsWith("custom") && (
                    <Input value={d.save_to.slice(7)} onChange={(e) => update({ save_to: `custom:${e.target.value}` })} placeholder="Nome do campo (ex.: cpf)" />
                  )}
                  <Label>Validar a resposta</Label>
                  <Select value={d.validate || "none"} onValueChange={(v) => update({ validate: v === "none" ? "" : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Aceitar qualquer resposta</SelectItem>
                      <SelectItem value="email">E-mail</SelectItem>
                      <SelectItem value="phone">Telefone</SelectItem>
                      <SelectItem value="cpf">CPF</SelectItem>
                      <SelectItem value="cnpj">CNPJ</SelectItem>
                      <SelectItem value="number">Número</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Resposta inválida pede de novo; na terceira, chama um atendente.</p>
                </>
              )}

              {node.type === "menu" && (
                <div className="space-y-1 rounded-md border p-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox checked={d.source_url !== undefined} onCheckedChange={(v) => update(v ? { source_url: "https://", source_path: "", source_label: "name", source_value: "id" } : { source_url: undefined, source_path: undefined, source_label: undefined, source_value: undefined })} />
                    Opções de outro sistema
                  </label>
                  {d.source_url !== undefined && (
                    <>
                      <Input value={d.source_url} onChange={(e) => update({ source_url: e.target.value })} placeholder="https://api.suaempresa.com/horarios?cidade={cidade}" />
                      <Input value={d.source_path || ""} onChange={(e) => update({ source_path: e.target.value })} placeholder="Onde está a lista no JSON, ex.: data.items (vazio = a resposta é a lista)" />
                      <div className="grid grid-cols-2 gap-2">
                        <Input value={d.source_label || ""} onChange={(e) => update({ source_label: e.target.value })} placeholder="Campo do texto (name)" />
                        <Input value={d.source_value || ""} onChange={(e) => update({ source_value: e.target.value })} placeholder="Campo do valor (id)" />
                      </div>
                      <p className="text-[11px] text-muted-foreground">Na hora do menu o robô busca a lista (GET, até 30 itens) e mostra cada item como opção. A escolha fica na variável e o valor em variável_valor (ex.: {"{horario}"} e {"{horario_valor}"}). Sem resposta ou lista vazia, segue pela saída "Sem opções".</p>
                    </>
                  )}
                </div>
              )}

              {node.type === "menu" && !d.source_url && (
                <div className="space-y-1">
                  <Label>Opções (cada uma tem a sua saída)</Label>
                  {(d.options || []).map((o, i) => (
                    <div key={o.id} className="flex gap-1">
                      <span className="w-5 pt-2 text-xs text-muted-foreground">{i + 1}.</span>
                      <Input value={o.label} onChange={(e) => update({ options: (d.options || []).map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })} />
                      <Button variant="ghost" size="icon" aria-label="Remover opção" onClick={() => { update({ options: (d.options || []).filter((x) => x.id !== o.id) }); setEdges((es) => es.filter((e) => !(e.source === node.id && e.sourceHandle === o.id))); }}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={() => update({ options: [...(d.options || []), { id: crypto.randomUUID().slice(0, 8), label: `Opção ${(d.options || []).length + 1}` }] })}><Plus className="mr-1 h-4 w-4" />Opção</Button>
                </div>
              )}

              {node.type === "menu" && (
                <>
                  <Label>Como mostrar as opções</Label>
                  <Select value={d.style || "text"} onValueChange={(v) => update({ style: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Texto numerado (todas as conexões)</SelectItem>
                      <SelectItem value="buttons">Botões (até 3)</SelectItem>
                      <SelectItem value="list">Lista (até 10)</SelectItem>
                    </SelectContent>
                  </Select>
                  {d.style === "buttons" && (d.options || []).length > 3 && <p className="text-xs text-amber-600">Mais de 3 opções: vai como texto numerado.</p>}
                  {d.style === "list" && (d.options || []).length > 10 && <p className="text-xs text-amber-600">Mais de 10 opções: vai como texto numerado.</p>}
                  {d.style === "list" && <Input value={d.button || ""} onChange={(e) => update({ button: e.target.value })} placeholder="Texto do botão da lista (ex.: Ver opções)" />}
                  <p className="text-[11px] text-muted-foreground">Conexão que não aceita botões ou lista recebe as opções numeradas.</p>
                </>
              )}

              {node.type === "location" && (
                <>
                  <Label>Nome do local</Label>
                  <Input value={d.name || ""} onChange={(e) => update({ name: e.target.value })} placeholder="Nossa loja" />
                  <Label>Endereço</Label>
                  <Input value={d.address || ""} onChange={(e) => update({ address: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label>Latitude</Label><Input value={d.latitude || ""} onChange={(e) => update({ latitude: e.target.value })} placeholder="-23.5505" /></div>
                    <div><Label>Longitude</Label><Input value={d.longitude || ""} onChange={(e) => update({ longitude: e.target.value })} placeholder="-46.6333" /></div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">No Google Maps, clique com o botão direito no local para copiar as coordenadas.</p>
                </>
              )}

              {node.type === "contact" && (
                <>
                  <Label>Nome</Label>
                  <Input value={d.name || ""} onChange={(e) => update({ name: e.target.value })} />
                  <Label>Telefone com DDD</Label>
                  <Input value={d.phone || ""} onChange={(e) => update({ phone: e.target.value })} placeholder="5511999990000" />
                </>
              )}

              {node.type === "pix" && (
                <>
                  <Label>Tipo de chave</Label>
                  <Select value={d.key_type || "EVP"} onValueChange={(v) => update({ key_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EVP">Aleatória</SelectItem>
                      <SelectItem value="CPF">CPF</SelectItem>
                      <SelectItem value="CNPJ">CNPJ</SelectItem>
                      <SelectItem value="EMAIL">E-mail</SelectItem>
                      <SelectItem value="PHONE">Telefone</SelectItem>
                    </SelectContent>
                  </Select>
                  <Label>Chave</Label>
                  <Input value={d.key || ""} onChange={(e) => update({ key: e.target.value })} />
                  <Label>Nome de quem recebe</Label>
                  <Input value={d.name || ""} onChange={(e) => update({ name: e.target.value })} />
                </>
              )}

              {node.type === "wait" && (
                <>
                  <Label>Esperar (minutos)</Label>
                  <Input type="number" min={1} max={10080} value={d.minutes ?? 1} onChange={(e) => update({ minutes: Math.max(1, Number(e.target.value) || 1) })} />
                  <p className="text-[11px] text-muted-foreground">Depois do tempo o fluxo continua sozinho. Se um atendente assumir antes, o robô para.</p>
                </>
              )}

              {node.type === "condition" && (
                <>
                  {d.op !== "has_tag" && d.op !== "not_has_tag" && (
                    <>
                      <Label>Variável</Label>
                      <Input value={d.variable || ""} onChange={(e) => update({ variable: e.target.value })} placeholder="nome, email, phone, tags ou uma do fluxo" />
                    </>
                  )}
                  <Select value={d.op || "equals"} onValueChange={(v) => update({ op: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="equals">é igual a</SelectItem>
                      <SelectItem value="not_equals">é diferente de</SelectItem>
                      <SelectItem value="contains">contém</SelectItem>
                      <SelectItem value="filled">está preenchida</SelectItem>
                      <SelectItem value="empty">está vazia</SelectItem>
                      <SelectItem value="has_tag">contato tem a etiqueta</SelectItem>
                      <SelectItem value="not_has_tag">contato não tem a etiqueta</SelectItem>
                    </SelectContent>
                  </Select>
                  {d.op !== "filled" && d.op !== "empty" && <Input value={d.value || ""} onChange={(e) => update({ value: e.target.value })} placeholder={d.op === "has_tag" || d.op === "not_has_tag" ? "Etiqueta (ex.: cliente-vip)" : "Valor"} />}
                </>
              )}

              {node.type === "queue" && (
                <>
                  <Label>Fila</Label>
                  <Select value={d.queue_id || ""} onValueChange={(v) => update({ queue_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha a fila" /></SelectTrigger>
                    <SelectContent>{queues.map((q) => <SelectItem key={q.id} value={q.id}>{q.name}</SelectItem>)}</SelectContent>
                  </Select>
                </>
              )}

              {node.type === "agent" && (
                <>
                  <Label>Atendente</Label>
                  <Select value={d.agent_id || ""} onValueChange={(v) => update({ agent_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha o atendente" /></SelectTrigger>
                    <SelectContent>{agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.full_name}</SelectItem>)}</SelectContent>
                  </Select>
                </>
              )}

              {node.type === "hours" && (
                <>
                  <Label>Dias</Label>
                  <div className="flex flex-wrap gap-1">
                    {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((day, i) => {
                      const days = d.days || [1, 2, 3, 4, 5];
                      const on = days.includes(i);
                      return (
                        <Button key={day} type="button" size="sm" variant={on ? "default" : "outline"} className="h-7 px-2 text-xs"
                          onClick={() => update({ days: on ? days.filter((x) => x !== i) : [...days, i] })}>{day}</Button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label>Das</Label><Input type="time" value={d.start || "08:00"} onChange={(e) => update({ start: e.target.value })} /></div>
                    <div className="space-y-1"><Label>Até</Label><Input type="time" value={d.end || "18:00"} onChange={(e) => update({ end: e.target.value })} /></div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Usa o fuso da empresa. Feriados cadastrados contam como fora do horário.</p>
                </>
              )}

              {node.type === "subflow" && (
                <>
                  <Label>Fluxo</Label>
                  <Select value={d.flow_id || ""} onValueChange={(v) => update({ flow_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha o fluxo" /></SelectTrigger>
                    <SelectContent>{flows.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">A conversa continua a partir do Início do outro fluxo, mesmo que ele esteja desligado.</p>
                </>
              )}

              {node.type === "ai" && (
                <>
                  <Label>Agente de IA</Label>
                  <Select value={d.ai_agent_id || ""} onValueChange={(v) => update({ ai_agent_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha o agente" /></SelectTrigger>
                    <SelectContent>{aiAgents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Os agentes ficam em Chatbot › Agentes de IA. Daqui em diante a IA responde o cliente.</p>
                </>
              )}

              {node.type === "stop_bot" && (
                <p className="text-[11px] text-muted-foreground">Desliga fluxos, menu e IA para este contato e passa a conversa para a fila de atendimento. Ligue de novo no painel do contato, em Atendimentos.</p>
              )}

              {node.type === "webhook" && (
                <>
                  <Label>Endereço</Label>
                  <div className="flex gap-2">
                    <Select value={d.method || "POST"} onValueChange={(v) => update({ method: v })}>
                      <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="POST">POST</SelectItem><SelectItem value="GET">GET</SelectItem></SelectContent>
                    </Select>
                    <Input value={d.url || ""} onChange={(e) => update({ url: e.target.value })} placeholder="https://n8n.suaempresa.com/webhook/..." />
                  </div>
                  <Label>Guardar a resposta na variável (opcional)</Label>
                  <Input value={d.variable || ""} onChange={(e) => update({ variable: e.target.value })} placeholder="pedido" />
                  <Input value={d.path || ""} onChange={(e) => update({ path: e.target.value })} placeholder="Campo do JSON, ex.: data.status (vazio = resposta inteira)" />
                  <p className="text-[11px] text-muted-foreground">O POST leva o contato, o atendimento e as variáveis do fluxo em JSON. Só endereços públicos; 10 s de limite.</p>
                </>
              )}

              {node.type === "ai_reply" && (
                <>
                  <Label>Guardar a resposta na variável</Label>
                  <Input value={d.variable || ""} onChange={(e) => update({ variable: e.target.value })} placeholder="resumo" />
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={!!d.send} onCheckedChange={(v) => update({ send: !!v })} />
                    Enviar a resposta ao cliente
                  </label>
                  <p className="text-[11px] text-muted-foreground">Usa os provedores de IA da empresa (Chatbot › Provedores de IA).</p>
                </>
              )}

              {node.type === "crm" && (
                <>
                  <Label>Coluna do CRM</Label>
                  <Select value={d.column_id || ""} onValueChange={(v) => update({ column_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha a coluna" /></SelectTrigger>
                    <SelectContent>{columns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Label>Valor (R$, opcional)</Label>
                  <Input type="number" min={0} step="0.01" value={d.value || ""} onChange={(e) => update({ value: e.target.value })} />
                  <p className="text-[11px] text-muted-foreground">Cria a oportunidade do contato nessa coluna ou move a que já existe.</p>
                </>
              )}

              {node.type === "schedule" && (
                <>
                  <Label>Enviar depois de (minutos)</Label>
                  <Input type="number" min={1} max={525600} value={d.minutes ?? 1440} onChange={(e) => update({ minutes: Math.max(1, Number(e.target.value) || 1) })} />
                  <p className="text-[11px] text-muted-foreground">1440 = 1 dia. A mensagem aparece em Mensagens agendadas e sai pelo mesmo canal.</p>
                </>
              )}

              {node.type === "task" && (
                <>
                  <Label>Prazo (horas)</Label>
                  <Input type="number" min={1} max={8760} value={d.hours ?? 24} onChange={(e) => update({ hours: Math.max(1, Number(e.target.value) || 1) })} />
                  <Label>Responsável (opcional)</Label>
                  <Select value={d.agent_id || "none"} onValueChange={(v) => update({ agent_id: v === "none" ? "" : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Ninguém</SelectItem>
                      {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.full_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </>
              )}

              {node.type === "waba_form" && (
                <>
                  <Label>Formulário</Label>
                  <Select value={d.flow_id || ""} onValueChange={(v) => update({ flow_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha o formulário" /></SelectTrigger>
                    <SelectContent>{forms.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Formulários de Ferramentas › WhatsApp Flows. Só funciona na conexão oficial em que o formulário foi criado.</p>
                </>
              )}

              {node.type === "template" && <TemplateFields d={d} update={update} channels={channels} />}

              {node.type === "sequence" && (
                <>
                  <Label>Sequência</Label>
                  <Select value={d.sequence_id || ""} onValueChange={(v) => update({ sequence_id: v })}>
                    <SelectTrigger><SelectValue placeholder={sequences.length ? "Escolha a sequência" : "Nenhuma sequência criada"} /></SelectTrigger>
                    <SelectContent>{sequences.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Sequências ficam em Disparos › Sequências. Quem já está na sequência continua de onde parou.</p>
                </>
              )}

              {node.type === "tag" && (
                <>
                  <Label>Etiquetas</Label>
                  <Input value={d.tags || ""} onChange={(e) => update({ tags: e.target.value })} placeholder="cliente-novo, interesse" />
                </>
              )}

              {node.type === "end" && (
                <>
                  <Label>Motivo do encerramento</Label>
                  <Input value={d.reason || ""} onChange={(e) => update({ reason: e.target.value })} placeholder="Ex.: Dúvida resolvida" />
                </>
              )}
            </>
          )}
        </aside>
      </div>
      <FlowTester open={testing} onOpenChange={setTesting} tenantId={flow.tenant_id} nodes={nodes} edges={edges} />
    </div>
  );
}
