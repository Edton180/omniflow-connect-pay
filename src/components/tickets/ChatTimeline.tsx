/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Peças da conversa usadas em Atendimentos e em Detalhes do ticket: separador de dia
 * ("Hoje", "Ontem", data), hora de cada mensagem, nota interna e a faixa da janela de 24 h
 * do WhatsApp oficial.
 */
import { Fragment } from "react";
import { format, isToday, isYesterday, isSameDay, isSameYear } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Hoje", "Ontem", "segunda-feira, 21 de dezembro" ou com o ano, se for de outro ano. */
export function dayLabel(date: Date, now = new Date()): string {
  if (isToday(date)) return "Hoje";
  if (isYesterday(date)) return "Ontem";
  return format(date, isSameYear(date, now) ? "EEEE, d 'de' MMMM" : "d 'de' MMMM 'de' yyyy", { locale: ptBR });
}

/** Hora da mensagem (14:32); a data completa fica no title. */
export function MessageTime({ at, className }: { at: string; className?: string }) {
  const d = new Date(at);
  return (
    <time dateTime={at} title={format(d, "dd/MM/yyyy 'às' HH:mm:ss")} className={cn("text-[11px] tabular-nums", className)}>
      {format(d, "HH:mm")}
    </time>
  );
}

/** Lista as mensagens pondo o separador de dia antes da primeira de cada dia. */
export function WithDaySeparators<T extends { id: string; created_at: string }>({ messages, children }: {
  messages: T[];
  children: (message: T) => React.ReactNode;
}) {
  return (
    <>
      {messages.map((m, i) => {
        const d = new Date(m.created_at);
        const newDay = i === 0 || !isSameDay(d, new Date(messages[i - 1].created_at));
        return (
          <Fragment key={m.id}>
            {newDay && (
              <div className="flex justify-center py-1" role="separator">
                <span className="rounded-full border bg-background px-3 py-0.5 text-xs font-medium text-muted-foreground first-letter:uppercase">
                  {dayLabel(d)}
                </span>
              </div>
            )}
            {children(m)}
          </Fragment>
        );
      })}
    </>
  );
}

/** Classes da bolha de nota interna (só a equipe vê). */
export const privateNoteBubble = "bg-amber-50 text-amber-950 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-800";

export function PrivateNoteLabel() {
  return (
    <div className="mb-1 flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
      <Lock className="h-3 w-3" />
      Nota interna (só a equipe vê)
    </div>
  );
}

const WINDOW_MS = 24 * 3600 * 1000;

/** Janela de 24 h do WhatsApp oficial: conta da última mensagem do cliente. */
export function wabaWindow(channel: string | null | undefined, messages: { is_from_contact?: boolean | null; created_at: string }[], now = Date.now()) {
  const isWaba = ["whatsapp", "waba"].includes(channel || "");
  const lastInbound = messages.filter((m) => m.is_from_contact).reduce((max, m) => Math.max(max, new Date(m.created_at).getTime()), 0);
  const closesAt = lastInbound ? lastInbound + WINDOW_MS : 0;
  return { isWaba, windowOpen: closesAt > now, closesAt };
}

export function WabaWindowStrip({ windowOpen, closesAt }: { windowOpen: boolean; closesAt: number }) {
  return (
    <p className={cn("flex-1 text-xs", windowOpen ? "text-muted-foreground" : "font-medium text-destructive")}>
      {windowOpen
        ? `Janela de 24 h aberta até ${format(new Date(closesAt), isToday(new Date(closesAt)) ? "HH:mm" : "dd/MM 'às' HH:mm")}: pode enviar mensagens livres.`
        : "Janela de 24 h fechada: envie um template aprovado para retomar a conversa."}
    </p>
  );
}
