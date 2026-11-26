import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import test from "node:test";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import type { AppEnv } from "../src/config/env.js";
import { ApiError } from "../src/errors/ApiError.js";
import type {
  UsuarioAuthRecord,
  UsuarioAuthStore,
} from "../src/models/Usuario.js";
import { AuthService } from "../src/services/auth.service.js";

const authEnv: Pick<
  AppEnv,
  | "AUTH_JWT_SECRET"
  | "AUTH_JWT_ISSUER"
  | "AUTH_JWT_AUDIENCE"
  | "AUTH_JWT_EXPIRES_IN_SECONDS"
> = {
  AUTH_JWT_SECRET: "synthetic-test-secret-that-is-long-enough",
  AUTH_JWT_ISSUER: "paee-test",
  AUTH_JWT_AUDIENCE: "paee-test-client",
  AUTH_JWT_EXPIRES_IN_SECONDS: 60,
};

const password = "SenhaSinteTica123!";

function createUser(
  senhaHash: string,
  overrides: Partial<UsuarioAuthRecord> = {},
): UsuarioAuthRecord {
  return {
    id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    email: "aluno@example.invalid",
    nome: "Usuário sintético",
    perfil: "ALUNO",
    ativo: true,
    senhaHash,
    trocaSenhaObrigatoria: false,
    ...overrides,
  };
}

function createStore(
  user: UsuarioAuthRecord | null,
  onLookup?: (email: string) => void,
): UsuarioAuthStore {
  return {
    async findAuthRecordByEmail(email) {
      onLookup?.(email);
      return user;
    },
    async findAuthRecordById(id) {
      return user?.id === id ? user : null;
    },
    async findAuthStateById(id) {
      if (!user || user.id !== id) {
        return null;
      }

      return {
        id: user.id,
        email: user.email,
        nome: user.nome,
        perfil: user.perfil,
        ativo: user.ativo,
        trocaSenhaObrigatoria: user.trocaSenhaObrigatoria,
      };
    },
    async findPublicById(id) {
      if (!user || user.id !== id) {
        return null;
      }

      return {
        id: user.id,
        email: user.email,
        nome: user.nome,
        perfil: user.perfil,
        ativo: user.ativo,
      };
    },
  };
}

async function startApp(auth: AuthService): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const database = {
    async query() {},
  };
  const users = {
    async getMe() {
      throw new Error("Consulta de usuário não esperada neste teste.");
    },
    async getProfile() {
      throw new Error("Consulta de perfil não esperada neste teste.");
    },
    async listUsers() {
      throw new Error("Listagem de usuários não esperada neste teste.");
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
      throw new Error("Troca de senha não esperada neste teste.");
    },
  };
  const designacoes = {
    async criar() {
      throw new Error("Criação de designação não esperada neste teste.");
    },
    async listar() {
      return [];
    },
    async listarAlunos() {
      return [];
    },
    async listarAlunosDesignados() {
      return [];
    },
  };
  const server: Server = createApp({
    database,
    auth,
    users,
    solicitacoes: {
      async criar() {
        throw new Error("Criação de solicitação não esperada neste teste.");
      },
      async listar() {
        return [];
      },
      async obter() {
        throw new Error("Consulta de solicitação não esperada neste teste.");
      },
      async listarHistorico() {
        return [];
      },
      async alterarStatus() {
        throw new Error("Atualização de status não esperada neste teste.");
      },
    },
    anexosSolicitacao: {
      async listar() { throw new Error("Listagem de documentos não esperada neste teste."); },
      async enviar() { throw new Error("Envio de documentos não esperado neste teste."); },
      async baixar() { throw new Error("Download de documento não esperado neste teste."); },
      async remover() { throw new Error("Remoção de documento não esperada neste teste."); },
    },
    designacoes,
    formularios: {
      async listar() {
        return [];
      },
      async obter() {
        throw new Error("Consulta de formulário não esperada neste teste.");
      },
      async listarSecoes() {
        throw new Error("Consulta de seções não esperada neste teste.");
      },
      async salvarSecao() {
        throw new Error("Gravação de seção não esperada neste teste.");
      },
      async assinar() {
        throw new Error("Assinatura não esperada neste teste.");
      },
    },
    anexos: {
      async upload() {
        throw new Error("Upload de anexo não esperado neste teste.");
      },
      async download() {
        throw new Error("Download de anexo não esperado neste teste.");
      },
    },
    relatorios: {
      async criar() {
        throw new Error("Criação de relatório não esperada neste teste.");
      },
      async listar() {
        return { items: [], nextCursor: null };
      },
    },
    relatorioArquivos: {
      async upload() { throw new Error("Upload de PDF de relatório não esperado neste teste."); },
      async metadata() { return null; },
      async download() { throw new Error("Download de PDF de relatório não esperado neste teste."); },
      async studentHistory() { return []; },
    },
    estatisticas: {
      async consultarGeral() {
        throw new Error("Consulta de estatísticas não esperada neste teste.");
      },
      async consultarAluno() {
        throw new Error("Consulta de estatísticas não esperada neste teste.");
      },
    },
    feedbacks: {
      async enviar() {
        throw new Error("Envio de feedback não esperado neste teste.");
      },
      async listar() {
        throw new Error("Consulta de feedback não esperada neste teste.");
      },
    },
  }).listen(0);
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  };
}

test("login assina JWT com claims esperadas e retorna somente dados públicos", async () => {
  const senhaHash = await bcrypt.hash(password, 4);
  const user = createUser(senhaHash);
  const auth = new AuthService(createStore(user), authEnv);

  const result = await auth.login(user.email, password);
  const verified = jwt.verify(result.access_token, authEnv.AUTH_JWT_SECRET, {
    algorithms: ["HS256"],
    issuer: authEnv.AUTH_JWT_ISSUER,
    audience: authEnv.AUTH_JWT_AUDIENCE,
  });

  assert.equal(typeof verified, "object");
  if (typeof verified === "string") {
    throw new Error("JWT deveria conter um objeto de claims.");
  }
  assert.equal(verified.sub, user.id);
  assert.equal(verified.iss, authEnv.AUTH_JWT_ISSUER);
  assert.equal(verified.aud, authEnv.AUTH_JWT_AUDIENCE);
  assert.equal(typeof verified.exp, "number");
  assert.equal(result.token_type, "bearer");
  assert.equal(result.troca_senha_obrigatoria, false);
  assert.deepEqual(result.usuario, {
    id: user.id,
    email: user.email,
    nome: user.nome,
    perfil: user.perfil,
    ativo: user.ativo,
  });
  assert.equal("senhaHash" in result.usuario, false);
  assert.equal("email" in verified, false);
});

test("login identifica conta provisionada com senha temporária", async () => {
  const senhaHash = await bcrypt.hash(password, 4);
  const user = createUser(senhaHash, { trocaSenhaObrigatoria: true });
  const auth = new AuthService(createStore(user), authEnv);

  const result = await auth.login(user.email, password);

  assert.equal(result.troca_senha_obrigatoria, true);
});

test("senha incorreta e conta inativa retornam erro genérico", async () => {
  const senhaHash = await bcrypt.hash(password, 4);
  const activeUser = createUser(senhaHash);
  const inactiveUser = createUser(senhaHash, { ativo: false });

  for (const user of [activeUser, inactiveUser]) {
    const auth = new AuthService(createStore(user), authEnv);

    await assert.rejects(
      auth.login(user.email, "senha-incorreta"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 401 &&
        error.code === "CREDENCIAIS_INVALIDAS" &&
        error.message === "E-mail ou senha inválidos.",
    );
  }
});

test("e-mail inexistente também retorna erro genérico", async () => {
  const auth = new AuthService(createStore(null), authEnv);

  await assert.rejects(
    auth.login("nao-existe@example.invalid", password),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 401 &&
      error.code === "CREDENCIAIS_INVALIDAS" &&
      error.message === "E-mail ou senha inválidos.",
  );
});

test("falhas do repositório não são mascaradas como credenciais inválidas", async () => {
  const databaseError = new Error("Falha sintética de conexão.");
  const users: UsuarioAuthStore = {
    async findAuthRecordByEmail() {
      throw databaseError;
    },
    async findAuthRecordById() {
      throw databaseError;
    },
    async findAuthStateById() {
      throw databaseError;
    },
    async findPublicById() {
      return null;
    },
  };
  const auth = new AuthService(users, authEnv);

  await assert.rejects(auth.login("aluno@example.invalid", password), (error) => {
    assert.equal(error, databaseError);
    return true;
  });
});

test("POST /api/v1/auth/login valida a entrada e responde com JWT", async () => {
  const senhaHash = await bcrypt.hash(password, 4);
  const user = createUser(senhaHash);
  let lookupEmail: string | undefined;
  const auth = new AuthService(
    createStore(user, (email) => {
      lookupEmail = email;
    }),
    authEnv,
  );
  const app = await startApp(auth);

  try {
    const invalidResponse = await fetch(`${app.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "inválido", senha: "" }),
    });
    const invalidBody = await invalidResponse.json();

    assert.equal(invalidResponse.status, 400);
    assert.equal(invalidBody.erro.codigo, "VALIDACAO_ERRO");
    assert.equal(lookupEmail, undefined);

    const response = await fetch(`${app.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "  ALUNO@EXAMPLE.INVALID ",
        senha: password,
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(lookupEmail, "aluno@example.invalid");
    assert.equal(body.token_type, "bearer");
    assert.equal(typeof body.access_token, "string");
    assert.equal("senhaHash" in body.usuario, false);
    assert.equal("senha_hash" in body.usuario, false);
  } finally {
    await app.close();
  }
});
