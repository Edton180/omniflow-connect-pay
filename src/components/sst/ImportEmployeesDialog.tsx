/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Importa funcionários de uma planilha (.xlsx ou .csv) ou de XML de admissão do eSocial para uma empresa atendida. Unidades, setores,
 * cargos e GHE que ainda não existem são criados pelo nome. CPF já cadastrado na empresa é atualizado.
 */
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { readSheet } from "@/lib/sheet-read";
import { buildXlsx } from "@/lib/xlsx-lite";
import { toast } from "sonner";
import { CheckCircle2, Download, FileSpreadsheet, Loader2, XCircle } from "lucide-react";
import { formatDoc, onlyDigits, parseDate, validCpf } from "@/lib/sst";

/** Colunas aceitas: o nome no cabeçalho da planilha (sem acento, minúsculo) → campo. */
const HEADERS: Record<string, string> = {
  nome: "name", "nome completo": "name", funcionario: "name", cpf: "cpf", matricula: "registration",
  nascimento: "birth_date", "data de nascimento": "birth_date", sexo: "gender", admissao: "admission_date", "data de admissao": "admission_date",
  unidade: "unit", setor: "sector", cargo: "role", funcao: "role", cbo: "cbo", ghe: "ghe",
  telefone: "phone", whatsapp: "phone", celular: "phone", email: "email", "e-mail": "email",
};
const TEMPLATE = ["Nome", "CPF", "Matrícula", "Nascimento", "Sexo", "Admissão", "Unidade", "Setor", "Cargo", "CBO", "GHE", "WhatsApp", "E-mail"];
/**
 * Lê eventos do eSocial de admissão (S-2200) e de início de trabalhador sem vínculo (S-2300), um por
 * arquivo ou vários num lote. Busca as tags pelo nome, sem depender da versão do leiaute.
 */
function readAdmissionXml(xml: string): Record<string, string | null>[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML inválido.");
  const events = [...doc.getElementsByTagNameNS("*", "evtAdmissao"), ...doc.getElementsByTagNameNS("*", "evtTSVInicio")];
  return events.map((ev) => {
    const tag = (...names: string[]) => {
      for (const n of names) {
        const v = ev.getElementsByTagNameNS("*", n)[0]?.textContent?.trim();
        if (v) return v;
      }
      return null;
    };
    return {
      name: tag("nmTrab"), cpf: tag("cpfTrab"), gender: tag("sexo"), birth_date: tag("dtNascto"),
      registration: tag("matricula"), esocial_category: tag("codCateg"), admission_date: tag("dtAdm", "dtInicio"),
      role: tag("nmCargo", "nmFuncao"), cbo: tag("CBOCargo", "CBOFuncao"),
      phone: tag("fonePrinc"), email: tag("emailPrinc"),
    };
  });
}

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

interface Parsed { line: number; data: Record<string, string | null>; error: string | null }

export function ImportEmployeesDialog({ open, onOpenChange, companies, defaultCompanyId, onDone }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  companies: { id: string; name: string }[];
  defaultCompanyId?: string | null;
  onDone: () => void;
}) {
  const { effectiveTenantId } = useAuth();
  const [companyId, setCompanyId] = useState<string>(defaultCompanyId || "");
  const [rows, setRows] = useState<Parsed[]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = useMemo(() => rows.filter((r) => !r.error), [rows]);
  useEffect(() => { if (open) setCompanyId(defaultCompanyId || ""); }, [open, defaultCompanyId]);

  const downloadTemplate = () => {
    const blob = buildXlsx([{ name: "Funcionários", rows: [TEMPLATE, ["Maria da Silva", "529.982.247-25", "001", "15/03/1990", "F", "02/01/2024", "Matriz", "Produção", "Soldador", "7243-15", "GHE-01", "(91) 99999-0000", "maria@empresa.com"]] }]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "modelo-funcionarios.xlsx";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /** Confere nome e CPF de cada registro e marca os problemas para a prévia. */
  const check = (records: { line: number; data: Record<string, string | null> }[]): Parsed[] => {
    const seen = new Set<string>();
    return records.map(({ line, data }) => {
      const cpf = onlyDigits(data.cpf).padStart(11, "0");
      data.cpf = cpf;
      let error: string | null = null;
      if (!data.name) error = "Sem nome";
      else if (!validCpf(cpf)) error = "CPF inválido";
      else if (seen.has(cpf)) error = "CPF repetido no arquivo";
      seen.add(cpf);
      const g = norm(data.gender);
      data.gender = g.startsWith("f") ? "F" : g.startsWith("m") ? "M" : null;
      return { line, data, error };
    });
  };

  const onFile = async (files: FileList | null) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setFileName(list.length > 1 ? `${list.length} arquivos` : list[0].name);
    try {
      if (list.every((f) => /\.xml$/i.test(f.name))) {
        const records = (await Promise.all(list.map((f) => f.text()))).flatMap(readAdmissionXml);
        if (!records.length) { toast.error("Nenhuma admissão (S-2200) ou início de TSV (S-2300) encontrada no XML."); setRows([]); return; }
        setRows(check(records.map((data, i) => ({ line: i + 1, data }))));
        return;
      }
      const sheet = await readSheet(list[0]);
      const head = (sheet[0] || []).map((h) => HEADERS[norm(h)] || null);
      if (!head.includes("name") || !head.includes("cpf")) { toast.error("A planilha precisa das colunas Nome e CPF na primeira linha."); setRows([]); return; }
      setRows(check(sheet.slice(1).map((r, i) => {
        const data: Record<string, string | null> = {};
        head.forEach((field, c) => {
          if (!field) return;
          const v = r[c];
          data[field] = field.endsWith("_date") ? parseDate(v) : v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
        });
        return { line: i + 2, data };
      })));
    } catch (e: any) {
      toast.error(e?.message || "Não foi possível ler o arquivo.");
      setRows([]);
    }
  };

  /** Devolve o id de cada nome (cria o que faltar). */
  const ensure = async (table: string, names: Map<string, string | null>, extra: (name: string) => Record<string, unknown> = () => ({})) => {
    const { data } = await db.from(table).select("id, name").eq("company_id", companyId);
    const ids = new Map<string, string>(((data as any[]) || []).map((d) => [norm(d.name), d.id]));
    const missing = [...names.keys()].filter((n) => !ids.has(n));
    if (missing.length) {
      const { data: created, error } = await db.from(table)
        .insert(missing.map((n) => ({ tenant_id: effectiveTenantId, company_id: companyId, name: names.get(n), ...extra(n) })))
        .select("id, name");
      if (error) throw error;
      for (const c of (created as any[]) || []) ids.set(norm(c.name), c.id);
    }
    return ids;
  };

  const run = async () => {
    if (!effectiveTenantId || !companyId || !valid.length) return;
    setBusy(true);
    try {
      const collect = (field: string) => new Map(valid.filter((r) => r.data[field]).map((r) => [norm(r.data[field]), r.data[field]]));
      const cbo = new Map(valid.filter((r) => r.data.role && r.data.cbo).map((r) => [norm(r.data.role), onlyDigits(r.data.cbo).slice(0, 6)]));
      const units = await ensure("sst_units", collect("unit"));
      const sectors = await ensure("sst_sectors", collect("sector"));
      const roles = await ensure("sst_roles", collect("role"), (n) => (cbo.get(n)?.length === 6 ? { cbo: cbo.get(n) } : {}));
      const ghes = await ensure("sst_ghes", collect("ghe"));

      const { data: existing } = await db.from("sst_employees").select("id, cpf").eq("company_id", companyId);
      const byCpf = new Map(((existing as any[]) || []).map((e) => [e.cpf, e.id]));
      const toRow = (d: Record<string, string | null>) => {
        const row: Record<string, unknown> = { name: d.name, cpf: d.cpf };
        for (const k of ["registration", "esocial_category", "birth_date", "gender", "admission_date", "phone", "email"]) if (d[k]) row[k] = d[k];
        if (d.unit) row.unit_id = units.get(norm(d.unit));
        if (d.sector) row.sector_id = sectors.get(norm(d.sector));
        if (d.role) row.role_id = roles.get(norm(d.role));
        if (d.ghe) row.ghe_id = ghes.get(norm(d.ghe));
        return row;
      };
      const news = valid.filter((r) => !byCpf.has(r.data.cpf)).map((r) => ({ ...toRow(r.data), tenant_id: effectiveTenantId, company_id: companyId, status: "active" }));
      for (let i = 0; i < news.length; i += 200) {
        const { error } = await db.from("sst_employees").insert(news.slice(i, i + 200));
        if (error) throw error;
      }
      const updates = valid.filter((r) => byCpf.has(r.data.cpf));
      for (const r of updates) {
        const { error } = await db.from("sst_employees").update(toRow(r.data)).eq("id", byCpf.get(r.data.cpf));
        if (error) throw error;
      }
      toast.success(`${news.length} funcionário(s) novo(s) e ${updates.length} atualizado(s).`);
      setRows([]);
      setFileName("");
      onOpenChange(false);
      onDone();
    } catch (e: any) {
      toast.error(e?.message || "Falha ao importar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setRows([]); setFileName(""); } }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar funcionários</DialogTitle>
          <DialogDescription>Use o modelo ou uma planilha sua com as colunas Nome e CPF (as demais são opcionais), ou escolha um ou mais XML de admissão do eSocial (S-2200 ou S-2300). Setores, cargos, unidades e GHE que não existirem são criados.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Empresa *</Label>
            <Select value={companyId} onValueChange={setCompanyId}>
              <SelectTrigger><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
              <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Planilha (.xlsx ou .csv) ou XML do eSocial</Label>
            <Input type="file" multiple accept=".xlsx,.csv,.xml,text/csv,text/xml,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => onFile(e.target.files)} />
          </div>
        </div>
        <Button variant="link" className="px-0 w-fit" onClick={downloadTemplate}><Download className="h-4 w-4 mr-1" />Baixar planilha modelo</Button>

        {rows.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm flex items-center gap-2"><FileSpreadsheet className="h-4 w-4" />{fileName}: <b>{valid.length}</b> pronta(s) para importar{rows.length > valid.length && <>, <b className="text-destructive">{rows.length - valid.length}</b> com problema</>}.</p>
            <div className="max-h-72 overflow-y-auto rounded border text-sm">
              <table className="w-full">
                <thead className="bg-muted/50 sticky top-0"><tr><th className="p-2 text-left">Linha</th><th className="p-2 text-left">Nome</th><th className="p-2 text-left">CPF</th><th className="p-2 text-left">Setor / Cargo</th><th className="p-2 text-left">Situação</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line} className="border-t">
                      <td className="p-2 text-muted-foreground">{r.line}</td>
                      <td className="p-2">{r.data.name || "—"}</td>
                      <td className="p-2 whitespace-nowrap">{formatDoc(r.data.cpf, "cpf")}</td>
                      <td className="p-2 text-muted-foreground">{[r.data.sector, r.data.role].filter(Boolean).join(" / ") || "—"}</td>
                      <td className="p-2">{r.error ? <span className="flex items-center gap-1 text-destructive"><XCircle className="h-4 w-4" />{r.error}</span> : <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-4 w-4" />OK</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={run} disabled={busy || !companyId || !valid.length}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Importar {valid.length || ""}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
