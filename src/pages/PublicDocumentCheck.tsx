/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Conferência pública de documentos de SST: /validar/{código}. Aberta pelo QR Code do certificado
 * de treinamento ou do ASO, ou digitando o código impresso no laudo/programa. Sem login.
 */
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle2, Loader2, SearchCheck, ShieldAlert, XCircle } from "lucide-react";

type Result = {
  type: "certificate" | "program" | "aso"; code: string; issuer: string; title: string; company: string; issued_at: string | null; valid_until: string | null; expired: boolean;
  kind?: string; nr?: string | null; hours?: number | null; person?: string; cpf?: string | null; starts_at?: string; instructor?: string | null; exam_date?: string; result?: string | null;
};
const day = (v: string | null | undefined) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "");

export default function PublicDocumentCheck() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(code);
  const [state, setState] = useState<"idle" | "loading" | "found" | "missing">(code ? "loading" : "idle");
  const [doc, setDoc] = useState<Result | null>(null);

  useEffect(() => {
    document.title = "Conferir documento";
    if (!/^[A-Za-z0-9]{10}$/.test(code)) { setState(code ? "missing" : "idle"); return; }
    setState("loading");
    fetch(`/api/validar/${encodeURIComponent(code)}`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Result) => { setDoc(d); setState("found"); })
      .catch(() => setState("missing"));
  }, [code]);

  const row = (label: string, value: string | null | undefined) => value ? <div className="flex justify-between gap-4 py-2 border-b last:border-0"><span className="text-muted-foreground">{label}</span><span className="font-medium text-right">{value}</span></div> : null;

  return (
    <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-background rounded-xl shadow-sm border p-6 space-y-5">
        <div className="flex items-center gap-2"><SearchCheck className="h-6 w-6 text-primary" /><h1 className="text-lg font-semibold">Conferir documento</h1></div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const c = input.trim().toUpperCase(); if (c) navigate(`/validar/${c}`); }}>
          <Input value={input} onChange={(e) => setInput(e.target.value.toUpperCase())} placeholder="Código do documento" maxLength={10} aria-label="Código do documento" />
          <Button type="submit">Conferir</Button>
        </form>
        {state === "loading" && <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>}
        {state === "missing" && <div className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm"><XCircle className="h-5 w-5 text-destructive shrink-0" /><div><b>Documento não encontrado.</b><br />Confira o código. Documento cancelado ou ainda não emitido também não aparece aqui.</div></div>}
        {state === "found" && doc && <>
          <div className={`flex gap-3 rounded-lg p-4 text-sm ${doc.expired ? "bg-amber-500/10" : "bg-emerald-500/10"}`}>
            {doc.expired ? <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" /> : <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />}
            <div><b>{doc.type === "certificate" ? "Certificado autêntico" : "Documento autêntico"}{doc.expired ? ", com a validade vencida" : ""}.</b><br />Emitido por {doc.issuer}.</div>
          </div>
          <div className="text-sm">
            {row(doc.type === "certificate" ? "Treinamento" : "Documento", doc.title)}
            {doc.type === "program" && doc.kind !== doc.title && row("Tipo", doc.kind)}
            {row("Norma", doc.nr)}
            {row("Carga horária", doc.hours ? `${String(doc.hours).replace(".", ",")} h` : null)}
            {row(doc.type === "aso" ? "Funcionário" : "Participante", doc.person)}
            {row("CPF", doc.cpf)}
            {row("Empresa", doc.company)}
            {row("Realizado em", day(doc.starts_at))}
            {row("Data do exame", day(doc.exam_date))}
            {row("Conclusão", doc.result)}
            {row("Instrutor", doc.instructor)}
            {row("Emitido em", day(doc.issued_at))}
            {row("Válido até", day(doc.valid_until))}
            {row("Código", doc.code)}
          </div>
        </>}
      </div>
    </div>
  );
}
