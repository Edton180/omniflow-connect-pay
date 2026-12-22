/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Enviar arquivo para a base de conhecimento (knowledge-import): PDF (lido aqui no navegador),
 * Word (.docx), Excel (.xlsx), CSV e TXT. Planilhas viram tabelas que a IA consulta linha a linha.
 */
import { useState } from "react";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Upload } from "lucide-react";

const MAX = 8 * 1024 * 1024;

async function pdfText(buf: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  // worker empacotado como .js (servidores antigos não entregam .mjs como JavaScript)
  const { default: PdfWorker } = await import("pdfjs-dist/build/pdf.worker.min.mjs?worker");
  pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 500); i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join(""));
  }
  return pages.join("\n\n");
}

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function KnowledgeUpload({ tenantId, onDone }: { tenantId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!file) return toast.error("Escolha um arquivo");
    if (file.size > MAX) return toast.error("Arquivo grande demais (máximo 8 MB)");
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const isPdf = file.name.toLowerCase().endsWith(".pdf");
      const body = { tenant_id: tenantId, file_name: file.name, category, ...(isPdf ? { text: await pdfText(buf) } : { content_base64: base64(buf) }) };
      const { data, error } = await db.functions.invoke<{ item: { type: string; rows?: number } }>("knowledge-import", { body });
      if (error) throw error;
      toast.success(data?.item.type === "table" ? `Tabela enviada: ${data.item.rows} linhas` : "Arquivo enviado");
      setOpen(false);
      setFile(null);
      onDone();
    } catch (e) {
      toast.error("Não foi possível enviar", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Upload className="h-4 w-4 mr-2" /> Enviar arquivo</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar arquivo para a IA</DialogTitle>
            <DialogDescription>
              PDF, Word (.docx) e TXT viram texto que a IA consulta. Excel (.xlsx) e CSV viram tabelas: a primeira linha são os títulos
              e a IA recebe só as linhas ligadas à conversa (ex.: tabela de preços, estoque, taxas de entrega).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4" data-testid="kb-upload">
            <div className="space-y-1">
              <Label>Arquivo (até 8 MB)</Label>
              <Input type="file" accept=".pdf,.docx,.xlsx,.csv,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="space-y-1">
              <Label>Categoria (opcional)</Label>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Ex.: Vendas" />
              <p className="text-xs text-muted-foreground">Em Agentes de IA dá para escolher quais categorias cada agente usa.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={send} disabled={busy || !file}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Enviar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
