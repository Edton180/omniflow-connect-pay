/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cupom fiscal (NFC-e) da venda: emitir, consultar, abrir o DANFE e cancelar.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { FileText, Loader2, Printer, RefreshCw, XCircle } from "lucide-react";

/** Abre o DANFE da NFC-e (página da Focus NFe) e chama a impressão quando ele carregar. */
export function printDanfe(url: string) {
  const win = window.open(url, "_blank", "width=420,height=800");
  if (!win) { toast.error("O navegador bloqueou a janela de impressão. Libere pop-ups para este site."); return; }
  try { win.addEventListener("load", () => setTimeout(() => win.print(), 300)); } catch { /* outra origem: o usuário imprime pela própria página */ }
}

type Fiscal = {
  status?: string; mensagem?: string; chave?: string; numero?: string; serie?: string; danfe_url?: string;
  qrcode_url?: string; ambiente?: string; tentativas?: number; erros?: { mensagem?: string }[];
};

const LABEL: Record<string, [string, string]> = {
  autorizado: ["Autorizada", "bg-green-600"],
  cancelado: ["Cancelada", "bg-gray-500"],
  erro_autorizacao: ["Rejeitada", "bg-red-600"],
  erro: ["Erro", "bg-red-600"],
  processando_autorizacao: ["Processando", "bg-amber-500"],
  pendente_comunicacao: ["Pendente (contingência)", "bg-amber-600"],
  denegado: ["Denegada", "bg-red-700"],
};

export function FiscalPanel({ order, onChange, defaultDocument = "", large = false, autoIssue = false, onAutoIssueDone }: { order: any; onChange: (f: Fiscal) => void; defaultDocument?: string; large?: boolean; autoIssue?: boolean; onAutoIssueDone?: () => void }) {
  const fiscal: Fiscal = (typeof order.fiscal_data === "string" ? JSON.parse(order.fiscal_data || "{}") : order.fiscal_data) || {};
  const [doc, setDoc] = useState(defaultDocument);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    const { data, error } = await db.functions.invoke("pdv", { body: { action, id: order.id, ...extra } });
    setBusy(null);
    if (error) return toast.error(error.message);
    const f = data.fiscal as Fiscal;
    onChange(f);
    if (f.status === "autorizado") toast.success("NFC-e autorizada.");
    else if (f.status === "cancelado") toast.success("NFC-e cancelada.");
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

  return (
    <div className="border rounded-lg p-2 space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold flex items-center gap-1"><FileText className="h-3 w-3" /> Cupom fiscal (NFC-e)</span>
        {fiscal.status && <Badge className={`${color} text-white`}>{label}</Badge>}
      </div>
      {fiscal.status === "autorizado" ? (
        <>
          <p className="text-muted-foreground break-all">Nº {fiscal.numero} série {fiscal.serie}{fiscal.ambiente === "homologacao" ? " (homologação, sem valor fiscal)" : ""}<br />Chave {fiscal.chave}</p>
          <div className="grid grid-cols-2 gap-1">
            {fiscal.danfe_url && <Button size="sm" variant={large ? "default" : "outline"} className="text-xs" onClick={() => printDanfe(fiscal.danfe_url!)}><Printer className="h-3 w-3 mr-1" />Imprimir DANFE</Button>}
            <Button size="sm" variant="outline" className="text-xs text-destructive" disabled={!!busy} onClick={() => {
              const reason = prompt("Justificativa do cancelamento (mínimo 15 caracteres). A SEFAZ só aceita até 30 minutos após a emissão:");
              if (reason) run("nfce_cancel", { reason });
            }}>{busy === "nfce_cancel" ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3 mr-1" />}Cancelar NFC-e</Button>
          </div>
        </>
      ) : fiscal.status === "cancelado" ? (
        <p className="text-muted-foreground">Nota cancelada na SEFAZ.</p>
      ) : (
        <>
          {fiscal.mensagem && <p className="text-destructive">{fiscal.mensagem}{fiscal.erros?.map((e) => ` ${e.mensagem}`).join("")}</p>}
          <Input className="h-7 text-xs" placeholder="CPF/CNPJ na nota (opcional)" value={doc} onChange={(e) => setDoc(e.target.value)} />
          <div className="grid grid-cols-2 gap-1">
            <Button size="sm" className="text-xs" disabled={!!busy} onClick={() => run("nfce_issue", { document: doc })}>
              {busy === "nfce_issue" && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}Emitir NFC-e
            </Button>
            {fiscal.status && <Button size="sm" variant="outline" className="text-xs" disabled={!!busy} onClick={() => run("nfce_refresh")}><RefreshCw className="h-3 w-3 mr-1" />Consultar</Button>}
          </div>
        </>
      )}
    </div>
  );
}
