/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Proposta de Segurança e Saúde no Trabalho aberta pelo link mandado no WhatsApp (/proposta-sst/{link}).
 * Sem login: o cliente vê os valores e aceita ou recusa, dizendo o nome; aceita, vira contrato na clínica.
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { brl } from "@/lib/rtc";
import { fmtDate } from "@/lib/sst";
import { CheckCircle2, FileText, Loader2, XCircle } from "lucide-react";

type Data = {
  clinic: { name: string; logo_url: string | null; color: string | null };
  quote: { number: string; prospect_name: string; contact_name: string | null; lives: number; monthly_fee: number; price_per_life: number; monthly_total: number;
    items: { kind: string; description: string; price: number }[]; valid_until: string; notes: string | null; status: string; decided_at: string | null; decided_name: string | null };
};
const KIND: Record<string, string> = { exam: "Exame", training: "Treinamento", program: "Programa ou laudo", other: "Serviço" };

export default function PublicSstQuote() {
  const { key = "" } = useParams();
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"accept" | "reject" | null>(null);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const api = `/api/proposta-sst/${encodeURIComponent(key)}`;

  const load = () => fetch(api, { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setFailed(true));
  useEffect(() => { document.title = "Proposta de Segurança do Trabalho"; void load(); }, [api]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async () => {
    if (!mode) return;
    setSending(true); setError("");
    const r = await fetch(`${api}/${mode === "accept" ? "aceitar" : "recusar"}`, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ name, reason }) });
    setSending(false);
    if (r.ok) { setMode(null); void load(); return; }
    setError(((await r.json().catch(() => ({}))) as { message?: string }).message || "Não foi possível registrar a resposta.");
  };

  const q = d?.quote;
  const color = d?.clinic.color || undefined;
  return (
    <div className="min-h-screen bg-muted/30 flex items-start sm:items-center justify-center p-4">
      <div className="w-full max-w-xl bg-background rounded-xl shadow-sm border p-6 space-y-5">
        {failed && <div className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm"><XCircle className="h-5 w-5 text-destructive shrink-0" /><div><b>Link de proposta inválido.</b><br />Peça um novo link a quem mandou a proposta.</div></div>}
        {!d && !failed && <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>}
        {d && q && <>
          <div className="flex items-center gap-3">
            {d.clinic.logo_url ? <img src={d.clinic.logo_url} alt="" className="h-10 w-10 rounded object-contain" /> : <FileText className="h-8 w-8" style={{ color }} />}
            <div><h1 className="text-lg font-semibold">{d.clinic.name}</h1><p className="text-xs text-muted-foreground">Proposta nº {q.number} · Segurança e Saúde no Trabalho</p></div>
          </div>
          <div className="text-sm">Para <b>{q.prospect_name}</b>{q.contact_name ? `, aos cuidados de ${q.contact_name}` : ""}.</div>
          <div className="rounded-lg border divide-y text-sm">
            {q.monthly_fee > 0 && <div className="flex justify-between p-3"><span>Mensalidade</span><b>{brl(q.monthly_fee)}</b></div>}
            {q.price_per_life > 0 && <div className="flex justify-between p-3"><span>Por vida (funcionário ativo){q.lives ? ` · ${q.lives} vidas` : ""}</span><b>{brl(q.price_per_life)}</b></div>}
            <div className="flex justify-between p-3 bg-muted/50"><span>Total mensal estimado</span><b className="text-base">{brl(q.monthly_total)}</b></div>
          </div>
          {q.items.length > 0 && <div className="space-y-1">
            <h2 className="text-sm font-medium">Serviços cobrados quando feitos</h2>
            <div className="rounded-lg border divide-y text-sm">
              {q.items.map((i, n) => <div key={n} className="flex justify-between p-2.5"><span><span className="text-xs text-muted-foreground mr-2">{KIND[i.kind] ?? ""}</span>{i.description}</span><span>{brl(i.price)}</span></div>)}
            </div>
          </div>}
          {q.notes && <p className="text-sm whitespace-pre-line text-muted-foreground">{q.notes}</p>}
          {q.status === "accepted" || q.status === "rejected" ? (
            <div className={`flex gap-3 rounded-lg p-4 text-sm ${q.status === "accepted" ? "bg-emerald-500/10" : "bg-muted"}`}>
              {q.status === "accepted" ? <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
              <div><b>{q.status === "accepted" ? "Proposta aceita." : "Proposta recusada."}</b><br />Resposta de {q.decided_name}{q.decided_at ? ` em ${fmtDate(q.decided_at.slice(0, 10))}` : ""}. {q.status === "accepted" ? `A ${d.clinic.name} vai entrar em contato para começar.` : "Obrigado pelo retorno."}</div>
            </div>
          ) : q.status === "expired" ? (
            <div className="rounded-lg bg-muted p-4 text-sm">Esta proposta venceu em {fmtDate(q.valid_until)}. Peça uma nova a {d.clinic.name}.</div>
          ) : mode ? (
            <div className="space-y-3 rounded-lg border p-4">
              <div className="space-y-1"><Label htmlFor="n">Seu nome completo</Label><Input id="n" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></div>
              {mode === "reject" && <div className="space-y-1"><Label htmlFor="r">Motivo (opcional)</Label><Textarea id="r" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} /></div>}
              <p className="text-xs text-muted-foreground">{mode === "accept" ? "Ao aceitar, você confirma que responde pela empresa e concorda com os valores acima." : "A clínica recebe o aviso da recusa."}</p>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setMode(null)}>Voltar</Button>
                <Button variant={mode === "reject" ? "destructive" : "default"} onClick={decide} disabled={sending || name.trim().length < 3}>
                  {sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{mode === "accept" ? "Confirmar aceite" : "Confirmar recusa"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Válida até {fmtDate(q.valid_until)}.</p>
              <div className="flex gap-2"><Button className="flex-1" onClick={() => setMode("accept")} style={color ? { background: color } : undefined}>Aceitar proposta</Button>
                <Button className="flex-1" variant="outline" onClick={() => setMode("reject")}>Recusar</Button></div>
            </div>
          )}
        </>}
      </div>
    </div>
  );
}
