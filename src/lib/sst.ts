/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança e Saúde do Trabalho: tipos, rótulos e validação de documentos usados pelas telas
 * do módulo. O servidor repete a validação (app/Services/Sst/SstRules.php).
 */

export const onlyDigits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
/** Documento de empresa: CNPJ pode ter letras (formato alfanumérico da Receita, desde 07/2026). */
export const docChars = (v: string | null | undefined) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function validCpf(v: string): boolean {
  const c = onlyDigits(v);
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (let t = 9; t < 11; t++) {
    let sum = 0;
    for (let i = 0; i < t; i++) sum += Number(c[i]) * (t + 1 - i);
    if (Number(c[t]) !== ((10 * sum) % 11) % 10) return false;
  }
  return true;
}

export function validCnpj(v: string): boolean {
  const c = docChars(v);
  if (!/^[A-Z0-9]{12}\d{2}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  for (const len of [12, 13]) {
    let sum = 0;
    let w = len - 7;
    for (let i = 0; i < len; i++) {
      sum += (c.charCodeAt(i) - 48) * w; // letra vale código ASCII − 48 (regra do CNPJ alfanumérico)
      w = w === 2 ? 9 : w - 1;
    }
    const d = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    if (Number(c[len]) !== d) return false;
  }
  return true;
}

export type DocType = "cnpj" | "cpf" | "caepf" | "cno";
export const DOC_TYPES: Record<DocType, string> = { cnpj: "CNPJ", cpf: "CPF", caepf: "CAEPF (produtor rural)", cno: "CNO (obra)" };

export function validCompanyDoc(type: DocType, doc: string): boolean {
  if (type === "cnpj") return validCnpj(doc);
  const d = onlyDigits(doc);
  if (type === "cpf") return validCpf(d);
  if (type === "caepf") return /^\d{14}$/.test(d);
  return /^\d{12}$/.test(d);
}

export function formatDoc(doc: string | null | undefined, type: DocType = "cnpj"): string {
  const d = type === "cnpj" ? docChars(doc) : onlyDigits(doc);
  if (type === "cpf" || d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  if (type === "cnpj" && d.length === 14) return d.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  return d;
}

export const formatCbo = (v: string | null | undefined) => onlyDigits(v).replace(/^(\d{4})(\d{2})$/, "$1-$2");
export const formatCnae = (v: string | null | undefined) => onlyDigits(v).replace(/^(\d{4})(\d)(\d{2})$/, "$1-$2/$3");

export const RISK_GRADES = [1, 2, 3, 4] as const;
export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export type EmployeeStatus = "active" | "away" | "dismissed";
export const EMPLOYEE_STATUS: Record<EmployeeStatus, { label: string; tone: string }> = {
  active: { label: "Ativo", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  away: { label: "Afastado", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  dismissed: { label: "Desligado", tone: "bg-muted text-muted-foreground" },
};

export const PROFESSIONAL_KINDS: Record<string, { label: string; council: string }> = {
  medico: { label: "Médico do trabalho", council: "CRM" },
  engenheiro: { label: "Engenheiro de segurança", council: "CREA" },
  tecnico: { label: "Técnico de segurança", council: "MTE" },
  enfermeiro: { label: "Enfermagem do trabalho", council: "COREN" },
  fonoaudiologo: { label: "Fonoaudiólogo", council: "CRFa" },
  outro: { label: "Outro", council: "" },
};

export interface SstCompany {
  id: string;
  tenant_id: string;
  name: string;
  trade_name: string | null;
  group_name: string | null;
  contractor_company_id: string | null;
  risk_matrix_id?: string | null;
  doc_type: DocType;
  document: string;
  cnae: string | null;
  risk_grade: number | null;
  zip: string | null;
  address: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  pcmso_doctor_id: string | null;
  environment_responsible_id: string | null;
  notes: string | null;
  is_active: boolean;
}

export interface SstEmployee {
  id: string;
  company_id: string;
  unit_id: string | null;
  sector_id: string | null;
  role_id: string | null;
  ghe_id: string | null;
  name: string;
  cpf: string;
  birth_date: string | null;
  gender: string | null;
  registration: string | null;
  esocial_category?: string | null;
  admission_date: string | null;
  dismissal_date: string | null;
  phone: string | null;
  email: string | null;
  status: EmployeeStatus;
  notes: string | null;
}

/** Cadastros que pertencem a uma empresa atendida e são editados na mesma tela. */
export type StructureTable = "sst_units" | "sst_sectors" | "sst_roles" | "sst_ghes";
export interface StructureItem {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  unit_id?: string | null;
  cbo?: string | null;
  code?: string | null;
  city?: string | null;
  state?: string | null;
  document?: string | null;
  address?: string | null;
}

/** Data AAAA-MM-DD para DD/MM/AAAA. */
export const fmtDate = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");

/** Aceita DD/MM/AAAA, AAAA-MM-DD ou número de série do Excel e devolve AAAA-MM-DD. */
export function parseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
