/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Pesquisa psicossocial anônima (/psicossocial/{link}). Sem login e sem nada que identifique quem
 * responde: só o setor (escolhido pela pessoa) e as respostas de 1 a 5.
 */
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Brain, CheckCircle2, Loader2, Lock, XCircle } from "lucide-react";

type Form = { title: string; intro: string | null; company: string; by: string; logo_url: string | null; sectors: { id: string; name: string }[]; scale: string[]; questions: { id: string; text: string }[] };

export default function PublicPsychosocialSurvey() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const [form, setForm] = useState<Form | null>(null);
  const [failed, setFailed] = useState("");
  const [sector, setSector] = useState(params.get("s") ?? "");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.title = "Pesquisa sobre o ambiente de trabalho";
    fetch(`/api/psicossocial/${encodeURIComponent(token ?? "")}`, { headers: { Accept: "application/json" } })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || "Pesquisa não encontrada."); return d as Form; })
      .then((d) => { setForm(d); setSector((s) => (d.sectors.some((x) => x.id === s) ? s : "")); })
      .catch((e: Error) => setFailed(e.message));
  }, [token]);

  const missing = form ? form.questions.filter((q) => !answers[q.id]).length : 0;
  const submit = async () => {
    if (!form) return;
    if (form.sectors.length && !sector) { setError("Escolha o seu setor."); return; }
    if (missing) { setError(`Faltam ${missing} pergunta(s).`); return; }
    setSending(true); setError("");
    const channel = ["qr", "whatsapp", "email", "sms"].includes(params.get("c") ?? "") ? params.get("c") : "link";
    const r = await fetch(`/api/psicossocial/${encodeURIComponent(token!)}`, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ sector_id: sector || null, answers, channel }) }).catch(() => null);
    setSending(false);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setError((d as { message?: string }).message || "Não foi possível enviar. Tente de novo."); return; }
    setDone(true); window.scrollTo(0, 0);
  };

  return (
    <div className="min-h-screen bg-muted/30 flex justify-center p-4">
      <div className="w-full max-w-2xl bg-background rounded-xl shadow-sm border p-6 space-y-5 h-fit">
        <div className="flex items-center gap-3">
          {form?.logo_url ? <img src={form.logo_url} alt="" className="h-10 max-w-32 object-contain" /> : <Brain className="h-6 w-6 text-primary" />}
          <div><h1 className="text-lg font-semibold">{form?.title ?? "Pesquisa sobre o ambiente de trabalho"}</h1>{form && <p className="text-sm text-muted-foreground">{form.company}</p>}</div>
        </div>
        {failed && <div className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm"><XCircle className="h-5 w-5 text-destructive shrink-0" /><div>{failed}</div></div>}
        {!form && !failed && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>}
        {form && done && (
          <div className="flex flex-col items-center gap-3 py-8 text-center"><CheckCircle2 className="h-12 w-12 text-emerald-600" /><h2 className="text-lg font-semibold">Resposta enviada. Obrigado!</h2><p className="text-sm text-muted-foreground max-w-sm">A sua opinião ajuda a melhorar o ambiente de trabalho. As respostas são vistas só em conjunto, por setor.</p></div>
        )}
        {form && !done && (
          <>
            <div className="flex gap-2 rounded-lg bg-primary/5 p-3 text-sm"><Lock className="h-4 w-4 text-primary shrink-0 mt-0.5" /><span><b>Pesquisa anônima.</b> Não pedimos nome, CPF, telefone nem e-mail. O resultado só aparece por setor, e setor com poucas respostas não aparece.</span></div>
            {form.intro && <p className="text-sm">{form.intro}</p>}
            {form.sectors.length > 0 && (
              <div className="space-y-1"><Label>Seu setor</Label>
                <Select value={sector} onValueChange={setSector}><SelectTrigger className="max-w-xs"><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{form.sectors.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent></Select></div>
            )}
            <div className="space-y-3">
              {form.questions.map((q, k) => (
                <fieldset key={q.id} className={cn("rounded-lg border p-3", error && !answers[q.id] && "border-destructive/60")}>
                  <legend className="sr-only">Pergunta {k + 1}</legend>
                  <p className="text-sm font-medium mb-2">{k + 1}. {q.text}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-1" role="radiogroup" aria-label={q.text}>
                    {form.scale.map((label, i) => (
                      <button key={label} type="button" role="radio" aria-checked={answers[q.id] === i + 1} onClick={() => setAnswers({ ...answers, [q.id]: i + 1 })}
                        className={cn("min-w-0 break-words rounded-md border px-2 py-2 text-sm sm:text-xs transition-colors", answers[q.id] === i + 1 ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted")}>{label}</button>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{form.questions.length - missing} de {form.questions.length} respondidas</span>
              <Button onClick={submit} disabled={sending}>{sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar respostas</Button></div>
            <p className="text-xs text-center text-muted-foreground">{form.by}</p>
          </>
        )}
      </div>
    </div>
  );
}
