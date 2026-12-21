/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Selo de situação com cor que diz o estado, igual em todas as telas:
 * verde = ok/ativo, azul = informação/teste, âmbar = atenção, vermelho = erro, cinza = inativo.
 */
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "info" | "warning" | "danger" | "neutral";

const TONES: Record<StatusTone, string> = {
  success: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/40 dark:text-emerald-300",
  info: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950/40 dark:text-sky-300",
  warning: "bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950/40 dark:text-amber-300",
  danger: "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/40 dark:text-red-300",
  neutral: "bg-muted text-muted-foreground ring-border",
};

/** Situações comuns do sistema já com o texto em português e a cor certa. */
const KNOWN: Record<string, [string, StatusTone]> = {
  active: ["Ativa", "success"], connected: ["Conectado", "success"], paid: ["Paga", "success"], approved: ["Aprovado", "success"],
  trial: ["Teste", "info"], pending: ["Pendente", "warning"], processing: ["Processando", "info"],
  expired: ["Vencida", "warning"], overdue: ["Vencida", "warning"], suspended: ["Suspensa", "danger"],
  cancelled: ["Cancelada", "neutral"], canceled: ["Cancelada", "neutral"], rejected: ["Recusado", "danger"], failed: ["Falhou", "danger"],
  disconnected: ["Desconectado", "neutral"], inactive: ["Inativo", "neutral"],
};

export function statusInfo(status: string | null | undefined): [string, StatusTone] {
  return KNOWN[String(status || "")] || [String(status || "—"), "neutral"];
}

export function StatusBadge({ status, label, tone, className }: { status?: string | null; label?: string; tone?: StatusTone; className?: string }) {
  const [l, t] = statusInfo(status);
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone || t], className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {label || l}
    </span>
  );
}
