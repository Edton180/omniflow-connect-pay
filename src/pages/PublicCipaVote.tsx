/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Eleição da CIPA pelo link pessoal do funcionário (/cipa/votar/{link}). Sem login; o voto é secreto:
 * o sistema guarda que a pessoa votou, mas não em quem.
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2, Vote, XCircle } from "lucide-react";

type Ballot = { title: string; company: string; voter: string; ends_at: string | null; open: boolean; voted: boolean; candidates: { id: string; number: number | null; name: string; role: string | null }[] };

export default function PublicCipaVote() {
  const { token = "" } = useParams();
  const [b, setB] = useState<Ballot | null>(null);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const api = `/api/cipa/votar/${encodeURIComponent(token)}`;

  useEffect(() => {
    document.title = "Eleição da CIPA";
    fetch(api, { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setB).catch(() => setFailed(true));
  }, [api]);

  const send = async () => {
    if (choice === undefined) return;
    setSending(true); setError("");
    const r = await fetch(api, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ candidate_id: choice }) });
    setSending(false);
    if (r.ok) { setDone(true); return; }
    setError(((await r.json().catch(() => ({}))) as { message?: string }).message || "Não foi possível registrar o voto.");
  };

  const first = b?.voter?.split(" ")[0];
  return (
    <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-background rounded-xl shadow-sm border p-6 space-y-5">
        <div className="flex items-center gap-2"><Vote className="h-6 w-6 text-primary" /><h1 className="text-lg font-semibold">Eleição da CIPA</h1></div>
        {failed && <div className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm"><XCircle className="h-5 w-5 text-destructive shrink-0" /><div><b>Link de votação inválido.</b><br />Peça um novo link ao responsável pela eleição.</div></div>}
        {!b && !failed && <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>}
        {b && <>
          <div className="text-sm"><b>{b.company}</b> · {b.title}<br /><span className="text-muted-foreground">Olá, {first}. Seu voto é secreto: o sistema guarda só que você votou, nunca em quem.</span></div>
          {done || b.voted ? (
            <div className="flex gap-3 rounded-lg bg-emerald-500/10 p-4 text-sm"><CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" /><div><b>{done ? "Voto registrado." : "Você já votou."}</b><br />Obrigado por participar.</div></div>
          ) : !b.open ? (
            <div className="rounded-lg bg-muted p-4 text-sm">A votação não está aberta agora.</div>
          ) : <>
            <p className="text-sm text-muted-foreground">Escolha um candidato e toque em Confirmar voto. Votação até {b.ends_at ? new Date(b.ends_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}.</p>
            <div className="space-y-2" role="radiogroup">
              {b.candidates.map((c) => (
                <button key={c.id} role="radio" aria-checked={choice === c.id} onClick={() => setChoice(c.id)}
                  className={`w-full flex items-center gap-3 rounded-lg border p-3 text-left ${choice === c.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50"}`}>
                  <span className="h-9 w-9 shrink-0 rounded-full bg-primary/10 text-primary font-semibold flex items-center justify-center">{c.number}</span>
                  <span><b>{c.name}</b>{c.role && <span className="block text-xs text-muted-foreground">{c.role}</span>}</span>
                </button>
              ))}
              <button role="radio" aria-checked={choice === null} onClick={() => setChoice(null)}
                className={`w-full rounded-lg border p-3 text-left text-sm ${choice === null ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50"}`}>Votar em branco</button>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" disabled={choice === undefined || sending} onClick={send}>{sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar voto</Button>
          </>}
        </>}
      </div>
    </div>
  );
}
