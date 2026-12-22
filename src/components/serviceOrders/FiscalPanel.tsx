/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Nota fiscal da venda: emitir, consultar, abrir o DANFE, carta de correção e cancelar. O provedor
 * é escolhido em Configurações › Fiscal, então o painel não fala o nome de
 * nenhum deles: ele mostra a situação que o sistema normaliza.
 */
import { usePrompt } from "@/components/common/usePrompt";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { FilePenLine, FileText, Loader2, Printer, RefreshCw, XCircle } from "lucide-react";

/** Abre o DANFE da nota (página do provedor fiscal) e chama a impressão quando ele carregar. */
export function printDanfe(url: string) {
  const win = window.open(url, "_blank", "width=420,height=800");
  if (!win) { toast.error("O navegador bloqueou a janela de impressão. Libere pop-ups para este site."); return; }
  try { win.addEventListener("load", () => setTimeout(() => win.print(), 300)); } catch { /* outra origem: o usuário imprime pela própria página */ }
}

type Fiscal = {
  status?: string; mensagem?: string; chave?: string; numero?: string; serie?: string; danfe_url?: string;
  qrcode_url?: string; xml_url?: string; ambiente?: string; modelo?: string; contingencia?: boolean;
  tentativas?: number; erros?: { mensagem?: string }[];
  cartas_correcao?: { status?: string; sequencia?: number; texto?: string; pdf_url?: string; mensagem?: string; em?: string }[];
};

const LABEL: Record<string, [string, string]> = {
  autorizado: ["Autorizada", "bg-green-600"],
  cancelado: ["Cancelada", "bg-gray-500"],
  erro_autorizacao: ["Rejeitada", "bg-red-600"],
  erro: ["Erro", "bg-red-600"],
  processando_autorizacao: ["Processando", "bg-amber-500"],
  processando_cancelamento: ["Cancelando", "bg-amber-500"],
  contingencia: ["Contingência offline", "bg-amber-600"],
  pendente_comunicacao: ["Pendente (reenvio automático)", "bg-amber-600"],
  denegado: ["Denegada", "bg-red-700"],
};

/** Nome do documento conforme o modelo que o provedor emitiu. */
const MODELO: Record<string, string> = { nfce: "NFC-e", nfe: "NF-e", nfse: "NFS-e" };

/** O que cada modelo é, em uma linha, para o caixa escolher sem precisar saber de SEFAZ. */
const MODELO_AJUDA: Record<string, string> = {
  nfce: "Cupom da venda no balcão. CPF/CNPJ é opcional.",
  nfe: "Nota de mercadoria. Exige o destinatário com endereço completo.",
  nfse: "Nota de serviço. Pessoa física precisa só de CPF e nome.",
};

/** Endereço do destinatário, pedido pela NF-e e pela NFS-e de empresa. */
type Endereco = { nome: string; logradouro: string; numero: string; bairro: string; municipio: string; uf: string; cep: string; ie: string };
const ENDERECO_VAZIO: Endereco = { nome: "", logradouro: "", numero: "", bairro: "", municipio: "", uf: "", cep: "", ie: "" };

export function FiscalPanel({ order, onChange, defaultDocument = "", large = false, autoIssue = false, onAutoIssueDone }: { order: any; onChange: (f: Fiscal) => void; defaultDocument?: string; large?: boolean; autoIssue?: boolean; onAutoIssueDone?: () => void }) {
  const [perguntar, janela] = usePrompt();
  const fiscal: Fiscal = (typeof order.fiscal_data === "string" ? JSON.parse(order.fiscal_data || "{}") : order.fiscal_data) || {};
  const [doc, setDoc] = useState(defaultDocument);
  const [busy, setBusy] = useState<string | null>(null);
  const [model, setModel] = useState<string>(fiscal.modelo || "nfce");
  const [models, setModels] = useState<string[]>(["nfce"]);
  const [dest, setDest] = useState<Endereco>({ ...ENDERECO_VAZIO });
  const nome = MODELO[fiscal.modelo || model] || "nota fiscal";

  // Quais modelos o provedor da empresa emite: a tela só oferece o que existe.
  useEffect(() => {
    if (fiscal.status || !order?.tenant_id) return;
    let vivo = true;
    db.functions.invoke("pdv", { body: { action: "fiscal_providers", tenant_id: order.tenant_id } }).then(({ data }) => {
      const atual = (data?.providers || []).find((p: any) => p.provider === data?.provider);
      if (vivo && atual?.models?.length) { setModels(atual.models); setModel((m) => (atual.models.includes(m) ? m : atual.models[0])); }
    }).catch(() => { /* sem provedor configurado: a emissão avisa */ });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.tenant_id]);

  const run = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    const { data, error } = await db.functions.invoke("pdv", { body: { action, id: order.id, ...extra } });
    setBusy(null);
    if (error) return toast.error(error.message);
    const f = data.fiscal as Fiscal;
    onChange(f);
    const nomeDoc = MODELO[f.modelo || "nfce"] || "Nota";
    if (f.status === "autorizado") toast.success(`${nomeDoc} autorizada.`);
    else if (f.status === "cancelado") toast.success(`${nomeDoc} cancelada.`);
    else if (f.status === "contingencia") toast.warning(f.mensagem || "Nota emitida em contingência offline: entregue o DANFE ao cliente. Ela é transmitida à SEFAZ sozinha quando a SEFAZ voltar.");
    else if (f.status === "processando_autorizacao") toast.info("Nota enviada. Use Consultar para ver o resultado da SEFAZ.");
    else if (f.status === "pendente_comunicacao") toast.warning("A venda está fechada. A nota ficou pendente e o sistema reenvia sozinho a cada 10 minutos.");
    else toast.error(f.mensagem || "A SEFAZ não autorizou a nota.");
  };

  // "Gerar NFC-e" marcado ao fechar a venda: emite uma vez, sozinho, quando a tela abre.
  const autoDone = useRef(false);
  useEffect(() => {
    if (autoIssue && !autoDone.current && !fiscal.status && order?.id) {
      autoDone.current = true;
      run("fiscal_issue", { document: doc, model: "nfce" }).finally(() => onAutoIssueDone?.());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoIssue, order?.id]);

  const [label, color] = LABEL[fiscal.status || ""] || [fiscal.status, "bg-muted-foreground"];
  // A contingência já tem documento válido para entregar ao cliente, então a tela
  // dela é a mesma da nota autorizada: DANFE e cancelamento.
  const emitida = fiscal.status === "autorizado" || fiscal.status === "contingencia";
  // Prazo de cancelamento da SEFAZ: NFC-e em 30 minutos; NF-e em 24 horas na maioria dos estados
  const prazo = (fiscal.modelo || model) === "nfce" ? "até 30 minutos" : (fiscal.modelo || model) === "nfe" ? "em geral até 24 horas" : "no prazo da prefeitura";
  const cancelar = async () => {
    const reason = await perguntar(`Justificativa do cancelamento. A SEFAZ só aceita ${prazo} após a emissão da ${nome}.`, { minimo: 15, longo: true, confirmar: "Cancelar nota" });
    if (reason) run("fiscal_cancel", { reason });
  };
  const cartas = (fiscal.cartas_correcao || []).filter((c) => c.status === "autorizado");
  const corrigir = async () => {
    const text = await perguntar(
      "Carta de correção da NF-e. Corrige texto (endereço, transporte, dados adicionais, descrição sem mudar o imposto); "
      + "não corrige valor, quantidade, imposto, quem vende ou quem compra. A última carta substitui as anteriores: escreva todas as correções que valem.",
      { inicial: cartas.length ? cartas[cartas.length - 1].texto || "" : "", minimo: 15, longo: true, confirmar: "Enviar carta" },
    );
    if (!text) return;
    setBusy("fiscal_correct");
    const { data, error } = await db.functions.invoke("pdv", { body: { action: "fiscal_correct", id: order.id, text } });
    setBusy(null);
    if (error) return toast.error(error.message);
    onChange(data.fiscal as Fiscal);
    toast.success("Carta de correção registrada na SEFAZ.");
  };

  return (
    <div className="border rounded-lg p-2 space-y-2 text-xs">
      {janela}
      <div className="flex items-center justify-between">
        <span className="font-semibold flex items-center gap-1"><FileText className="h-3 w-3" /> Nota fiscal ({nome})</span>
        {fiscal.status && <Badge className={`${color} text-white`}>{label}</Badge>}
      </div>
      {emitida ? (
        <>
          {fiscal.status === "contingencia" && <p className="text-amber-600">{fiscal.mensagem || "Emitida em contingência offline: entregue o DANFE ao cliente. O provedor transmite à SEFAZ sozinho quando ela voltar."}</p>}
          <p className="text-muted-foreground break-all">{fiscal.numero ? <>Nº {fiscal.numero} série {fiscal.serie}{fiscal.ambiente === "homologacao" ? " (homologação, sem valor fiscal)" : ""}<br /></> : null}{fiscal.chave ? <>Chave {fiscal.chave}</> : null}</p>
          <div className="grid grid-cols-2 gap-1">
            {fiscal.danfe_url && <Button size="sm" variant={large ? "default" : "outline"} className="text-xs" onClick={() => printDanfe(fiscal.danfe_url!)}><Printer className="h-3 w-3 mr-1" />Imprimir DANFE</Button>}
            {fiscal.status === "contingencia" && <Button size="sm" variant="outline" className="text-xs" disabled={!!busy} onClick={() => run("fiscal_refresh")}>{busy === "fiscal_refresh" ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <RefreshCw className="h-3 w-3 mr-1" />}Consultar</Button>}
            {fiscal.status === "autorizado" && fiscal.modelo === "nfe" && <Button size="sm" variant="outline" className="text-xs" disabled={!!busy || cartas.length >= 20} onClick={corrigir}>{busy === "fiscal_correct" ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <FilePenLine className="h-3 w-3 mr-1" />}Carta de correção</Button>}
            <Button size="sm" variant="outline" className="text-xs text-destructive" disabled={!!busy} onClick={cancelar}>{busy === "fiscal_cancel" ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3 mr-1" />}Cancelar {nome}</Button>
          </div>
          {cartas.length > 0 && (
            <p className="text-muted-foreground">
              {cartas.length} carta(s) de correção. Última: “{cartas[cartas.length - 1].texto}”
              {cartas[cartas.length - 1].pdf_url && <> · <a className="underline" href={cartas[cartas.length - 1].pdf_url} target="_blank" rel="noreferrer">abrir</a></>}
            </p>
          )}
        </>
      ) : fiscal.status === "cancelado" ? (
        <p className="text-muted-foreground">Nota cancelada na SEFAZ.</p>
      ) : (
        <>
          {fiscal.mensagem && <p className={fiscal.status === "processando_autorizacao" ? "text-muted-foreground" : "text-destructive"}>{fiscal.mensagem}{fiscal.erros?.map((e) => ` ${e.mensagem}`).join("")}</p>}
          {models.length > 1 && (
            <div className="space-y-1">
              <Select value={model} onValueChange={setModel}>
                <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {models.map((m) => <SelectItem key={m} value={m} className="text-xs">{MODELO[m] || m}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground">{MODELO_AJUDA[model]}</p>
            </div>
          )}
          <Input className="h-7 text-xs" placeholder={model === "nfce" ? "CPF/CNPJ na nota (opcional)" : "CPF/CNPJ do destinatário"} value={doc} onChange={(e) => setDoc(e.target.value)} />
          {model !== "nfce" && (
            <div className="space-y-1">
              <Input className="h-7 text-xs" placeholder="Nome ou razão social" value={dest.nome} onChange={(e) => setDest({ ...dest, nome: e.target.value })} />
              {(model === "nfe" || doc.replace(/\D/g, "").length === 14) && (
                <>
                  <div className="grid grid-cols-3 gap-1">
                    <Input className="h-7 text-xs col-span-2" placeholder="Endereço" value={dest.logradouro} onChange={(e) => setDest({ ...dest, logradouro: e.target.value })} />
                    <Input className="h-7 text-xs" placeholder="Número" value={dest.numero} onChange={(e) => setDest({ ...dest, numero: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <Input className="h-7 text-xs" placeholder="Bairro" value={dest.bairro} onChange={(e) => setDest({ ...dest, bairro: e.target.value })} />
                    <Input className="h-7 text-xs" placeholder="Cidade" value={dest.municipio} onChange={(e) => setDest({ ...dest, municipio: e.target.value })} />
                    <div className="grid grid-cols-2 gap-1">
                      <Input className="h-7 text-xs" placeholder="UF" maxLength={2} value={dest.uf} onChange={(e) => setDest({ ...dest, uf: e.target.value.toUpperCase() })} />
                      <Input className="h-7 text-xs" placeholder="CEP" value={dest.cep} onChange={(e) => setDest({ ...dest, cep: e.target.value })} />
                    </div>
                  </div>
                  {model === "nfe" && <Input className="h-7 text-xs" placeholder="Inscrição estadual (se tiver)" value={dest.ie} onChange={(e) => setDest({ ...dest, ie: e.target.value })} />}
                  <p className="text-muted-foreground">O endereço fica guardado no cadastro do cliente para a próxima nota.</p>
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1">
            <Button size="sm" className="text-xs" disabled={!!busy} onClick={() => run("fiscal_issue", { document: doc, model, destinatario: model === "nfce" ? undefined : dest })}>
              {busy === "fiscal_issue" && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}Emitir {MODELO[model] || "nota"}
            </Button>
            {fiscal.status && <Button size="sm" variant="outline" className="text-xs" disabled={!!busy} onClick={() => run("fiscal_refresh")}><RefreshCw className="h-3 w-3 mr-1" />Consultar</Button>}
          </div>
        </>
      )}
    </div>
  );
}
