/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Canal de denúncias anônimo (/denuncia/{link} e /denuncia para acompanhar). Sem login e sem pedir
 * nada que identifique quem denuncia; ao enviar, mostra o protocolo e a senha de acompanhamento.
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORIES, REPORT_STATUS, type ReportStatus } from "@/lib/sst-inspections";
import { CheckCircle2, Loader2, Lock, Megaphone, XCircle } from "lucide-react";

type Channel = { company: string; by: string; logo_url: string | null; categories: string[] };

export default function PublicReportChannel() {
  const { key } = useParams();
  const [ch, setCh] = useState<Channel | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"new" | "follow">(key ? "new" : "follow");
  const [f, setF] = useState({ category: "", description: "", place: "", occurred_on: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ protocol: string; secret: string } | null>(null);
  const [q, setQ] = useState({ protocol: "", secret: "" });
  const [status, setStatus] = useState<{ status: ReportStatus; reply: string | null; updated_at: string } | null>(null);

  useEffect(() => {
    document.title = "Canal de denúncias";
    if (!key) return;
    fetch(`/api/denuncia/${encodeURIComponent(key)}`, { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setCh).catch(() => setFailed(true));
  }, [key]);

  const post = async (url: string, body: unknown) => {
    setSending(true); setError("");
    const r = await fetch(url, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setSending(false);
    const data = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setError((data as { message?: string }).message || "Não foi possível enviar. Tente de novo."); return null; }
    return data;
  };
  const submit = async () => {
    if (!f.category || f.description.trim().length < 20) { setError("Escolha o assunto e conte o que aconteceu (pelo menos 20 letras)."); return; }
    const d = await post(`/api/denuncia/${encodeURIComponent(key!)}`, { ...f, place: f.place || null, occurred_on: f.occurred_on || null });
    if (d) setSent(d);
  };
  const follow = async () => { const d = await post("/api/denuncia/acompanhar", q); if (d) setStatus(d); };

  return (
    <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-background rounded-xl shadow-sm border p-6 space-y-5">
        <div className="flex items-center gap-2"><Megaphone className="h-6 w-6 text-primary" /><h1 className="text-lg font-semibold">Canal de denúncias{ch ? ` · ${ch.company}` : ""}</h1></div>
        <div className="flex gap-2 rounded-lg bg-primary/5 p-3 text-sm"><Lock className="h-4 w-4 text-primary shrink-0 mt-0.5" /><span>Você <b>não precisa se identificar</b>. Não pedimos nome, telefone ou e-mail, e não guardamos dados do seu aparelho ou da sua conexão.</span></div>
        {key && <div className="flex gap-2 text-sm"><Button size="sm" variant={mode === "new" ? "default" : "outline"} onClick={() => { setMode("new"); setError(""); }}>Fazer denúncia</Button><Button size="sm" variant={mode === "follow" ? "default" : "outline"} onClick={() => { setMode("follow"); setError(""); }}>Acompanhar</Button></div>}

        {mode === "new" && failed && <div className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm"><XCircle className="h-5 w-5 text-destructive shrink-0" /><div><b>Link do canal inválido.</b><br />Peça o link atualizado à empresa.</div></div>}
        {mode === "new" && key && !ch && !failed && <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>}
        {mode === "new" && ch && (sent ? (
          <div className="space-y-3">
            <div className="flex gap-3 rounded-lg bg-emerald-500/10 p-4 text-sm"><CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" /><div><b>Denúncia recebida.</b> Anote o protocolo e a senha. Só com eles você acompanha a resposta. Eles não aparecem de novo.</div></div>
            <div className="grid grid-cols-2 gap-3 text-center"><div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">Protocolo</div><div className="font-mono text-lg font-semibold">{sent.protocol}</div></div><div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">Senha</div><div className="font-mono text-lg font-semibold">{sent.secret}</div></div></div>
          </div>
        ) : (
          <div className="space-y-3">
            <div><Label>Assunto</Label>
              <div className="grid grid-cols-2 gap-2 mt-1">{ch.categories.map((c) => <button key={c} type="button" onClick={() => setF({ ...f, category: c })} className={`rounded-lg border p-2 text-sm text-left ${f.category === c ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50"}`}>{CATEGORIES[c] ?? c}</button>)}</div></div>
            <div><Label htmlFor="d">O que aconteceu</Label><Textarea id="d" rows={6} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Conte o que aconteceu, quem estava envolvido e se houve testemunhas. Evite dados que identifiquem você, se não quiser ser identificado." /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="p">Onde (opcional)</Label><Input id="p" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></div>
              <div><Label htmlFor="o">Quando (opcional)</Label><Input id="o" type="date" value={f.occurred_on} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} /></div>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" onClick={submit} disabled={sending}>{sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar denúncia</Button>
          </div>
        ))}

        {mode === "follow" && <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="pr">Protocolo</Label><Input id="pr" value={q.protocol} onChange={(e) => setQ({ ...q, protocol: e.target.value.toUpperCase() })} /></div>
            <div><Label htmlFor="se">Senha</Label><Input id="se" value={q.secret} onChange={(e) => setQ({ ...q, secret: e.target.value.toUpperCase() })} /></div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button className="w-full" onClick={follow} disabled={sending || !q.protocol || !q.secret}>{sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Consultar</Button>
          {status && <div className="rounded-lg border p-4 text-sm space-y-2"><div>Situação: <b>{REPORT_STATUS[status.status]}</b> <span className="text-muted-foreground">(atualizada em {new Date(status.updated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })})</span></div>
            {status.reply ? <div><div className="text-muted-foreground">Resposta da empresa:</div><div className="whitespace-pre-wrap">{status.reply}</div></div> : <div className="text-muted-foreground">Ainda sem resposta.</div>}</div>}
        </div>}
        {ch?.by && <p className="text-xs text-muted-foreground text-center">Canal mantido por {ch.by}</p>}
      </div>
    </div>
  );
}
