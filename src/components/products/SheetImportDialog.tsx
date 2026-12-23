/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Importação por planilha (.xlsx ou .csv) de produtos, saldo de estoque ou clientes. Lê o arquivo no
 * navegador, troca os cabeçalhos pelos campos, pede a prévia ao servidor (o que cria, atualiza ou
 * recusa, linha a linha) e só grava quando a pessoa confirma. Os erros saem numa planilha.
 */
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { readSheet } from "@/lib/sheet-read";
import { buildXlsx } from "@/lib/xlsx-lite";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";

export type ImportKind = "products" | "stock" | "customers";
type Line = { line: number; action: "create" | "update" | "skip" | "error"; name: string; message: string };
type Result = { created: number; updated: number; errors: number; unchanged: number; lines: Line[] };

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");

/** Cabeçalho da planilha (sem acento, minúsculo) → campo. O primeiro nome de cada campo vai no modelo. */
const COLUMNS: Record<ImportKind, [string, string[]][]> = {
  products: [
    ["name", ["nome", "produto", "descricao do produto"]], ["sku", ["codigo", "sku", "referencia", "cod"]], ["barcode", ["codigo de barras", "ean", "barras"]],
    ["gtin", ["gtin"]], ["internal_code", ["codigo interno"]], ["category", ["categoria", "grupo"]], ["unit_price", ["preco", "preco de venda", "valor", "preco venda"]],
    ["cost_price", ["custo", "preco de custo", "preco custo"]], ["unit", ["unidade", "un"]], ["stock_min", ["estoque minimo", "minimo"]],
    ["ncm", ["ncm"]], ["cfop", ["cfop"]], ["cst", ["cst", "csosn"]], ["cest", ["cest"]], ["supplier_name", ["fornecedor"]], ["supplier_code", ["codigo no fornecedor"]],
    ["stock_location", ["localizacao"]], ["wholesale_price", ["preco de atacado", "atacado"]], ["wholesale_min_qty", ["atacado a partir de"]],
    ["commission_percent", ["comissao", "comissao %"]], ["description", ["descricao", "observacao"]], ["is_active", ["ativo", "situacao"]],
  ],
  stock: [
    ["sku", ["codigo", "sku", "referencia", "cod"]], ["barcode", ["codigo de barras", "ean", "barras"]], ["gtin", ["gtin"]], ["internal_code", ["codigo interno"]],
    ["name", ["nome", "produto"]], ["quantity", ["quantidade", "saldo", "estoque", "qtd", "contagem"]], ["store", ["loja", "filial"]], ["cost_price", ["custo", "custo unitario"]],
  ],
  customers: [
    ["name", ["nome", "cliente", "razao social"]], ["phone", ["whatsapp", "telefone", "celular", "fone"]], ["email", ["e-mail", "email"]], ["cpf_cnpj", ["cpf/cnpj", "cpf", "cnpj", "documento"]],
    ["birth_date", ["nascimento", "data de nascimento"]], ["credit_limit", ["limite de credito", "limite"]], ["cep", ["cep"]], ["logradouro", ["endereco", "rua", "logradouro"]],
    ["numero", ["numero", "n"]], ["complemento", ["complemento"]], ["bairro", ["bairro"]], ["municipio", ["cidade", "municipio"]], ["uf", ["uf", "estado"]],
    ["ie", ["inscricao estadual", "ie"]], ["tags", ["etiquetas", "tags"]],
  ],
};
const TITLE: Record<ImportKind, string> = { products: "Importar produtos", stock: "Importar saldo de estoque", customers: "Importar clientes" };
const HELP: Record<ImportKind, string> = {
  products: "Acha o produto pelo código, código de barras ou GTIN (ou pelo nome, se a linha não tiver código). O que já existe é atualizado; o resto vira produto novo com estoque zero. Célula vazia não apaga nada.",
  stock: "A quantidade da planilha vira o saldo do produto (ou da loja, se tiver a coluna Loja). A diferença fica no histórico como Importação.",
  customers: "Acha o cliente pelo CPF/CNPJ, WhatsApp ou e-mail. O que já existe é atualizado; o resto vira cliente novo. Etiquetas são somadas às que já existem.",
};
const EXAMPLE: Record<ImportKind, (string | number)[]> = {
  products: ["Caderno 96 folhas", "CAD96", "7891234567895", "", "", "Papelaria", "12,90", "6,50", "UN", 5, "48201000", "5102", "102", "", "Distribuidora Exemplo", "", "A1", "", "", "", "", "Sim"],
  stock: ["CAD96", "", "", "", "Caderno 96 folhas", 24, "", "6,50"],
  customers: ["Maria da Silva", "(11) 99999-0000", "maria@exemplo.com", "529.982.247-25", "15/03/1990", "500", "01001-000", "Praça da Sé", "100", "", "Sé", "São Paulo", "SP", "", "vip"],
};
const ACTION: Record<Line["action"], [string, string]> = { create: ["Novo", "bg-green-600"], update: ["Atualiza", "bg-blue-600"], skip: ["Igual", "bg-muted-foreground"], error: ["Erro", "bg-destructive"] };

const save = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

export function SheetImportDialog({ kind, tenantId, open, onOpenChange, onDone }: { kind: ImportKind; tenantId: string | null; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const columns = COLUMNS[kind];

  const reset = () => { setRows([]); setFileName(""); setResult(null); };
  const template = () => save(buildXlsx([{ name: "Planilha", rows: [columns.map(([, names]) => names[0][0].toUpperCase() + names[0].slice(1)), EXAMPLE[kind]] }]), `modelo-${kind === "products" ? "produtos" : kind === "stock" ? "estoque" : "clientes"}.xlsx`);

  const call = async (data: Record<string, unknown>[], apply: boolean) => {
    const { data: r, error } = await db.functions.invoke("pdv", { body: { action: "import_sheet", tenant_id: tenantId, kind, rows: data, apply } });
    if (error) throw new Error(error.message);
    return r as Result;
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    reset();
    setFileName(file.name);
    setBusy(true);
    try {
      const sheet = await readSheet(file);
      const lookup = new Map(columns.flatMap(([field, names]) => names.map((n) => [n, field] as const)));
      const head = (sheet[0] || []).map((h) => lookup.get(norm(h)) ?? null);
      if (!head.some(Boolean)) throw new Error("Nenhuma coluna reconhecida na primeira linha. Baixe o modelo para ver os nomes.");
      const data = sheet.slice(1).map((r, i) => {
        const o: Record<string, unknown> = { _line: i + 2 };
        head.forEach((f, c) => { if (f && r[c] !== null && r[c] !== undefined && String(r[c]).trim() !== "") o[f] = r[c]; });
        return o;
      }).filter((o) => Object.keys(o).length > 1);
      if (!data.length) throw new Error("A planilha não tem linhas preenchidas.");
      setRows(data);
      setResult(await call(data, false));
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível ler o arquivo.");
      setRows([]);
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    setBusy(true);
    try {
      const r = await call(rows, true);
      toast.success(`${r.created} novo(s), ${r.updated} atualizado(s)${r.errors ? `, ${r.errors} com erro (ficaram de fora)` : ""}.`);
      reset();
      onOpenChange(false);
      onDone?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const errorReport = () => result && save(buildXlsx([{ name: "Erros", rows: [["Linha", "Nome", "Erro"], ...result.lines.filter((l) => l.action === "error").map((l) => [l.line, l.name, l.message])] }]), "erros-da-importacao.xlsx");
  const changes = result ? result.created + result.updated : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" />{TITLE[kind]}</DialogTitle>
          <DialogDescription>{HELP[kind]} Aceita .xlsx e .csv, até 5.000 linhas.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={template}><Download className="h-4 w-4 mr-1" />Baixar modelo</Button>
          <Button asChild variant="secondary" disabled={busy}>
            <label className="cursor-pointer"><Upload className="h-4 w-4 mr-1" />{fileName || "Escolher planilha"}
              <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </Button>
          {busy && <Loader2 className="h-5 w-5 animate-spin self-center" />}
        </div>
        {result && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge className="bg-green-600 text-white">{result.created} novo(s)</Badge>
              <Badge className="bg-blue-600 text-white">{result.updated} atualizado(s)</Badge>
              <Badge variant="secondary">{result.unchanged} igual(is)</Badge>
              {result.errors > 0 && <Badge variant="destructive">{result.errors} com erro</Badge>}
              {result.errors > 0 && <Button size="sm" variant="link" className="h-auto p-0" onClick={errorReport}>Baixar planilha com os erros</Button>}
            </div>
            <div className="max-h-80 overflow-auto border rounded-md">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground sticky top-0 bg-background"><tr><th className="p-2 w-16">Linha</th><th className="p-2 w-24" /><th className="p-2">Nome</th><th className="p-2">O que acontece</th></tr></thead>
                <tbody>
                  {[...result.lines].sort((a, b) => Number(b.action === "error") - Number(a.action === "error") || a.line - b.line).map((l) => (
                    <tr key={l.line} className="border-t">
                      <td className="p-2">{l.line}</td>
                      <td className="p-2"><Badge className={`${ACTION[l.action][1]} text-white`}>{ACTION[l.action][0]}</Badge></td>
                      <td className="p-2">{l.name}</td>
                      <td className={`p-2 ${l.action === "error" ? "text-destructive" : "text-muted-foreground"}`}>{l.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
          <Button disabled={busy || !result || changes === 0} onClick={apply}>
            {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Importar {changes} linha(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
