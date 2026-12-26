/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › eSocial: tipos e textos dos eventos de SST.
 */
export type EsocialEventCode = "S-2210" | "S-2220" | "S-2221" | "S-2240" | "S-3000";
export type EsocialStatus = "ready" | "error" | "sent" | "accepted" | "rejected" | "replaced" | "excluded";

export interface EsocialEvent {
  id: string;
  company_id: string;
  employee_id: string | null;
  event: EsocialEventCode;
  source_table: string | null;
  source_id: string | null;
  event_id: string;
  ind_retif: number;
  original_id: string | null;
  receipt: string | null;
  data: Record<string, string | number | null> | null;
  status: EsocialStatus;
  errors: string[] | null;
  protocol: string | null;
  environment: number;
  sent_at: string | null;
  processed_at: string | null;
  created_at: string;
}

export interface EsocialPending {
  asos: { id: string; company_id: string; employee_id: string; kind: string; exam_date: string }[];
  cats: { id: string; company_id: string; employee_id: string; kind: string; cat_type: string; occurred_at: string }[];
  exposures: { employee_id: string; company_id: string; name: string; changed: boolean }[];
}

export interface EsocialStatusInfo {
  environment: 1 | 2;
  certificate: { holder: string; document: string; valid_to: string } | null;
  counts: Partial<Record<EsocialStatus, number>>;
}

export const EVENTS: Record<EsocialEventCode, string> = {
  "S-2210": "CAT (acidente de trabalho)",
  "S-2220": "Monitoramento da saúde (ASO)",
  "S-2221": "Exame toxicológico",
  "S-2240": "Condições ambientais (riscos)",
  "S-3000": "Exclusão de evento",
};

export const STATUS: Record<EsocialStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  ready: { label: "Pronto para enviar", variant: "outline" },
  error: { label: "Falta informação", variant: "destructive" },
  sent: { label: "Aguardando o eSocial", variant: "secondary" },
  accepted: { label: "Aceito", variant: "default" },
  rejected: { label: "Recusado", variant: "destructive" },
  replaced: { label: "Retificado", variant: "secondary" },
  excluded: { label: "Excluído", variant: "secondary" },
};

export const ENVIRONMENTS = { 2: "Produção restrita (testes)", 1: "Produção (oficial)" } as const;

/** Tabelas oficiais do eSocial (códigos da CAT: 13 a 17). */
export const TABLES_URL = "https://www.gov.br/esocial/pt-br/documentacao-tecnica/leiautes-esocial-v-1.3/tabelas.html";

export const PLACE_TYPES: Record<string, string> = {
  "1": "Estabelecimento do empregador no Brasil",
  "3": "Estabelecimento de terceiros onde presta serviço",
  "4": "Via pública",
  "5": "Área rural",
  "6": "Embarcação",
  "9": "Outros",
};

export const LATERALITY: Record<string, string> = { "0": "Não se aplica", "1": "Esquerda", "2": "Direita", "3": "Ambas" };

export const COUNCILS: Record<string, string> = { "1": "CRM", "2": "CRO", "3": "RMS" };

/** Campos da CAT pedidos na tela (o resto vem do acidente e da empresa). */
export interface CatData {
  situation_code: string; body_part_code: string; laterality: string; agent_code: string; injury_code: string;
  hours_worked: string; place_type: string; street: string; number: string; district: string; zip: string; ibge: string; uf: string; third_cnpj: string;
  care_date: string; care_time: string; hospitalized: string; treatment_days: string; diagnosis: string;
  doctor_name: string; doctor_oc: string; doctor_number: string; doctor_uf: string; police: string; death_date: string; last_day: string; origin_receipt: string;
}

export const emptyCat = (): CatData => ({
  situation_code: "", body_part_code: "", laterality: "0", agent_code: "", injury_code: "", hours_worked: "", place_type: "1",
  street: "", number: "", district: "", zip: "", ibge: "", uf: "", third_cnpj: "", care_date: "", care_time: "", hospitalized: "N",
  treatment_days: "", diagnosis: "", doctor_name: "", doctor_oc: "1", doctor_number: "", doctor_uf: "", police: "N", death_date: "", last_day: "", origin_receipt: "",
});

export const download = (name: string, content: BlobPart, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});
