import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";

let server: Server;
let baseUrl: string;
let databaseAvailable = true;
let meRequestedId: string | undefined;
let listUsersCalls = 0;
let passwordChangeRequired = false;

const alunoId = "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const coordenadorId = "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

before(async () => {
  const database = {
    async query() {
      if (!databaseAvailable) {
        throw new Error("Conexão de teste indisponível.");
      }
    },
  };
  const auth = {
    async login() {
      throw new Error("Login não esperado neste teste.");
    },
    async authenticateToken(token: string) {
      if (token === "aluno-token") {
        return {
          id: alunoId,
          perfil: "ALUNO" as const,
          trocaSenhaObrigatoria: passwordChangeRequired,
        };
      }
      if (token === "coordenador-token") {
        return {
          id: coordenadorId,
          perfil: "COORDENADOR" as const,
          trocaSenhaObrigatoria: false,
        };
      }
      throw new Error("Token de teste não esperado.");
    },
  };
  const users = {
    async getMe(id: string) {
      meRequestedId = id;
      return {
        id,
        email: "usuario@exemplo.edu.br",
        nome: "Usuário de teste",
        perfil: id === coordenadorId ? "COORDENADOR" as const : "ALUNO" as const,
        ativo: true,
      };
    },
    async getProfile() {
      throw new Error("Consulta de perfil não esperada neste teste.");
    },
    async listUsers() {
      listUsersCalls += 1;
      return [];
    },
    async createUser() {
      throw new Error("Criação de usuário não esperada neste teste.");
    },
    async updateUser() {
      throw new Error("Atualização de usuário não esperada neste teste.");
    },
    async setUserActive() {
      throw new Error("Alteração de estado não esperada neste teste.");
    },
    async changeInitialPassword() {
      passwordChangeRequired = false;
    },
  };
  server = createApp({ database, auth, users }).listen(0);
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
});

test("GET /health retorna o estado do servidor", async () => {
  const response = await fetch(`${baseUrl}/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("GET /health/ready retorna pronto quando o banco responde", async () => {
  const response = await fetch(`${baseUrl}/health/ready`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready" });
});

test("rotas de usuários e perfil exigem autenticação", async () => {
  for (const path of ["/api/v1/usuarios/me", "/api/v1/perfil/me"]) {
    const response = await fetch(`${baseUrl}${path}`);
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(response.headers.get("www-authenticate"), "Bearer");
    assert.equal(body.erro.codigo, "AUTENTICACAO_NECESSARIA");
  }
});

test("GET /usuarios/me usa a identidade autenticada, não um ID da query", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/usuarios/me?userId=${coordenadorId}`,
    { headers: { Authorization: "Bearer aluno-token" } },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.id, alunoId);
  assert.equal(meRequestedId, alunoId);
});

test("rotas administrativas exigem o perfil de coordenador", async () => {
  const forbidden = await fetch(`${baseUrl}/api/v1/usuarios`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  const forbiddenBody = await forbidden.json();

  assert.equal(forbidden.status, 403);
  assert.equal(forbiddenBody.erro.codigo, "PERMISSAO_NEGADA");
  assert.equal(listUsersCalls, 0);

  const allowed = await fetch(`${baseUrl}/api/v1/usuarios`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), []);
  assert.equal(listUsersCalls, 1);
});

test("senha inicial restringe a sessão até a troca ser concluída", async () => {
  passwordChangeRequired = true;

  const blocked = await fetch(`${baseUrl}/api/v1/usuarios/me`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(blocked.status, 403);
  assert.equal(
    (await blocked.json()).erro.codigo,
    "TROCA_SENHA_OBRIGATORIA",
  );

  const changed = await fetch(
    `${baseUrl}/api/v1/usuarios/me/trocar-senha-inicial`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer aluno-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        senha_atual: "senha-temporaria",
        nova_senha: "senha-nova-segura-123",
      }),
    },
  );
  assert.equal(changed.status, 200);
  assert.equal(
    (await changed.json()).troca_senha_obrigatoria,
    false,
  );

  const allowed = await fetch(`${baseUrl}/api/v1/usuarios/me`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(allowed.status, 200);
  assert.equal(passwordChangeRequired, false);
});

test("GET /health/ready retorna indisponível quando o banco falha", async () => {
  databaseAvailable = false;

  try {
    const response = await fetch(`${baseUrl}/health/ready`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.erro.codigo, "BANCO_INDISPONIVEL");
  } finally {
    databaseAvailable = true;
  }
});

test("rota desconhecida usa o formato comum de erro", async () => {
  const response = await fetch(`${baseUrl}/nao-existe`);
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.erro.codigo, "ROTA_NAO_ENCONTRADA");
});

test("JSON malformado retorna erro de cliente sem detalhes internos", async () => {
  const response = await fetch(`${baseUrl}/api/v1/recurso-de-teste`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.erro.codigo, "JSON_INVALIDO");
  assert.equal("stack" in body, false);
});