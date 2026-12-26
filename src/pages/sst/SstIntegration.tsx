/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Integração: pasta de importação de funcionários (arquivo da folha, planilha ou XML de
 * admissão do eSocial, pela tela ou pela API), endereços da API para ERP e folha e o espaço de documentos do plano.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Copy, Download, FolderInput, HardDrive, KeyRound, Loader2, Plug, Upload } from "lucide-react";

type Company = { id: string; name: string; trade_name: string | null };
type ImportError = { line: number; name: string; error: string };
type Imp = { id: string; company: string; trade_name: string | null; source: "upload" | "api"; file_name: string; format: string; status: "done" | "partial" | "error";
  total: number; created_count: number; updated_count: number; error_count: number; errors: ImportError[]; file_url: string | null; created_at: string; user_name: string | null; token_name: string | null };
type Overview = { storage: { used: number; limit: number | null; percent: number | null }; imports: Imp[]; tokens: number };

const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";
const size = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
const when = (v: string) => new Date(v.replace(" ", "T")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const STATUS: Record<Imp["status"], { label: string; variant: "default" | "secondary" | "destructive" }> = {
  done: { label: "Importado", variant: "default" }, partial: { label: "Com erros", variant: "secondary" }, error: { label: "Falhou", variant: "destructive" },
};
const ENDPOINTS: [string, string, string][] = [
  ["GET", "/sst/empresas", "Empresas atendidas (id, nome, CNPJ, CNAE, grau de risco)."],
  ["GET", "/sst/funcionarios?empresa_id=&cpf=&situacao=", "Funcionários com setor, cargo, CBO, admissão e desligamento. Situação: active, away ou dismissed."],
  ["POST", "/sst/funcionarios", "Envia funcionários para a pasta de importação: {\"empresa_id\": \"...\", \"funcionarios\": [{\"nome\", \"cpf\", \"admissao\", \"setor\", \"cargo\", ...}]} ou o campo arquivo (CSV, XLSX ou XML do eSocial). CPF já cadastrado é atualizado; desligamento informado desliga."],
  ["GET", "/sst/asos?desde=aaaa-mm-dd&empresa_id=", "ASO emitidos desde a data, com resultado e código de conferência."],
  ["GET", "/sst/exames?desde=&empresa_id=", "Exames feitos, com o resultado e a próxima data."],
  ["GET", "/sst/afastamentos?desde=&empresa_id=", "Afastamentos com CID, início, fim e dias, para lançar na folha."],
];

function readBase64(f: File): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => fail(new Error("Não foi possível ler o arquivo."));
    r.readAsDataURL(f);
  });
}

export default function SstIntegrationPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [data, setData] = useState<Overview | null>(null);
  const [denied, setDenied] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [detail, setDetail] = useState<Imp | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    if (!tenant) return;
    db.functions.invoke("sst-integration", { body: { tenant_id: tenant, action: "overview" } }).then(({ data: d, error }) => {
      if (error) { if (/administradores/.test(msg(error))) setDenied(true); else toast.error(msg(error)); return; }
      setData(d as Overview);
    });
  }, [tenant]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!tenant) return;
    db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", tenant).eq("is_active", true).order("name").then(({ data: c }) => {
      setCompanies((c as Company[]) ?? []);
      setCompany((cur) => cur || (c as Company[])?.[0]?.id || "");
    });
  }, [tenant]);

  const send = async (files: FileList | File[] | null) => {
    const list = [...(files ?? [])];
    if (!list.length || !company) return;
    setBusy(true);
    for (const f of list) {
      if (f.size > 10 * 1024 * 1024) { toast.error(`${f.name}: maior que 10 MB.`); continue; }
      try {
        const { data: r, error } = await db.functions.invoke("sst-integration", { body: { tenant_id: tenant, action: "import", company_id: company, file_name: f.name, file: await readBase64(f) } });
        if (error) throw error;
        const res = r as { created: number; updated: number; errors: ImportError[] };
        const text = `${f.name}: ${res.created} novo(s), ${res.updated} atualizado(s)`;
        if (res.errors.length) toast.warning(`${text} e ${res.errors.length} linha(s) com erro.`); else toast.success(`${text}.`);
      } catch (e) { toast.error(`${f.name}: ${msg(e)}`); }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    load();
  };

  const base = `${window.location.origin}/api/v1`;
  const example = `curl -X POST ${base}/sst/funcionarios \\\n  -H "Authorization: Bearer SEU_TOKEN" -H "Content-Type: application/json" \\\n  -d '{"empresa_id": "${company || "ID_DA_EMPRESA"}", "funcionarios": [{"nome": "Maria da Silva", "cpf": "52998224725", "admissao": "2026-01-02", "setor": "Produção", "cargo": "Soldador"}]}'`;
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Copiado."));
  const st = data?.storage;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={Plug} title="Integração SST" description="Pasta de importação de funcionários, API para ERP e folha de pagamento e espaço de documentos do plano." />
        {denied ? <Card><CardContent className="py-10 text-center text-muted-foreground">Só administradores e gerentes cuidam da integração.</CardContent></Card> : <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><FolderInput className="h-4 w-4" />Pasta de importação</CardTitle>
                <CardDescription>Solte aqui o arquivo da folha: planilha (.xlsx ou .csv com Nome e CPF) ou XML de admissão do eSocial (S-2200 e S-2300). CPF já cadastrado é atualizado; quem vier com data de desligamento é desligado.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1 min-w-[240px]"><Label>Empresa atendida</Label>
                    <Select value={company} onValueChange={setCompany}><SelectTrigger aria-label="Empresa atendida"><SelectValue placeholder="Escolha" /></SelectTrigger>
                      <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                    </Select></div>
                  <Button variant="outline" asChild><a href={`data:text/csv;charset=utf-8,${encodeURIComponent("Nome;CPF;Matrícula;Nascimento;Sexo;Admissão;Desligamento;Unidade;Setor;Cargo;CBO;GHE;WhatsApp;E-mail\nMaria da Silva;529.982.247-25;001;15/03/1990;F;02/01/2024;;Matriz;Produção;Soldador;7243-15;GHE-01;(11) 99999-0000;maria@empresa.com\n")}`} download="modelo-funcionarios.csv"><Download className="h-4 w-4 mr-2" />Modelo</a></Button>
                </div>
                <div role="button" tabIndex={0} aria-label="Escolher arquivos para importar"
                  onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); void send(e.dataTransfer.files); }}
                  className={`rounded-lg border-2 border-dashed p-8 text-center text-sm cursor-pointer transition-colors ${drag ? "border-primary bg-primary/5" : "hover:bg-muted/50"} ${!company ? "opacity-50 pointer-events-none" : ""}`}>
                  {busy ? <Loader2 className="h-6 w-6 mx-auto animate-spin" /> : <Upload className="h-6 w-6 mx-auto text-muted-foreground" />}
                  <p className="mt-2 font-medium">{busy ? "Importando..." : "Arraste os arquivos ou clique para escolher"}</p>
                  <p className="text-xs text-muted-foreground">Até 10 MB e 5.000 funcionários por arquivo. Uma cópia fica guardada no histórico.</p>
                </div>
                <input ref={input} type="file" multiple accept=".csv,.xlsx,.xml,.json" className="hidden" onChange={(e) => void send(e.target.files)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><HardDrive className="h-4 w-4" />Espaço de documentos</CardTitle>
                <CardDescription>Laudos externos, fotos das inspeções, atestados, documentos dos portais e arquivos importados.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {!st ? <Loader2 className="h-5 w-5 animate-spin" /> : <>
                  <div className="text-2xl font-semibold">{size(st.used)}</div>
                  {st.limit ? <>
                    <Progress value={st.percent ?? 0} aria-label="Espaço usado" />
                    <p className="text-sm text-muted-foreground">{st.percent}% de {size(st.limit)} do seu plano.{(st.percent ?? 0) >= 90 ? " Quase cheio: apague arquivos antigos ou fale com o suporte para ampliar." : ""}</p>
                  </> : <p className="text-sm text-muted-foreground">Seu plano não limita o espaço.</p>}
                </>}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Histórico da pasta</CardTitle><CardDescription>Cada arquivo recebido pela tela ou pela API, com o resultado e as linhas com erro.</CardDescription></CardHeader>
            <CardContent>
              {!data ? <Loader2 className="h-5 w-5 animate-spin" /> : !data.imports.length ? <p className="text-sm text-muted-foreground py-6 text-center">Nenhum arquivo importado ainda.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Empresa</TableHead><TableHead>Origem</TableHead><TableHead className="text-right">Novos</TableHead><TableHead className="text-right">Atualizados</TableHead><TableHead className="text-right">Erros</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {data.imports.map((i) => (
                      <TableRow key={i.id} className="cursor-pointer" onClick={() => setDetail(i)}>
                        <TableCell><span className="font-medium">{i.file_name}</span><div className="text-xs text-muted-foreground">{when(i.created_at)} · {i.format.toUpperCase()}</div></TableCell>
                        <TableCell>{i.trade_name || i.company}</TableCell>
                        <TableCell className="text-sm">{i.source === "api" ? <span className="flex items-center gap-1"><KeyRound className="h-3 w-3" />API {i.token_name ? `(${i.token_name})` : ""}</span> : i.user_name || "Tela"}</TableCell>
                        <TableCell className="text-right">{i.created_count}</TableCell>
                        <TableCell className="text-right">{i.updated_count}</TableCell>
                        <TableCell className="text-right">{i.error_count}</TableCell>
                        <TableCell><Badge variant={STATUS[i.status].variant}>{STATUS[i.status].label}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2"><Plug className="h-4 w-4" />API para ERP e folha</CardTitle>
              <CardDescription>
                Endereço base: <code>{base}</code>. Use um token de <Link to="/api-tokens" className="underline">Integrações › API</Link> no cabeçalho <code>Authorization: Bearer</code>
                {data ? ` (${data.tokens} token${data.tokens === 1 ? "" : "s"} ativo${data.tokens === 1 ? "" : "s"})` : ""}. Listas com <code>pagina</code> e <code>por_pagina</code> (até 500).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="divide-y text-sm">
                {ENDPOINTS.map(([m, p, d]) => (
                  <div key={m + p} className="py-2 flex flex-wrap gap-2">
                    <span className="font-mono font-semibold w-14">{m}</span>
                    <span className="font-mono w-80 break-all">{p}</span>
                    <span className="text-muted-foreground flex-1 min-w-[200px]">{d}</span>
                  </div>
                ))}
              </div>
              <div className="relative">
                <pre className="bg-muted p-3 rounded text-xs overflow-x-auto whitespace-pre-wrap">{example}</pre>
                <Button size="sm" variant="ghost" className="absolute top-1 right-1" onClick={() => copy(example)} aria-label="Copiar exemplo"><Copy className="h-3 w-3" /></Button>
              </div>
            </CardContent>
          </Card>
        </>}
      </div>
      {detail && (
        <Dialog open onOpenChange={(o) => !o && setDetail(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader><DialogTitle>{detail.file_name}</DialogTitle>
              <DialogDescription>{detail.total} linha(s): {detail.created_count} novo(s), {detail.updated_count} atualizado(s), {detail.error_count} com erro.</DialogDescription></DialogHeader>
            {detail.errors.length ? (
              <div className="max-h-[50vh] overflow-y-auto">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-20">Linha</TableHead><TableHead>Nome</TableHead><TableHead>Problema</TableHead></TableRow></TableHeader>
                  <TableBody>{detail.errors.map((e, n) => <TableRow key={n}><TableCell>{e.line}</TableCell><TableCell>{e.name}</TableCell><TableCell>{e.error}</TableCell></TableRow>)}</TableBody>
                </Table>
              </div>
            ) : <p className="text-sm text-muted-foreground">Todas as linhas foram importadas.</p>}
            {detail.file_url && <Button variant="outline" asChild><a href={detail.file_url} target="_blank" rel="noreferrer"><Download className="h-4 w-4 mr-2" />Baixar o arquivo recebido</a></Button>}
          </DialogContent>
        </Dialog>
      )}
    </AppLayout>
  );
}
