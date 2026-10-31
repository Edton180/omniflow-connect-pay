/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Chamadas ao backend Laravel (/api). Usa a sessão do navegador (cookie) e o
 * token CSRF que o Laravel grava no cookie XSRF-TOKEN.
 */

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const readCookie = (name: string): string | null => {
  const match = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/[-.]/g, "\\$&") + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : null;
};

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function api<T = unknown>(path: string, options: { method?: Method; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Requested-With": "XMLHttpRequest",
  };
  const xsrf = readCookie("XSRF-TOKEN");
  if (xsrf) headers["X-XSRF-TOKEN"] = xsrf;

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`/api${path.startsWith("/") ? path : `/${path}`}`, {
    method,
    headers,
    body,
    credentials: "same-origin",
    signal: options.signal,
  });

  const text = await response.text();
  let data: { [key: string]: unknown } | null = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const firstValidation = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : undefined;
    const message =
      firstValidation ||
      (typeof data?.error === "string" ? data.error : undefined) ||
      (typeof data?.message === "string" ? data.message : undefined) ||
      (response.status === 401 ? "Sua sessão expirou. Entre novamente." : `Erro ${response.status}`);
    throw new ApiError(message, response.status, typeof data?.code === "string" ? data.code : undefined, data);
  }

  return data as T;
}
