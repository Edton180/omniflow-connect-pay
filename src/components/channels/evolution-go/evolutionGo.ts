/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Ações da Evolution Go nas telas (backend: app/Http/Controllers/Channels/EvolutionGoController.php).
 */
import { api } from "@/lib/api";

export type EvolutionGoChannel = {
  id: string;
  name: string;
  status: string;
  tenant_id: string;
  config: {
    server?: "local" | "custom";
    server_url?: string | null;
    instance_name?: string;
    instance_id?: string | null;
    connection_state?: string;
    phone?: string | null;
    profile_name?: string | null;
    qr_code?: string | null;
    qr_updated_at?: string;
    disconnect_reason?: string | null;
    webhook_configured_at?: string;
    calls_enabled?: boolean;
    last_status_at?: string;
  };
  has_instance_token?: boolean;
  has_api_key?: boolean;
};

/** As rotas da Evolution Go e da API WhatsApp BOB têm o mesmo formato; muda só o prefixo. */
export type EngineKind = "evolution-go" | "whatsapp-bob";

const makeEngine = (kind: EngineKind) => {
  const base = (id: string) => `/channels/${id}/${kind}`;
  return {
    kind,
    configure: (id: string, body: { server: "local" | "custom"; server_url?: string; api_key?: string; instance_name?: string }) =>
      api<{ channel: EvolutionGoChannel }>(base(id), { method: "PUT", body }),
    connect: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/connect`, { method: "POST" }),
    qr: (id: string) =>
      api<{ connected: boolean; hint?: string | null; qrcode: string | null; code: string | null; passkey: { stage: string; open_url: string; code: string } | null; channel: EvolutionGoChannel }>(
        `${base(id)}/qr`,
      ),
    pair: (id: string, phone: string) => api<{ code: string; channel: EvolutionGoChannel }>(`${base(id)}/pair`, { method: "POST", body: { phone } }),
    status: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/status`),
    reconnect: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/reconnect`, { method: "POST" }),
    disconnect: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/disconnect`, { method: "POST" }),
    logout: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/logout`, { method: "POST" }),
    deleteInstance: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/instance`, { method: "DELETE" }),
    syncWebhook: (id: string) => api<{ channel: EvolutionGoChannel }>(`${base(id)}/webhook`, { method: "POST" }),
    test: (id: string, to: string, message?: string) =>
      api<{ sent: boolean; message_id: string | null }>(`${base(id)}/test`, { method: "POST", body: { to, message } }),

    // painel do super admin
    server: <T = EvolutionGoServerInfo>() => api<T>(`/${kind}/server`),
    provision: () => api<{ status: string; message: string }>(`/${kind}/provision`, { method: "POST" }),
    apiKey: () => api<{ api_key: string | null; command: string }>(`/${kind}/api-key`),
    registerLicense: () => api<{ status: string; register_url: string | null }>(`/${kind}/license/register`, { method: "POST" }),
  };
};

export const evolutionGo = makeEngine("evolution-go");
export const whatsappBob = makeEngine("whatsapp-bob");

/** Tipos de canal que usam este motor (QR Code, pareamento e webhooks iguais). */
export const QR_ENGINE_TYPES = ["evolution_go", "whatsapp_bob"];
export const isQrEngine = (type?: string | null) => QR_ENGINE_TYPES.includes(String(type || ""));
export const engineFor = (type?: string | null) => (type === "whatsapp_bob" ? whatsappBob : evolutionGo);

export type EvolutionGoServerInfo = {
  enabled: boolean;
  url: string;
  has_api_key: boolean;
  webhook_base_url: string;
  online: boolean;
  license: { status: string; instance_id: string | null } | null;
  pinned_version: string | null;
  provisioning: { status: string; message: string; ran_at?: string; instance?: string; connection_state?: string } | null;
  auto_provision: boolean;
  channels: Array<{ id: string; name: string; tenant_id: string; status: string; instance: string | null; phone: string | null; connection_state: string | null }>;
};

export type WhatsappBobServerInfo = EvolutionGoServerInfo & {
  public_url: string | null;
  install_command: string;
  notice: string;
  panel_url: string | null;
  links: { bob: string; license: string };
  update: {
    enabled: boolean;
    online: boolean;
    repo: string;
    branch: string;
    version: string | null;
    installed_commit: string | null;
    upstream_commit: string | null;
    latest: { sha: string; short: string; message: string; date: string | null; url: string | null } | null;
    update: boolean;
    changes: { ahead_by: number; files: number; url: string | null; commits: Array<{ short: string; message: string; date: string | null }> } | null;
  };
};

export const connectionLabel = (state?: string | null): { label: string; tone: "ok" | "warn" | "off" | "error" } => {
  switch (state) {
    case "open":
      return { label: "Conectado", tone: "ok" };
    case "qr":
      return { label: "Aguardando leitura do QR Code", tone: "warn" };
    case "pairing":
      return { label: "Aguardando código de pareamento", tone: "warn" };
    case "reconnecting":
      return { label: "Reconectando", tone: "warn" };
    case "qr_timeout":
      return { label: "QR Code expirou", tone: "off" };
    case "logged_out":
      return { label: "Sessão encerrada no celular", tone: "off" };
    case "banned":
      return { label: "Número bloqueado temporariamente", tone: "error" };
    case "failed":
      return { label: "Falha na conexão", tone: "error" };
    case "not_created":
    case undefined:
    case null:
      return { label: "Instância ainda não criada", tone: "off" };
    default:
      return { label: "Desconectado", tone: "off" };
  }
};
