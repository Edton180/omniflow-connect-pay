/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel de chamada da sala de espera (abre na TV com o login da recepção): a última chamada em
 * destaque, com aviso sonoro, e as anteriores. Mostra só o primeiro nome e a inicial do sobrenome.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/sst-leaves";
import { panelName, type Consultation } from "@/lib/sst-clinic";
import { Megaphone } from "lucide-react";

type Called = Pick<Consultation, "id" | "queue_number" | "room" | "called_at" | "employee_id">;

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.35].forEach((t, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = i ? 660 : 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.25, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
    });
  } catch { /* navegador sem áudio */ }
}

export default function SstCallPanel() {
  const { effectiveTenantId } = useAuth();
  const [list, setList] = useState<(Called & { name: string })[]>([]);
  const [now, setNow] = useState(new Date());
  const last = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const { data } = await db.from("sst_consultations").select("id, queue_number, room, called_at, employee_id, employee:sst_employees(name)")
      .eq("tenant_id", effectiveTenantId).eq("day", todayIso()).not("called_at", "is", null).order("called_at", { ascending: false }).limit(6);
    const rows = ((data as (Called & { employee: { name: string } | null })[]) ?? []).map((r) => ({ ...r, name: panelName(r.employee?.name ?? "") }));
    const key = rows[0] ? `${rows[0].id}:${rows[0].called_at}` : null;
    if (key && last.current && key !== last.current) beep();
    last.current = key;
    setList(rows);
  }, [effectiveTenantId]);
  useEffect(() => { load(); const t = setInterval(() => { load(); setNow(new Date()); }, 4000); return () => clearInterval(t); }, [load]);

  const [first, ...rest] = list;
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <header className="flex items-center justify-between px-10 py-6 border-b border-white/10">
        <div className="flex items-center gap-3 text-2xl font-semibold"><Megaphone className="h-8 w-8 text-emerald-400" />Chamada para atendimento</div>
        <div className="text-3xl font-mono">{now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</div>
      </header>
      <main className="flex-1 grid lg:grid-cols-3 gap-8 p-10">
        <section className="lg:col-span-2 rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 flex flex-col items-center justify-center p-10 text-center shadow-2xl">
          {first ? <>
            <div className="text-3xl uppercase tracking-widest opacity-80">Senha</div>
            <div className="text-[9rem] leading-none font-bold font-mono">{String(first.queue_number ?? 0).padStart(3, "0")}</div>
            <div className="mt-6 text-6xl font-semibold">{first.name}</div>
            {first.room && <div className="mt-6 text-4xl rounded-full bg-white/15 px-8 py-3">{first.room}</div>}
          </> : <div className="text-4xl opacity-80">Aguarde ser chamado</div>}
        </section>
        <aside className="space-y-4">
          <div className="text-xl uppercase tracking-wider text-white/60">Últimas chamadas</div>
          {rest.map((r) => <div key={r.id} className="rounded-2xl bg-white/5 px-6 py-4 flex items-center justify-between">
            <div><div className="text-2xl font-semibold">{r.name}</div><div className="text-lg text-white/60">{r.room}</div></div>
            <div className="text-4xl font-mono font-bold">{String(r.queue_number ?? 0).padStart(3, "0")}</div></div>)}
        </aside>
      </main>
    </div>
  );
}
