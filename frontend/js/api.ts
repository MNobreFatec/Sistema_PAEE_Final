import type { ApiErrorDetail } from "./api-types.js";

const API_BASE_URL = (
  import.meta.env?.VITE_API_BASE_URL?.trim() || "/api/v1"
).replace(/\/+$/, "");
const TOKEN_KEY = "paee_token";
const USER_KEY = "paee_usuario";
const GENERIC_HTTP_ERROR =
  "Não foi possível concluir a operação. Verifique os dados e tente novamente.";

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseErrorDetails(value: unknown): ApiErrorDetail[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const details = value.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.campo !== "string" ||
      typeof item.mensagem !== "string"
    ) {
      return [];
    }

    return [{ campo: item.campo, mensagem: item.mensagem }];
  });

  return details.length > 0 ? details : undefined;
}

async function parseApiError(response: Response): Promise<ApiClientError> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }

  if (isRecord(payload) && isRecord(payload.erro)) {
    const body = payload.erro;
    return new ApiClientError(
      typeof body.mensagem === "string" && body.mensagem.trim()
        ? body.mensagem
        : GENERIC_HTTP_ERROR,
      response.status,
      typeof body.codigo === "string" && body.codigo.trim()
        ? body.codigo
        : "ERRO_HTTP",
      parseErrorDetails(body.detalhes),
    );
  }

  return new ApiClientError(
    GENERIC_HTTP_ERROR,
    response.status,
    "ERRO_HTTP",
  );
}

function buildRequestUrl(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError("O caminho da API deve ser relativo e começar com '/'.");
  }

  return `${API_BASE_URL}${path}`;
}

export function getAccessToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAccessToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearSession(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

async function sendApiRequest(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = getAccessToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = buildRequestUrl(path);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
    });
  } catch (error) {
    const isAbort =
      init.signal?.aborted ||
      (isRecord(error) && error.name === "AbortError");
    if (isAbort) {
      throw error;
    }

    throw new ApiClientError(
      "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.",
      0,
      "REDE_INDISPONIVEL",
    );
  }

  if (response.status === 401 && token) {
    clearSession();
    window.dispatchEvent(new CustomEvent("paee:session-expired"));
  }

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return response;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await sendApiRequest(path, init);
  if (response.status === 204) {
    throw new ApiClientError(
      "A resposta não contém JSON; use apiRequestVoid para operações sem conteúdo.",
      response.status,
      "RESPOSTA_SEM_CORPO",
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiClientError(
      "O servidor retornou uma resposta JSON inválida.",
      response.status,
      "RESPOSTA_INVALIDA",
    );
  }
}

export async function apiRequestVoid(
  path: string,
  init: RequestInit = {},
): Promise<void> {
  const response = await sendApiRequest(path, init);
  if (response.status !== 204) {
    throw new ApiClientError(
      "O servidor retornou um status inesperado para uma operação sem conteúdo.",
      response.status,
      "RESPOSTA_INESPERADA",
    );
  }
}

export async function apiRequestBlob(
  path: string,
  init: RequestInit = {},
): Promise<Blob> {
  const response = await sendApiRequest(path, init);
  return response.blob();
}
