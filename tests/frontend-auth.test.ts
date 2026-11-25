import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";

const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "sessionStorage",
);
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const values = new Map<string, string>();
const requested: Array<{ url: string; init?: RequestInit }> = [];
const redirects: string[] = [];
const fakeWindow = new EventTarget() as EventTarget & {
  location: { pathname: string; assign: (url: string) => void };
};
Object.defineProperty(fakeWindow, "location", {
  value: {
    pathname: "/frontend/paginas/tela_inicial.html",
    assign: (url: string) => redirects.push(url),
  },
});

Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  },
});
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: fakeWindow,
});

after(() => {
  if (originalFetch) {
    Object.defineProperty(globalThis, "fetch", originalFetch);
  } else {
    Reflect.deleteProperty(globalThis, "fetch");
  }
  if (originalStorage) {
    Object.defineProperty(globalThis, "sessionStorage", originalStorage);
  } else {
    Reflect.deleteProperty(globalThis, "sessionStorage");
  }
  if (originalWindow) {
    Object.defineProperty(globalThis, "window", originalWindow);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

beforeEach(() => {
  values.clear();
  requested.length = 0;
  redirects.length = 0;
});

const auth = import("../frontend/js/auth.js");

const loginResponse = {
  access_token: "token-de-teste",
  token_type: "bearer",
  usuario: {
    id: "00000000-0000-4000-8000-000000000001",
    email: "aluno@example.invalid",
    nome: "Aluno de teste",
    perfil: "ALUNO",
    ativo: true,
  },
  troca_senha_obrigatoria: true,
};

test("login envia JSON e armazena somente os dados públicos da sessão", async () => {
  const { login } = await auth;
  globalThis.fetch = async (input, init) => {
    requested.push({ url: String(input), init });
    return Response.json(loginResponse);
  };

  const result = await login(" aluno@example.invalid ", "senha inicial");

  assert.equal(requested[0]?.url, "/api/v1/auth/login");
  assert.equal(requested[0]?.init?.method, "POST");
  assert.equal(
    new Headers(requested[0]?.init?.headers).get("Content-Type"),
    "application/json",
  );
  assert.deepEqual(JSON.parse(String(requested[0]?.init?.body)), {
    email: " aluno@example.invalid ",
    senha: "senha inicial",
  });
  assert.equal(values.get("paee_token"), "token-de-teste");
  assert.deepEqual(
    JSON.parse(values.get("paee_usuario") ?? "null"),
    loginResponse.usuario,
  );
  assert.equal(result.troca_senha_obrigatoria, true);
});

test("login rejeita resposta incompatível sem persistir credenciais", async () => {
  const { login } = await auth;
  globalThis.fetch = async () => Response.json({ access_token: "token" });

  await assert.rejects(login("aluno@example.invalid", "senha"), {
    code: "RESPOSTA_INVALIDA",
  });
  assert.equal(values.has("paee_token"), false);
  assert.equal(values.has("paee_usuario"), false);
});

test("perfil atual usa o contrato versionado e carrega matrícula do perfil do aluno", async () => {
  const { getCurrentUser } = await auth;
  values.set("paee_token", "token-atual");
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    requested.push({ url, init });
    if (url === "/api/v1/usuarios/me") {
      return Response.json(loginResponse.usuario);
    }
    return Response.json({
      perfil: "ALUNO",
      dados: {
        matricula: "PAEE-017",
        nome: "Aluno de teste",
        curso: "Desenvolvimento de Software",
        periodo: "Noturno",
        categoria_deficiencia: "AUTISMO",
      },
    });
  };

  const user = await getCurrentUser();

  assert.equal(user.perfil, "ALUNO");
  assert.equal(user.matricula, "PAEE-017");
  assert.deepEqual(
    requested.map((request) => request.url),
    ["/api/v1/usuarios/me", "/api/v1/perfil/me"],
  );
  assert.equal(
    new Headers(requested[0]?.init?.headers).get("Authorization"),
    "Bearer token-atual",
  );
});

test("sessão salva retoma a etapa de troca quando o backend exige senha inicial", async () => {
  const { resumeSession } = await auth;
  values.set("paee_token", "token-temporario");
  globalThis.fetch = async (input) => {
    requested.push({ url: String(input) });
    return Response.json(
      {
        erro: {
          codigo: "TROCA_SENHA_OBRIGATORIA",
          mensagem: "Altere a senha inicial antes de acessar este recurso.",
        },
      },
      { status: 403 },
    );
  };

  assert.equal(await resumeSession(), "initial-password-change");
  assert.equal(requested[0]?.url, "/api/v1/usuarios/me");
  assert.equal(values.get("paee_token"), "token-temporario");
});

test("troca de senha inicial usa endpoint autenticado e payload aprovado", async () => {
  const { changeInitialPassword } = await auth;
  values.set("paee_token", "token-atual");
  globalThis.fetch = async (input, init) => {
    requested.push({ url: String(input), init });
    return Response.json({
      mensagem: "Senha inicial alterada.",
      troca_senha_obrigatoria: false,
    });
  };

  await changeInitialPassword("senha inicial", "senha nova segura");

  assert.equal(
    requested[0]?.url,
    "/api/v1/usuarios/me/trocar-senha-inicial",
  );
  assert.equal(requested[0]?.init?.method, "POST");
  assert.equal(
    new Headers(requested[0]?.init?.headers).get("Authorization"),
    "Bearer token-atual",
  );
  assert.deepEqual(JSON.parse(String(requested[0]?.init?.body)), {
    senha_atual: "senha inicial",
    nova_senha: "senha nova segura",
  });
});

test("redireciona ao portal respeitando a raiz multipágina do Vite", async () => {
  const { redirectToPortal } = await auth;
  fakeWindow.location.pathname = "/paginas/login/tela_login.html";

  redirectToPortal();

  assert.deepEqual(redirects, ["/paginas/tela_inicial.html"]);
  fakeWindow.location.pathname = "/frontend/paginas/tela_inicial.html";
});

test("expiração repetida da sessão redireciona uma única vez para o login", async () => {
  await auth;

  fakeWindow.dispatchEvent(new Event("paee:session-expired"));
  fakeWindow.dispatchEvent(new Event("paee:session-expired"));

  assert.deepEqual(redirects, ["/frontend/paginas/login/tela_login.html"]);
});
