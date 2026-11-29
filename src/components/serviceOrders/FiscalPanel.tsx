/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Nota fiscal da venda: emitir, consultar, abrir o DANFE e cancelar. O provedor
 * é escolhido em Configurações › Fiscal, então o painel não fala o nome de
 * nenhum deles: ele mostra a situação que o sistema normaliza.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { FileText, Loader2, Printer, RefreshCw, XCircle } from "lucide-react";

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

export function FiscalPanel({ order, onChange, defaultDocument = "", large = false, autoIssue = false, onAutoIssueDone }: { order: any; onChange: (f: Fiscal) => void; defaultDocument?: string; large?: boolean; autoIssue?: boolean; onAutoIssueDone?: () => void }) {
  const fiscal: Fiscal = (typeof order.fiscal_data === "string" ? JSON.parse(order.fiscal_data || "{}") : order.fiscal_data) || {};
  const [doc, setDoc] = useState(defaultDocument);
  const [busy, setBusy] = useState<string | null>(null);
  const nome = MODELO[fiscal.modelo || "nfce"] || "nota fiscal";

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
    else if (f.status === "contingencia") toast.warning(f.mensagem || "Nota emitida em contingência offline: entregue o DANFE ao cliente. O provedor transmite à SEFAZ quando ela voltar.");
    else if (f.status === "processando_autorizacao") toast.info("Nota enviada. Use Consultar para ver o resultado da SEFAZ.");
    else if (f.status === "pendente_comunicacao") toast.warning("A venda está fechada. A nota ficou pendente e o sistema reenvia sozinho a cada 10 minutos.");
    else toast.error(f.mensagem || "A SEFAZ não autorizou a nota.");
  };

  // "Gerar NFC-e" marcado ao fechar a venda: emite uma vez, sozinho, quando a tela abre.
  const autoDone = useRef(false);
  useEffect(() => {
    if (autoIssue && !autoDone.current && !fiscal.status && order?.id) {
      autoDone.current = true;
      run("nfce_issue", { document: doc }).finally(() => onAutoIssueDone?.());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoIssue, order?.id]);

  const [label, color] = LABEL[fiscal.status || ""] || [fiscal.status, "bg-muted-foreground"];
  // A contingência já tem documento válido para entregar ao cliente, então a tela
  // dela é a mesma da nota autorizada: DANFE e cancelamento.
  const emitida = fiscal.status === "autorizado" || fiscal.status === "contingencia";
  const cancelar = () => {
    const reason = prompt(`Justificativa do cancelamento (mínimo 15 caracteres). A SEFAZ só aceita até 30 minutos após a emissão da ${nome}:`);
    if (reason) run("nfce_cancel", { reason });
  };

  return (
    <div className="border rounded-lg p-2 space-y-2 text-xs">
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
            {fiscal.status === "contingencia" && <Button size="sm" variant="outline" className="text-xs" disabled={!!busy} onClick={() => run("nfce_refresh")}>{busy === "nfce_refresh" ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <RefreshCw className="h-3 w-3 mr-1" />}Consultar</Button>}
            <Button size="sm" variant="outline" className="text-xs text-destructive" disabled={!!busy} onClick={cancelar}>{busy === "nfce_cancel" ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3 mr-1" />}Cancelar {nome}</Button>
          </div>
        </>
      ) : fiscal.status === "cancelado" ? (
        <p className="text-muted-foreground">Nota cancelada na SEFAZ.</p>
      ) : (
        <>
          {fiscal.mensagem && <p className={fiscal.status === "processando_autorizacao" ? "text-muted-foreground" : "text-destructive"}>{fiscal.mensagem}{fiscal.erros?.map((e) => ` ${e.mensagem}`).join("")}</p>}
          <Input className="h-7 text-xs" placeholder="CPF/CNPJ na nota (opcional)" value={doc} onChange={(e) => setDoc(e.target.value)} />
          <div className="grid grid-cols-2 gap-1">
            <Button size="sm" className="text-xs" disabled={!!busy} onClick={() => run("nfce_issue", { document: doc })}>
              {busy === "nfce_issue" && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}Emitir {nome}
            </Button>
            {fiscal.status && <Button size="sm" variant="outline" className="text-xs" disabled={!!busy} onClick={() => run("nfce_refresh")}><RefreshCw className="h-3 w-3 mr-1" />Consultar</Button>}
          </div>
        </>
      )}
    </div>
  );
}
