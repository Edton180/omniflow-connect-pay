/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cliente de dados das telas. Fala com o backend Laravel:
 *   db.from("tabela").select(...).eq(...)   → POST /api/data
 *   db.auth.*                               → /api/auth/*
 *   db.storage.from("bucket").upload(...)   → /api/storage/{bucket}
 *   db.functions.invoke("nome", {body})     → POST /api/functions/{nome}
 *   db.rpc("nome", args)                    → POST /api/rpc/{nome}
 *   db.channel(...).on("postgres_changes")  → GET /api/realtime (consulta periódica; aviso na hora pelo
 *                                            WebSocket do motor em Go quando ele está no ar)
 *
 * A API de consulta segue o padrão PostgREST (select, eq, in, order, single...),
 * então as telas montam consultas encadeadas e recebem {data, error, count}.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface DbError {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

export interface DbResult<T = any> {
  data: T;
  error: DbError | null;
  count: number | null;
  status: number;
  statusText: string;
}

// --------------------------------------------------------------------------- HTTP

const readCookie = (name: string): string | null => {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/[-.]/g, "\\$&") + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : null;
};

async function request(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<{ status: number; ok: boolean; json: any }> {
  const method = options.method ?? (options.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Requested-With": "XMLHttpRequest",
    ...(options.headers || {}),
  };
  const xsrf = readCookie("XSRF-TOKEN");
  if (xsrf) headers["X-XSRF-TOKEN"] = xsrf;

  let body: BodyInit | undefined;
  if (options.body instanceof FormData || options.body instanceof Blob) {
    body = options.body as BodyInit;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  try {
    const res = await fetch(`/api${path}`, { method, headers, body, credentials: "same-origin", signal: options.signal });
    const text = await res.text();
    let json: any = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { message: text };
      }
    }
    if (res.status === 419) {
      // Token CSRF expirou (aba aberta por muito tempo): recarrega a sessão
      json = { error: { message: "Sua sessão expirou. Recarregue a página.", code: "csrf" } };
    }
    if (res.status === 401) {
      authEvents.notifyUnauthenticated();
    }
    if (res.status === 503 && json?.error?.code === "maintenance" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("omniflow:maintenance", { detail: json.error.message }));
    }
    if (res.status === 402 && json?.error?.code === "payment_required" && typeof window !== "undefined") {
      // Assinatura da empresa vencida: leva para a tela de pagamento
      window.dispatchEvent(new CustomEvent("omniflow:payment-required", { detail: json.error.message }));
    }
    return { status: res.status, ok: res.ok, json };
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    return { status: 0, ok: false, json: { error: { message: "Sem conexão com o servidor.", code: "network" } } };
  }
}

function toError(status: number, json: any): DbError {
  const err = json?.error;
  if (err && typeof err === "object") {
    return { message: err.message || "Erro", code: err.code ?? undefined, details: err.details ?? null, hint: null, status };
  }
  if (json?.errors && typeof json.errors === "object") {
    const first = Object.values(json.errors)[0];
    return { message: Array.isArray(first) ? String(first[0]) : String(json.message || "Dados inválidos"), code: "validation", status };
  }
  return { message: json?.message || (typeof err === "string" ? err : `Erro ${status}`), code: String(status), status };
}

// --------------------------------------------------------------------------- consultas

type Filter = { column: string; op: string; value: any; not?: boolean } | { or: string };
type Order = { column: string; ascending?: boolean; nullsFirst?: boolean | null; foreignTable?: string };

const parseFilterValue = (op: string, value: any): any => {
  if (op === "in" && typeof value === "string") {
    return value
      .replace(/^\(|\)$/g, "")
      .split(",")
      .map((v) => v.trim().replace(/^"|"$/g, ""))
      .filter((v) => v !== "");
  }
  if (op === "is" && typeof value === "string") {
    if (value === "null") return null;
    if (value === "true") return true;
    if (value === "false") return false;
  }
  return value;
};

export class QueryBuilder<T = any> implements PromiseLike<DbResult<T>> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private selectStr: string | null = null;
  private filters: Filter[] = [];
  private orders: Order[] = [];
  private limitN?: number;
  private offsetN?: number;
  private singleMode?: "single" | "maybe";
  private countMode = false;
  private headMode = false;
  private values: any;
  private onConflict?: string;
  private ignoreDuplicates?: boolean;
  private signal?: AbortSignal;

  constructor(private table: string) {}

  // --- operações
  select(columns = "*", options?: { count?: "exact" | "planned" | "estimated" | null; head?: boolean }): this {
    this.selectStr = columns.replace(/\s+/g, " ").trim() || "*";
    if (options?.count) this.countMode = true;
    if (options?.head) this.headMode = true;
    return this;
  }

  insert(values: any, options?: { count?: string; defaultToNull?: boolean }): this {
    this.op = "insert";
    this.values = values;
    if (options?.count) this.countMode = true;
    return this;
  }

  upsert(values: any, options?: { onConflict?: string; ignoreDuplicates?: boolean; count?: string }): this {
    this.op = "upsert";
    this.values = values;
    this.onConflict = options?.onConflict;
    this.ignoreDuplicates = options?.ignoreDuplicates;
    return this;
  }

  update(values: any, options?: { count?: string }): this {
    this.op = "update";
    this.values = values;
    if (options?.count) this.countMode = true;
    return this;
  }

  delete(options?: { count?: string }): this {
    this.op = "delete";
    if (options?.count) this.countMode = true;
    return this;
  }

  // --- filtros
  private add(column: string, op: string, value: any, not = false): this {
    this.filters.push({ column, op, value, ...(not ? { not: true } : {}) });
    return this;
  }
  eq(column: string, value: any) { return this.add(column, "eq", value); }
  neq(column: string, value: any) { return this.add(column, "neq", value); }
  gt(column: string, value: any) { return this.add(column, "gt", value); }
  gte(column: string, value: any) { return this.add(column, "gte", value); }
  lt(column: string, value: any) { return this.add(column, "lt", value); }
  lte(column: string, value: any) { return this.add(column, "lte", value); }
  like(column: string, pattern: string) { return this.add(column, "like", pattern); }
  ilike(column: string, pattern: string) { return this.add(column, "ilike", pattern); }
  is(column: string, value: any) { return this.add(column, "is", value); }
  in(column: string, values: readonly any[]) { return this.add(column, "in", [...values]); }
  contains(column: string, value: any) { return this.add(column, "contains", value); }
  containedBy(column: string, value: any) { return this.add(column, "containedBy", value); }
  overlaps(column: string, value: any) { return this.add(column, "overlaps", value); }
  textSearch(column: string, query: string) { return this.add(column, "fts", query); }
  match(query: Record<string, any>) {
    Object.entries(query).forEach(([k, v]) => this.add(k, "eq", v));
    return this;
  }
  not(column: string, operator: string, value: any) {
    return this.add(column, operator, parseFilterValue(operator, value), true);
  }
  or(filters: string, options?: { foreignTable?: string; referencedTable?: string }) {
    if (options?.foreignTable || options?.referencedTable) return this; // filtro em tabela relacionada: ignorado
    this.filters.push({ or: filters });
    return this;
  }
  filter(column: string, operator: string, value: any) {
    let op = operator;
    let not = false;
    if (op.startsWith("not.")) {
      not = true;
      op = op.slice(4);
    }
    return this.add(column, op, parseFilterValue(op, value), not);
  }

  // --- modificadores
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string }) {
    this.orders.push({
      column,
      ascending: options?.ascending ?? true,
      nullsFirst: options?.nullsFirst ?? null,
      foreignTable: options?.foreignTable || options?.referencedTable,
    });
    return this;
  }
  limit(count: number, options?: { foreignTable?: string; referencedTable?: string }) {
    if (!options?.foreignTable && !options?.referencedTable) this.limitN = count;
    return this;
  }
  range(from: number, to: number) {
    this.offsetN = from;
    this.limitN = to - from + 1;
    return this;
  }
  single(): QueryBuilder<any> {
    this.singleMode = "single";
    return this as any;
  }
  maybeSingle(): QueryBuilder<any> {
    this.singleMode = "maybe";
    return this as any;
  }
  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }
  returns<R>(): QueryBuilder<R> {
    return this as any;
  }
  throwOnError() {
    return this;
  }

  // --- execução
  private payload() {
    const isWrite = this.op !== "select";
    return {
      table: this.table,
      op: this.op,
      select: isWrite ? this.selectStr : this.selectStr ?? "*",
      filters: this.filters,
      order: this.orders,
      limit: this.limitN,
      offset: this.offsetN,
      single: this.singleMode,
      count: this.countMode,
      head: this.headMode,
      values: this.values,
      onConflict: this.onConflict,
      ignoreDuplicates: this.ignoreDuplicates,
    };
  }

  async execute(): Promise<DbResult<T>> {
    const { status, ok, json } = await request("/data", { body: this.payload(), signal: this.signal });
    if (!ok) {
      return { data: null as any, error: toError(status, json), count: null, status, statusText: "error" };
    }
    return {
      data: (json?.data ?? (this.singleMode ? null : this.op === "select" && !this.headMode ? [] : null)) as T,
      error: null,
      count: json?.count ?? null,
      status: status || 200,
      statusText: "OK",
    };
  }

  then<R1 = DbResult<T>, R2 = never>(
    onfulfilled?: ((value: DbResult<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: any) => R2 | PromiseLike<R2>) | null,
  ): Promise<R1 | R2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

// --------------------------------------------------------------------------- login

export interface AuthUser {
  id: string;
  email: string;
  user_metadata: Record<string, any>;
  app_metadata: Record<string, any>;
  created_at: string;
  [key: string]: any;
}

export interface AuthSession {
  access_token: string;
  user: AuthUser;
  expires_at?: number;
  [key: string]: any;
}

type AuthEvent = "INITIAL_SESSION" | "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED" | "TOKEN_REFRESHED";
type AuthListener = (event: AuthEvent, session: AuthSession | null) => void;

const authEvents = (() => {
  const listeners = new Set<AuthListener>();
  let current: AuthSession | null | undefined;
  return {
    listeners,
    emit(event: AuthEvent, session: AuthSession | null) {
      current = session;
      sessionCache.at = Date.now();
      sessionCache.value = true;
      listeners.forEach((l) => {
        try {
          l(event, session);
        } catch (e) {
          console.error(e);
        }
      });
    },
    get current() {
      return current;
    },
    set current(s) {
      current = s;
    },
    notifyUnauthenticated() {
      if (current) this.emit("SIGNED_OUT", null);
    },
  };
})();

const sessionCache: { at: number; value: boolean; pending: Promise<{ data: { session: AuthSession | null }; error: DbError | null }> | null } = { at: 0, value: false, pending: null };

const authResult = (data: any, error: DbError | null) => ({ data, error });

const auth = {
  /**
   * Sessão atual. Várias telas pedem ao mesmo tempo ao abrir: as chamadas simultâneas
   * viram uma só e o resultado vale por alguns segundos (login/logout limpam na hora).
   */
  async getSession(): Promise<{ data: { session: AuthSession | null }; error: DbError | null }> {
    const now = Date.now();
    if (sessionCache.pending) return sessionCache.pending;
    if (sessionCache.value && now - sessionCache.at < 15000 && authEvents.current !== undefined) {
      return { data: { session: authEvents.current ?? null }, error: null };
    }
    sessionCache.pending = (async () => {
      const { ok, status, json } = await request("/auth/session");
      if (!ok) return { data: { session: null }, error: toError(status, json) };
      authEvents.current = json?.session ?? null;
      sessionCache.value = true;
      sessionCache.at = Date.now();
      return { data: { session: json?.session ?? null }, error: null };
    })().finally(() => { sessionCache.pending = null; });
    return sessionCache.pending;
  },

  async getUser(): Promise<{ data: { user: AuthUser | null }; error: DbError | null }> {
    const { data, error } = await auth.getSession();
    return { data: { user: data.session?.user ?? null }, error };
  },

  async signInWithPassword({ email, password }: { email: string; password: string }) {
    const { ok, status, json } = await request("/auth/login", { body: { email, password } });
    if (!ok) return authResult({ user: null, session: null }, toError(status, json));
    // Verificação em duas etapas ligada: falta o código do aplicativo (verifyTwoFactor)
    if (json?.two_factor_required) {
      return authResult({ user: null, session: null, two_factor_required: true, message: json.message }, null);
    }
    authEvents.emit("SIGNED_IN", json.session);
    return authResult({ user: json.user, session: json.session }, null);
  },

  /** Segunda etapa do login: código de 6 dígitos ou um código de recuperação. */
  async verifyTwoFactor(body: { code?: string; recovery_code?: string }) {
    const { ok, status, json } = await request("/auth/2fa/challenge", { body });
    if (!ok) return authResult({ user: null, session: null }, toError(status, json));
    authEvents.emit("SIGNED_IN", json.session);
    return authResult({ user: json.user, session: json.session, recovery_codes_left: json.recovery_codes_left }, null);
  },

  /** Ligar, confirmar e desligar a verificação em duas etapas (tela Perfil). */
  twoFactor: {
    async status() {
      const { ok, status, json } = await request("/auth/2fa", { method: "GET" });
      return { data: ok ? (json as { enabled: boolean; confirmed_at: string | null; recovery_codes_left: number }) : null, error: ok ? null : toError(status, json) };
    },
    async setup(current_password: string) {
      const { ok, status, json } = await request("/auth/2fa/setup", { body: { current_password } });
      return { data: ok ? (json as { secret: string; otpauth_url: string }) : null, error: ok ? null : toError(status, json) };
    },
    async confirm(code: string) {
      const { ok, status, json } = await request("/auth/2fa/confirm", { body: { code } });
      return { data: ok ? (json as { enabled: boolean; recovery_codes: string[] }) : null, error: ok ? null : toError(status, json) };
    },
    async disable(current_password: string, code: string) {
      const { ok, status, json } = await request("/auth/2fa/disable", { body: { current_password, code } });
      return { data: ok ? json : null, error: ok ? null : toError(status, json) };
    },
    async recoveryCodes(current_password: string) {
      const { ok, status, json } = await request("/auth/2fa/recovery-codes", { body: { current_password } });
      return { data: ok ? (json as { recovery_codes: string[] }) : null, error: ok ? null : toError(status, json) };
    },
  },

  async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Record<string, any>; emailRedirectTo?: string } }) {
    const { ok, status, json } = await request("/auth/signup", {
      body: { email, password, full_name: options?.data?.full_name },
    });
    if (!ok) return authResult({ user: null, session: null }, toError(status, json));
    if (json?.verification_required) {
      return authResult({ user: null, session: null, verification_required: true, message: json.message }, null);
    }
    authEvents.emit("SIGNED_IN", json.session);
    return authResult({ user: json.user, session: json.session }, null);
  },

  /** Esqueci minha senha: envia o link por e-mail. */
  async resetPasswordForEmail(email: string) {
    const { ok, status, json } = await request("/auth/forgot", { body: { email } });
    return { data: ok ? json : null, error: ok ? null : toError(status, json) };
  },

  /** Nova senha pelo link recebido. */
  async resetPassword(body: { email: string; token: string; password: string }) {
    const { ok, status, json } = await request("/auth/reset", { body });
    return { data: ok ? json : null, error: ok ? null : toError(status, json) };
  },

  /** Reenvia o link de confirmação do e-mail. */
  async resendVerification(email: string) {
    const { ok, status, json } = await request("/auth/resend-verification", { body: { email } });
    return { data: ok ? json : null, error: ok ? null : toError(status, json) };
  },

  async signOut(_options?: { scope?: string }) {
    await request("/auth/logout", { method: "POST" });
    authEvents.emit("SIGNED_OUT", null);
    return { error: null };
  },

  /**
   * Super admin: entrar como um usuário (ou como o administrador de uma empresa) e voltar.
   * A página recarrega inteira para que menu, permissões e dados sejam os da conta assumida.
   */
  async impersonate(target: { user_id?: string; tenant_id?: string }) {
    const { ok, status, json } = await request("/auth/impersonate", { body: target });
    return { data: ok ? json : null, error: ok ? null : toError(status, json) };
  },
  async stopImpersonating() {
    const { ok, status, json } = await request("/auth/impersonate/stop", { body: {} });
    return { data: ok ? json : null, error: ok ? null : toError(status, json) };
  },

  async updateUser(attrs: { email?: string; password?: string; data?: Record<string, any>; current_password?: string }) {
    const { ok, status, json } = await request("/auth/user", { method: "PUT", body: attrs });
    if (!ok) return authResult({ user: null }, toError(status, json));
    const session = authEvents.current ? { ...authEvents.current, user: json.user } : null;
    authEvents.emit("USER_UPDATED", session);
    return authResult({ user: json.user }, null);
  },

  async refreshSession() {
    const { data, error } = await auth.getSession();
    return authResult({ session: data.session, user: data.session?.user ?? null }, error);
  },

  onAuthStateChange(callback: AuthListener) {
    authEvents.listeners.add(callback);
    // Igual ao comportamento esperado pelas telas: avisa a sessão atual
    setTimeout(() => {
      if (authEvents.listeners.has(callback)) {
        if (authEvents.current !== undefined) callback("INITIAL_SESSION", authEvents.current);
        else auth.getSession().then(({ data }) => authEvents.listeners.has(callback) && callback("INITIAL_SESSION", data.session));
      }
    }, 0);
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            authEvents.listeners.delete(callback);
          },
        },
      },
    };
  },
};

// --------------------------------------------------------------------------- arquivos

/**
 * Pasta do usuário logado para os arquivos que ele envia: o servidor só aceita arquivos novos dentro
 * de uma pasta do próprio usuário ou da empresa dele.
 */
export async function ownFolder(): Promise<string> {
  const { data } = await auth.getUser();
  if (!data.user?.id) throw new Error("Entre no sistema para enviar arquivos.");
  return data.user.id;
}

class StorageBucket {
  constructor(private bucket: string) {}

  async upload(path: string, file: File | Blob | ArrayBuffer, options?: { upsert?: boolean; contentType?: string; cacheControl?: string }) {
    const form = new FormData();
    const blob = file instanceof Blob ? file : new Blob([file], { type: options?.contentType || "application/octet-stream" });
    const name = path.split("/").pop() || "arquivo";
    form.append("file", blob, (file as File).name || name);
    form.append("path", path);
    form.append("upsert", options?.upsert ? "1" : "0");
    const { ok, status, json } = await request(`/storage/${encodeURIComponent(this.bucket)}/upload`, { body: form });
    if (!ok) return { data: null, error: toError(status, json) };
    return { data: json.data, error: null };
  }

  async update(path: string, file: File | Blob, options?: { contentType?: string }) {
    return this.upload(path, file, { ...options, upsert: true });
  }

  getPublicUrl(path: string) {
    const clean = path.replace(/^\/+/, "");
    const encoded = clean.split("/").map(encodeURIComponent).join("/");
    return { data: { publicUrl: `${window.location.origin}/files/${this.bucket}/${encoded}` } };
  }

  async createSignedUrl(path: string, _expiresIn: number) {
    return { data: { signedUrl: this.getPublicUrl(path).data.publicUrl }, error: null };
  }

  async createSignedUrls(paths: string[], expiresIn: number) {
    const data = await Promise.all(paths.map(async (p) => ({ path: p, signedUrl: (await this.createSignedUrl(p, expiresIn)).data.signedUrl, error: null })));
    return { data, error: null };
  }

  async download(path: string) {
    try {
      const res = await fetch(this.getPublicUrl(path).data.publicUrl, { credentials: "same-origin" });
      if (!res.ok) return { data: null, error: { message: `Arquivo não encontrado (${res.status})`, status: res.status } as DbError };
      return { data: await res.blob(), error: null };
    } catch {
      return { data: null, error: { message: "Sem conexão com o servidor." } as DbError };
    }
  }

  async remove(paths: string[]) {
    const { ok, status, json } = await request(`/storage/${encodeURIComponent(this.bucket)}/remove`, { body: { paths } });
    if (!ok) return { data: null, error: toError(status, json) };
    return { data: json.data, error: null };
  }

  async list(path = "", _options?: unknown) {
    const { ok, status, json } = await request(`/storage/${encodeURIComponent(this.bucket)}/list`, { body: { path } });
    if (!ok) return { data: null, error: toError(status, json) };
    return { data: json.data, error: null };
  }
}

const storage = {
  from(bucket: string) {
    return new StorageBucket(bucket);
  },
};

// --------------------------------------------------------------------------- funções e rpc

const functions = {
  async invoke<T = any>(name: string, options: { body?: any; method?: string; headers?: Record<string, string> } = {}): Promise<{ data: T | null; error: DbError | null }> {
    const { ok, status, json } = await request(`/functions/${encodeURIComponent(name)}`, {
      method: options.method || "POST",
      body: options.body ?? {},
    });
    if (!ok) {
      // Igual ao comportamento antigo: o corpo da resposta continua disponível em error.context
      const error = toError(status, json) as DbError & { context?: any };
      error.context = json;
      return { data: json ?? null, error };
    }
    // Falha esperada ({success: false, error}) também chega como erro, além de em data
    if (json && typeof json === "object" && json.success === false && (json.error || json.message)) {
      const message = String(json.error || json.message);
      return { data: json as T, error: { message, status } };
    }
    return { data: json as T, error: null };
  },
};

/**
 * Resultado de uma função de banco. Aceita filtros e ordenação encadeados
 * (aplicados sobre a lista devolvida), como db.rpc("x").eq("tenant_id", id).
 */
class RpcBuilder<T = any> implements PromiseLike<DbResult<T>> {
  private filters: Array<(row: any) => boolean> = [];
  private sorters: Array<{ column: string; ascending: boolean }> = [];
  private limitN?: number;
  private singleMode?: "single" | "maybe";

  constructor(private name: string, private args: Record<string, any>) {}

  eq(column: string, value: any) { this.filters.push((r) => r?.[column] === value); return this; }
  neq(column: string, value: any) { this.filters.push((r) => r?.[column] !== value); return this; }
  in(column: string, values: readonly any[]) { this.filters.push((r) => values.includes(r?.[column])); return this; }
  gt(column: string, value: any) { this.filters.push((r) => r?.[column] > value); return this; }
  gte(column: string, value: any) { this.filters.push((r) => r?.[column] >= value); return this; }
  lt(column: string, value: any) { this.filters.push((r) => r?.[column] < value); return this; }
  lte(column: string, value: any) { this.filters.push((r) => r?.[column] <= value); return this; }
  order(column: string, options?: { ascending?: boolean }) { this.sorters.push({ column, ascending: options?.ascending ?? true }); return this; }
  limit(n: number) { this.limitN = n; return this; }
  single(): RpcBuilder<any> { this.singleMode = "single"; return this as any; }
  maybeSingle(): RpcBuilder<any> { this.singleMode = "maybe"; return this as any; }

  async execute(): Promise<DbResult<T>> {
    const { ok, status, json } = await request(`/rpc/${encodeURIComponent(this.name)}`, { body: this.args });
    if (!ok) return { data: null as any, error: toError(status, json), count: null, status, statusText: "error" };
    let data = json?.data;
    if (Array.isArray(data)) {
      data = data.filter((r) => this.filters.every((f) => f(r)));
      for (const s of [...this.sorters].reverse()) {
        data.sort((a: any, b: any) => (a?.[s.column] > b?.[s.column] ? 1 : a?.[s.column] < b?.[s.column] ? -1 : 0) * (s.ascending ? 1 : -1));
      }
      if (this.limitN !== undefined) data = data.slice(0, this.limitN);
      if (this.singleMode) {
        if (data.length > 1 || (this.singleMode === "single" && !data.length)) {
          return { data: null as any, error: { message: "A consulta não retornou exatamente um registro.", code: "PGRST116" }, count: null, status: 406, statusText: "error" };
        }
        data = data[0] ?? null;
      }
    }
    return { data: data as T, error: null, count: Array.isArray(data) ? data.length : null, status, statusText: "OK" };
  }

  then<R1 = DbResult<T>, R2 = never>(
    onfulfilled?: ((value: DbResult<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: any) => R2 | PromiseLike<R2>) | null,
  ): Promise<R1 | R2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

function rpc<T = any>(name: string, args: Record<string, any> = {}): RpcBuilder<T> {
  return new RpcBuilder<T>(name, args);
}

// --------------------------------------------------------------------------- tempo real

type ChangeEvent = "INSERT" | "UPDATE" | "DELETE" | "*";
interface ChangeBinding {
  event: ChangeEvent;
  table: string;
  filter?: { column: string; op: string; value: string };
  callback: (payload: any) => void;
}

const parseRealtimeFilter = (filter?: string) => {
  if (!filter) return undefined;
  const m = filter.match(/^([^=]+)=(eq|neq|gt|gte|lt|lte|in)\.(.*)$/);
  return m ? { column: m[1], op: m[2], value: m[3] } : undefined;
};

const matchesFilter = (row: Record<string, any>, f?: ChangeBinding["filter"]) => {
  if (!f) return true;
  const v = row?.[f.column];
  const s = v === null || v === undefined ? "null" : String(v);
  switch (f.op) {
    case "eq": return s === f.value;
    case "neq": return s !== f.value;
    case "gt": return Number(v) > Number(f.value);
    case "gte": return Number(v) >= Number(f.value);
    case "lt": return Number(v) < Number(f.value);
    case "lte": return Number(v) <= Number(f.value);
    case "in": return f.value.replace(/^\(|\)$/g, "").split(",").map((x) => x.trim()).includes(s);
    default: return true;
  }
};

class RealtimeChannel {
  bindings: ChangeBinding[] = [];
  state: "closed" | "joined" = "closed";

  constructor(public topic: string) {}

  on(type: string, filter: any, callback: (payload: any) => void): this {
    if (type === "postgres_changes" && filter?.table) {
      this.bindings.push({
        event: (filter.event || "*").toUpperCase() as ChangeEvent,
        table: filter.table,
        filter: parseRealtimeFilter(filter.filter),
        callback,
      });
    }
    // "broadcast" e "presence" não são usados pelas telas
    return this;
  }

  subscribe(callback?: (status: string, err?: Error) => void): this {
    this.state = "joined";
    realtime.add(this);
    setTimeout(() => callback?.("SUBSCRIBED"), 0);
    return this;
  }

  async unsubscribe() {
    this.state = "closed";
    realtime.remove(this);
    return "ok";
  }

  async send(_payload: unknown) {
    return "ok";
  }

  track(_payload: unknown) {
    return Promise.resolve("ok");
  }

  presenceState() {
    return {};
  }
}

/**
 * Motor em Go (opcional): WebSocket em /ws. Quando está no ar, avisa na hora que algo mudou
 * (a tela busca o evento em /realtime, com as regras de leitura de sempre) e entrega eventos
 * de campanhas e chamadas. Sem o motor (ex.: cPanel), fica só a consulta periódica.
 */
export type EngineEvent = { type: string; tenant_id?: string; payload: any };

export const engine = (() => {
  const listeners = new Set<(ev: EngineEvent) => void>();
  let socket: WebSocket | null = null;
  let connecting = false;
  let disabledUntil = 0;
  let retry = 0;
  let wanted = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const emit = (ev: EngineEvent) => {
    listeners.forEach((fn) => {
      try {
        fn(ev);
      } catch (e) {
        console.error(e);
      }
    });
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("omniflow:engine", { detail: ev }));
  };

  const schedule = () => {
    if (reconnectTimer || !wanted) return;
    const delay = Math.min(30000, 1000 * 2 ** retry) + Math.floor(Math.random() * 500);
    retry = Math.min(retry + 1, 5);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = async () => {
    if (socket || connecting || !wanted || typeof WebSocket === "undefined") return;
    if (Date.now() < disabledUntil) return;
    connecting = true;
    try {
      const { ok, json } = await request("/realtime/token");
      if (!ok || !json?.enabled || !json.token) {
        // Motor desligado: pergunta de novo daqui a 5 minutos
        disabledUntil = Date.now() + 5 * 60_000;
        return;
      }
      const base =
        json.url || `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`;
      const ws = new WebSocket(`${base}${base.includes("?") ? "&" : "?"}token=${encodeURIComponent(json.token)}`);
      socket = ws;
      ws.onopen = () => {
        retry = 0;
        emit({ type: "engine.connected", payload: {} });
      };
      ws.onmessage = (m) => {
        try {
          const ev = JSON.parse(String(m.data));
          if (ev && typeof ev.type === "string" && ev.type !== "hello") emit(ev);
        } catch {
          /* mensagem inválida: ignora */
        }
      };
      ws.onclose = () => {
        if (socket === ws) socket = null;
        emit({ type: "engine.disconnected", payload: {} });
        schedule();
      };
      ws.onerror = () => ws.close();
    } catch {
      schedule();
    } finally {
      connecting = false;
    }
  };

  return {
    /** Recebe os eventos do motor. Devolve a função que cancela. */
    subscribe(fn: (ev: EngineEvent) => void) {
      listeners.add(fn);
      wanted++;
      connect();
      return () => {
        listeners.delete(fn);
        wanted = Math.max(0, wanted - 1);
        if (!wanted) {
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = null;
          socket?.close();
          socket = null;
        }
      };
    },
    get connected() {
      return socket?.readyState === 1;
    },
  };
})();

const realtime = (() => {
  const channels = new Set<RealtimeChannel>();
  let cursor = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let inFlight = false;
  let again = false;
  let unsubscribeEngine: (() => void) | null = null;
  const INTERVAL = 2500;
  // Com o WebSocket do motor aberto, a consulta periódica vira só uma rede de segurança
  const SAFETY_INTERVAL = 30000;

  const tables = () => Array.from(new Set(Array.from(channels).flatMap((c) => c.bindings.map((b) => b.table))));

  const dispatch = (ev: any) => {
    channels.forEach((ch) => {
      ch.bindings.forEach((b) => {
        if (b.table !== ev.table) return;
        if (b.event !== "*" && b.event !== ev.eventType) return;
        const row = ev.eventType === "DELETE" ? ev.old : ev.new;
        if (!matchesFilter(row, b.filter)) return;
        try {
          b.callback({
            schema: "public",
            table: ev.table,
            eventType: ev.eventType,
            new: ev.eventType === "DELETE" ? {} : ev.new,
            old: ev.old || {},
            commit_timestamp: ev.commit_timestamp,
            errors: null,
          });
        } catch (e) {
          console.error(e);
        }
      });
    });
  };

  const poll = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!channels.size) {
      running = false;
      return;
    }
    if (inFlight) {
      again = true;
      return;
    }
    if (typeof document !== "undefined" && document.hidden && !engine.connected) {
      timer = setTimeout(poll, INTERVAL * 4);
      return;
    }
    inFlight = true;
    try {
      const { ok, json } = await request(`/realtime?since=${cursor}&tables=${encodeURIComponent(tables().join(","))}`);
      if (ok && json) {
        // Eventos sempre em ordem de id: o cursor impede entregar o mesmo evento duas vezes
        if (cursor > 0) (json.events || []).filter((e: any) => e.id > cursor || !e.id).forEach(dispatch);
        cursor = Math.max(cursor, json.cursor ?? cursor);
      }
    } catch {
      /* tenta de novo no próximo ciclo */
    } finally {
      inFlight = false;
    }
    if (!channels.size) {
      running = false;
      return;
    }
    if (again) {
      again = false;
      poll();
      return;
    }
    timer = setTimeout(poll, engine.connected ? SAFETY_INTERVAL : INTERVAL);
  };

  const onEngine = (ev: EngineEvent) => {
    // Aviso de mudança numa tabela acompanhada: busca agora
    if (ev.type === "db" && ev.payload && tables().includes(ev.payload.table) && (ev.payload.id ?? 0) > cursor) poll();
    // Reconectou: busca o que pode ter passado enquanto estava fora
    if (ev.type === "engine.connected") poll();
  };

  return {
    add(ch: RealtimeChannel) {
      channels.add(ch);
      if (!unsubscribeEngine) unsubscribeEngine = engine.subscribe(onEngine);
      if (!running) {
        running = true;
        poll();
      }
    },
    remove(ch: RealtimeChannel) {
      channels.delete(ch);
      if (!channels.size) {
        if (timer) clearTimeout(timer);
        timer = null;
        running = false;
        unsubscribeEngine?.();
        unsubscribeEngine = null;
      }
    },
    channels,
  };
})();

// --------------------------------------------------------------------------- cliente

export const db = {
  from<T = any>(table: string) {
    return new QueryBuilder<T>(table);
  },
  rpc,
  auth,
  storage,
  functions,
  channel(topic: string, _opts?: unknown) {
    return new RealtimeChannel(topic);
  },
  async removeChannel(channel: RealtimeChannel | null | undefined) {
    if (channel) await channel.unsubscribe();
    return "ok";
  },
  async removeAllChannels() {
    await Promise.all(Array.from(realtime.channels).map((c) => c.unsubscribe()));
    return [];
  },
  getChannels() {
    return Array.from(realtime.channels);
  },
};

export type DbClient = typeof db;
export default db;
export { request as apiRequest };
