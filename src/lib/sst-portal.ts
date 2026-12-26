/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Portais (fase 9): tipos do portal da empresa e do funcionário e as duas formas
 * de falar com o servidor: pelo link/código (portal público) ou pela conta ligada (empresa cliente que
 * também usa o sistema).
 */
import { db } from "@/lib/db";
import type { SstAso } from "@/lib/sst-pcmso";
import type { SstProgram } from "@/lib/sst-programs";

export type RequestKind = "sector" | "role" | "employee" | "exam" | "atestado";
export const REQUEST_KINDS: Record<RequestKind, string> = {
  sector: "Novo setor", role: "Novo cargo", employee: "Novo funcionário", exam: "Agendar exame", atestado: "Atestado",
};
export const REQUEST_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "Aguardando a clínica", variant: "secondary" }, approved: { label: "Aprovado", variant: "default" }, rejected: { label: "Recusado", variant: "destructive" },
};
export const DOC_CATEGORIES: Record<string, string> = {
  documento: "Documento", laudo: "Laudo", contrato: "Contrato", atestado: "Atestado", aso_externo: "ASO de outra clínica", outros: "Outros",
};

export interface PortalRequest { id: string; kind: RequestKind; payload: Record<string, any>; status: string; reason: string | null; created_at: string; decided_at: string | null }
export interface PortalMessage { id: string; from_portal: boolean | number; author: string; body: string; read_at: string | null; created_at: string }
export interface PortalDoc { id: string; title: string; category: string; version: number; file_name: string | null; valid_until: string | null; created_at: string; employee: string | null }
export interface PortalProgram { id: string; kind: string; title: string; version: number; issued_at: string | null; valid_until: string | null; auth_code: string | null; external: boolean | number }
export interface ExamDue { employee_id: string; employee: string; exam: string; next_due: string; late: boolean }

interface Base {
  author: string; company: { id: string; name: string; trade_name: string | null; document: string; doc_type: string };
  clinic: { name: string; logo_url: string | null }; programs: PortalProgram[]; documents: PortalDoc[]; requests: PortalRequest[]; messages: PortalMessage[]; exams_due: ExamDue[];
}
export interface EmployeePortal extends Base {
  kind: "employee";
  employee: { id: string; name: string; cpf: string; registration: string | null; role: string | null; sector: string | null };
  asos: { id: string; kind: string; exam_date: string; result: string | null; issued_at: string; auth_code: string | null }[];
  schedules: { id: string; kind: string; scheduled_at: string; place: string | null }[];
  certificates: { cert_code: string; valid_until: string | null; kind: string; title: string | null; starts_at: string; course: string | null; nr: string | null }[];
  ppe: { id: string; name: string; quantity: number; reason: string; ca_number: string | null; delivered_at: string; next_change_on: string | null; signed_at: string | null; signed_via: string | null; returned_at: string | null }[];
  surveys: { title: string; closes_on: string | null; url: string }[];
}
export interface CompanyPortal extends Base {
  kind: "company";
  employees: { id: string; name: string; cpf: string; registration: string | null; status: string; admission_date: string | null; role: string | null; sector: string | null }[];
  sectors: { id: string; name: string }[];
  roles: { id: string; name: string; cbo: string | null }[];
  schedules: { id: string; employee_id: string; employee: string; kind: string; scheduled_at: string; place: string | null }[];
  asos: { id: string; employee_id: string; employee: string; kind: string; exam_date: string; result: string | null; auth_code: string | null }[];
  actions: { id: string; title: string; control: string | null; responsible: string | null; due_date: string | null; status: string }[];
  trainings: { id: string; kind: string; title: string | null; course: string | null; nr: string | null; starts_at: string; place: string | null }[];
  certificates_due: { employee_id: string; employee: string; valid_until: string; cert_code: string | null; title: string | null; course: string | null }[];
  esocial: { id: string; event: string; employee: string; status: string; receipt: string | null; sent_at: string | null; created_at: string }[];
}
export type PortalData = EmployeePortal | CompanyPortal;

/** O que a tela do portal precisa do servidor; muda só o caminho (link/código ou conta ligada). */
export interface PortalApi {
  view(): Promise<PortalData>;
  aso(id: string): Promise<SstAso>;
  program(id: string): Promise<{ program: SstProgram & { snapshot: any }; history: Pick<SstProgram, "version" | "issued_at" | "revision_note" | "status">[] }>;
  file(kind: "documento" | "laudo", id: string): Promise<Blob>;
  request(kind: RequestKind, data: Record<string, unknown>, file?: File | null): Promise<void>;
  message(body: string): Promise<void>;
  sign?(id: string, signature: string, photo: string | null, geo: string | null): Promise<void>;
}

const fail = async (r: Response) => {
  const m = ((await r.json().catch(() => ({}))) as { message?: string }).message;
  return new Error(r.status === 401 ? m || "Acesso inválido ou cancelado." : r.status === 429 ? "Muitas tentativas. Espere um minuto." : m || "Não foi possível concluir.");
};

/** Portal público: o link da empresa ou o código do funcionário vai no cabeçalho. */
export function keyApi(key: string): PortalApi {
  const headers = { Accept: "application/json", "X-Portal-Key": key };
  const get = async (path: string) => { const r = await fetch(`/api/portal${path}`, { headers }); if (!r.ok) throw await fail(r); return r; };
  const post = async (path: string, body: BodyInit, json = true) => {
    const r = await fetch(`/api/portal${path}`, { method: "POST", headers: json ? { ...headers, "Content-Type": "application/json" } : headers, body });
    if (!r.ok) throw await fail(r);
  };
  return {
    view: async () => (await get("")).json(),
    aso: async (id) => (await get(`/aso/${id}`)).json(),
    program: async (id) => (await get(`/programa/${id}`)).json(),
    file: async (kind, id) => (await get(`/arquivo/${kind}/${id}`)).blob(),
    request: async (kind, data, file) => {
      if (!file) return post("/pedidos", JSON.stringify({ kind, data }));
      const f = new FormData();
      f.append("kind", kind); f.append("data", JSON.stringify(data)); f.append("file", file);
      return post("/pedidos", f, false);
    },
    message: (body) => post("/mensagens", JSON.stringify({ body })),
    sign: (id, signature, photo, geo) => post(`/epi/${id}/assinar`, JSON.stringify({ signature, photo, geo })),
  };
}

/** Empresa cliente que ligou a conta: o mesmo portal pela function sst-portal. */
export function linkApi(linkId: string): PortalApi {
  const call = async <T,>(body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("sst-portal", { body: { link_id: linkId, ...body } });
    if (error) throw error;
    return data as T;
  };
  return {
    view: () => call({ action: "client_view" }),
    aso: (id) => call({ action: "client_aso", id }),
    program: (id) => call({ action: "client_program", id }),
    file: async (kind, id) => {
      const f = await call<{ mime: string; data: string }>({ action: "client_file", kind, id });
      return new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: f.mime });
    },
    request: async (kind, data) => { await call({ action: "client_request", kind, data }); },
    message: async (body) => { await call({ action: "client_message", body }); },
  };
}

/** Foto do celular reduzida (lado maior até 1280 px, JPEG), para a assinatura não pesar. */
export async function shrinkPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

export const blobToDataUrl = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(b);
});

export const fmtWhenShort = (v: string | null | undefined) => (v ? new Date(v.replace(" ", "T")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
