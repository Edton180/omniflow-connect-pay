/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho: máquinas e equipamentos (NR-12) e suas não conformidades. Os códigos
 * dos assuntos são os mesmos do servidor (SstRules::NR12_TOPICS).
 */
export interface SstMachine {
  id: string;
  company_id: string;
  sector_id: string | null;
  name: string;
  kind: string | null;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  year: number | null;
  capacity: string | null;
  energy: string | null;
  location: string | null;
  has_manual: boolean;
  operators_trained: boolean;
  inspected_at: string | null;
  status: "adequate" | "pending" | "blocked";
  notes: string | null;
  is_active: boolean;
}

export interface SstMachineFinding {
  id: string;
  machine_id: string;
  topic: string;
  description: string;
  severity: "low" | "medium" | "high";
  status: "open" | "fixed";
  action_id: string | null;
  fixed_at: string | null;
}

export const NR12_TOPICS: Record<string, string> = {
  arranjo: "Arranjo físico e instalações",
  eletrica: "Instalações e dispositivos elétricos",
  acionamento: "Dispositivos de partida, acionamento e parada",
  protecoes: "Sistemas de segurança (proteções)",
  emergencia: "Parada de emergência",
  pressurizados: "Componentes pressurizados",
  transportadores: "Transportadores de materiais",
  ergonomia: "Aspectos ergonômicos",
  riscos_adicionais: "Riscos adicionais",
  manutencao: "Manutenção, inspeção e reparo",
  sinalizacao: "Sinalização",
  manuais: "Manuais",
  procedimentos: "Procedimentos de trabalho e segurança",
  capacitacao: "Capacitação dos operadores",
};

export const SEVERITY: Record<SstMachineFinding["severity"], { label: string; tone: string }> = {
  low: { label: "Baixa", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  medium: { label: "Média", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  high: { label: "Alta", tone: "bg-red-500/15 text-red-700 dark:text-red-300" },
};

export const MACHINE_STATUS: Record<SstMachine["status"], { label: string; tone: string }> = {
  adequate: { label: "Adequada", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  pending: { label: "Com pendências", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  blocked: { label: "Interditada", tone: "bg-red-500/15 text-red-700 dark:text-red-300" },
};

export const ENERGIES = ["Elétrica", "Hidráulica", "Pneumática", "Mecânica", "Combustão", "Manual"];
