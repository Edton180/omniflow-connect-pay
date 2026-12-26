/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Público do disparo vindo de planilha (.xlsx ou .csv, até 50 mil linhas): a pessoa diz qual
 * coluna é o telefone e qual é o nome (DE-PARA); as demais viram variáveis da mensagem, como
 * {{numero_do_pedido}}. Quem ainda não é contato é cadastrado ao criar a campanha.
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { readSheet, type Row } from "@/lib/sheet-read";
import { buildXlsx } from "@/lib/xlsx-lite";

export interface SheetRow {
  phone: string;
  name?: string;
  vars?: Record<string, string>;
}

export const MAX_SHEET_ROWS = 50000;

/** Mesmo nome que o servidor usa: "Número do pedido" vira numero_do_pedido. */
export function varName(header: string): string {
  return header
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

type Role = "phone" | "name" | "var" | "skip";

function guessRole(header: string): Role {
  const h = varName(header);
  if (/^(telefone|celular|whatsapp|fone|phone|numero|contato)/.test(h)) return "phone";
  if (/^(nome|name|cliente)/.test(h)) return "name";
  return "var";
}

/** Linhas com telefone válido, conforme o papel escolhido para cada coluna. */
function compute(roles: Role[], headers: string[], data: Row[]) {
  const phoneCol = roles.indexOf("phone");
  const nameCol = roles.indexOf("name");
  const varCols = roles.map((r, i) => (r === "var" ? i : -1)).filter((i) => i >= 0);
  const variables = varCols.map((i) => varName(headers[i])).filter(Boolean);
  const rows: SheetRow[] = [];
  let invalid = 0;
  if (phoneCol < 0) return { rows, invalid, variables: [] as string[] };
  for (const r of data) {
    const digits = String(r[phoneCol] ?? "").replace(/\D+/g, "");
    if (digits.length < 8 || digits.length > 15) { invalid++; continue; }
    const vars: Record<string, string> = {};
    varCols.forEach((i) => { vars[headers[i]] = String(r[i] ?? "").trim(); });
    rows.push({ phone: digits, name: nameCol >= 0 ? String(r[nameCol] ?? "").trim() : undefined, vars });
  }
  return { rows, invalid, variables };
}

interface Props {
  onChange: (rows: SheetRow[] | null, variables: string[]) => void;
}

export function SheetAudience({ onChange }: Props) {
  const [file, setFile] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<Row[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);

  const result = useMemo(() => compute(roles, headers, data), [roles, data, headers]);

  const apply = (nextRoles: Role[], nextHeaders = headers, nextData = data) => {
    setRoles(nextRoles);
    const r = compute(nextRoles, nextHeaders, nextData);
    onChange(r.rows.length ? r.rows : null, r.variables);
  };

  const load = async (f: File) => {
    setLoading(true);
    setError(null);
    try {
      const sheet = await readSheet(f);
      const [head, ...body] = sheet;
      if (!head || body.length === 0) throw new Error("A planilha está vazia ou só tem o cabeçalho.");
      if (body.length > MAX_SHEET_ROWS) throw new Error(`A planilha tem ${body.length.toLocaleString("pt-BR")} linhas. O limite é ${MAX_SHEET_ROWS.toLocaleString("pt-BR")} por campanha.`);
      const hs = head.map((h, i) => String(h ?? "").trim() || `Coluna ${i + 1}`);
      const guessed = hs.map(guessRole);
      // Só uma coluna de telefone e uma de nome
      const fixed = guessed.map((r, i) => (r !== "var" && guessed.indexOf(r) !== i ? "var" : r));
      setHeaders(hs);
      setData(body);
      setFile(f.name);
      apply(fixed, hs, body);
    } catch (e: any) {
      setError(e.message || "Não foi possível ler a planilha.");
      clear();
    } finally {
      setLoading(false);
    }
  };

  const clear = () => {
    setFile(null);
    setHeaders([]);
    setData([]);
    setRoles([]);
    onChange(null, []);
  };

  const setRole = (i: number, role: Role) => {
    const next = roles.map((r, j) => (j === i ? role : role !== "var" && role !== "skip" && r === role ? "var" : r));
    apply(next);
  };

  const downloadModel = () => {
    const blob = buildXlsx([{ name: "Público", rows: [["Telefone", "Nome", "Número do pedido"], ["(11) 98888-7777", "Maria da Silva", "1234"]] }]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "modelo-publico-campanha.xlsx";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      {!file ? (
        <div className="border-2 border-dashed rounded-lg p-8 text-center space-y-3">
          <FileSpreadsheet className="h-10 w-10 mx-auto text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Envie uma planilha .xlsx ou .csv com uma coluna de telefone (até {MAX_SHEET_ROWS.toLocaleString("pt-BR")} linhas).
            As outras colunas viram variáveis da mensagem.
          </p>
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" disabled={loading} onClick={() => document.getElementById("sheet-audience")?.click()}>
              {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
              Importar planilha
            </Button>
            <Button variant="link" size="sm" onClick={downloadModel}>
              <Download className="h-4 w-4 mr-1" /> Baixar planilha modelo
            </Button>
          </div>
          <input id="sheet-audience" type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) load(f); }} />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span className="text-sm font-medium truncate">{file}</span>
              <Badge variant="secondary">{data.length.toLocaleString("pt-BR")} linhas</Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={clear}><X className="h-4 w-4 mr-1" /> Trocar</Button>
          </div>
          <div className="space-y-2">
            <Label>Diga o que é cada coluna</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {headers.map((h, i) => (
                <div key={i} className="flex items-center gap-2 border rounded-md p-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{h}</p>
                    <p className="text-xs text-muted-foreground truncate">Ex.: {String(data[0]?.[i] ?? "—")}</p>
                  </div>
                  <Select value={roles[i]} onValueChange={(v) => setRole(i, v as Role)}>
                    <SelectTrigger className="w-[150px] h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="phone">Telefone</SelectItem>
                      <SelectItem value="name">Nome</SelectItem>
                      <SelectItem value="var">Variável</SelectItem>
                      <SelectItem value="skip">Não importar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </div>
          {roles.includes("phone") ? (
            <div className="text-sm bg-muted rounded-lg p-3 space-y-1">
              <p><strong>{result.rows.length.toLocaleString("pt-BR")}</strong> telefones prontos para a campanha
                {result.invalid > 0 && <span className="text-muted-foreground"> ({result.invalid.toLocaleString("pt-BR")} linhas sem telefone válido ficam de fora)</span>}.</p>
              <p className="text-xs text-muted-foreground">Quem ainda não é contato é cadastrado ao criar a campanha. Quem pediu para não receber divulgação fica de fora.</p>
              {result.variables.length > 0 && (
                <p className="text-xs">Variáveis: {result.variables.map((v) => <code key={v} className="mr-2">{`{{${v}}}`}</code>)}</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-destructive">Escolha qual coluna é o telefone.</p>
          )}
        </>
      )}
    </div>
  );
}
