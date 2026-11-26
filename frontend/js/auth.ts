import {
  ApiClientError,
  apiRequest,
  clearSession,
  getAccessToken,
  setAccessToken,
} from "./api.js";

export type UserRole =
  | "ALUNO"
  | "ASSISTENTE"
  | "COORDENADOR"
  | "PROFESSOR";

export interface SessionUser {
  id: string;
  email: string;
  nome: string;
  perfil: UserRole;
  ativo: boolean;
  matricula?: string;
}

export type SessionResumeState =
  | "none"
  | "authenticated"
  | "initial-password-change";

interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  usuario: Omit<SessionUser, "matricula">;
  troca_senha_obrigatoria: boolean;
}

let loginRedirectStarted = false;

function pagesRoot(): string {
  const marker = "/paginas/";
  const pageIndex = window.location.pathname.indexOf(marker);
  if (pageIndex === -1) {
    return "/frontend/paginas";
  }

  return `${window.location.pathname.slice(0, pageIndex)}/paginas`;
}

function loginPage(): string {
  return `${pagesRoot()}/login/tela_login.html`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUserRole(value: unknown): value is UserRole {
  return (
    value === "ALUNO" ||
    value === "ASSISTENTE" ||
    value === "COORDENADOR" ||
    value === "PROFESSOR"
  );
}

function isSessionUser(value: unknown): value is LoginResponse["usuario"] {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    typeof value.nome === "string" &&
    isUserRole(value.perfil) &&
    value.ativo === true
  );
}

function isLoginResponse(value: unknown): value is LoginResponse {
  return (
    isRecord(value) &&
    typeof value.access_token === "string" &&
    value.access_token.length > 0 &&
    value.token_type === "bearer" &&
    isSessionUser(value.usuario) &&
    typeof value.troca_senha_obrigatoria === "boolean"
  );
}

function invalidResponse(message: string): ApiClientError {
  return new ApiClientError(message, 200, "RESPOSTA_INVALIDA");
}

export async function login(
  email: string,
  senha: string,
): Promise<LoginResponse> {
  const response = await apiRequest<unknown>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, senha }),
  });

  if (!isLoginResponse(response)) {
    throw invalidResponse(
      "O servidor retornou dados de autenticação inválidos.",
    );
  }

  setAccessToken(response.access_token);
  sessionStorage.setItem("paee_usuario", JSON.stringify(response.usuario));
  return response;
}

export async function getCurrentUser(): Promise<SessionUser> {
  const response = await apiRequest<unknown>("/usuarios/me");
  if (!isSessionUser(response)) {
    throw invalidResponse("O servidor retornou um perfil de usuário inválido.");
  }

  if (response.perfil !== "ALUNO") {
    return response;
  }

  const profile = await apiRequest<unknown>("/perfil/me");
  if (
    !isRecord(profile) ||
    profile.perfil !== "ALUNO" ||
    !isRecord(profile.dados) ||
    typeof profile.dados.matricula !== "string"
  ) {
    throw invalidResponse("O servidor retornou um perfil de aluno inválido.");
  }

  return { ...response, matricula: profile.dados.matricula };
}

export async function resumeSession(): Promise<SessionResumeState> {
  if (!getAccessToken()) {
    return "none";
  }

  try {
    await getCurrentUser();
    return "authenticated";
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      error.status === 403 &&
      error.code === "TROCA_SENHA_OBRIGATORIA"
    ) {
      return "initial-password-change";
    }

    throw error;
  }
}

export async function changeInitialPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const response = await apiRequest<unknown>(
    "/usuarios/me/trocar-senha-inicial",
    {
      method: "POST",
      body: JSON.stringify({
        senha_atual: currentPassword,
        nova_senha: newPassword,
      }),
    },
  );

  if (!isRecord(response) || response.troca_senha_obrigatoria !== false) {
    throw invalidResponse(
      "O servidor não confirmou a alteração da senha inicial.",
    );
  }
}

export function redirectToLogin(): void {
  if (loginRedirectStarted) {
    return;
  }

  loginRedirectStarted = true;
  window.location.assign(loginPage());
}

export function redirectToPortal(): void {
  window.location.assign(`${pagesRoot()}/tela_inicial.html`);
}

export function logout(): void {
  clearSession();
  redirectToLogin();
}

if (typeof window !== "undefined") {
  window.addEventListener("paee:session-expired", redirectToLogin);
}
