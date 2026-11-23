import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import express, { Router } from "express";
import type { SignOptions } from "jsonwebtoken";
import jwt from "jsonwebtoken";
import test from "node:test";
import { ApiError } from "../src/errors/ApiError.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { authenticate } from "../src/middlewares/authenticate.js";
import { authorize } from "../src/middlewares/authorize.js";
import type {
  UsuarioAuthRecord,
  UsuarioAuthState,
  UsuarioAuthStore,
} from "../src/models/Usuario.js";
import type { TokenAuthenticator } from "../src/services/auth.service.js";
import { AuthService, resolveAuthenticatedUser } from "../src/services/auth.service.js";

const authEnv = {
  AUTH_JWT_SECRET: "synthetic-test-secret-that-is-long-enough",
  AUTH_JWT_ISSUER: "paee-test",
  AUTH_JWT_AUDIENCE: "paee-test-client",
  AUTH_JWT_EXPIRES_IN_SECONDS: 60,
};

const userId = "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456";

function createStore(
  getUser: () => UsuarioAuthState | null,
): UsuarioAuthStore {
  return {
    async findAuthRecordByEmail(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthRecordById(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthStateById(id) {
      const user = getUser();
      return user?.id === id ? user : null;
    },
    async findPublicById(id) {
      const user = getUser();
      return user?.id === id ? user : null;
    },
  };
}

function createToken(
  options: SignOptions = {},
  secret = authEnv.AUTH_JWT_SECRET,
): string {
  return jwt.sign(
    { perfil: "ALUNO" },
    secret,
    {
      algorithm: "HS256",
      subject: userId,
      issuer: authEnv.AUTH_JWT_ISSUER,
      audience: authEnv.AUTH_JWT_AUDIENCE,
      expiresIn: 60,
      ...options,
    },
  );
}

async function startProtectedApp(
  auth: TokenAuthenticator,
): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
  getProtectedCalls: () => number;
}> {
  const app = express();
  const router = Router();
  let protectedCalls = 0;
  router.get(
    "/protected",
    authenticate(auth),
    authorize("COORDENADOR"),
    (_request, response) => {
      protectedCalls += 1;
      response.json({ id: response.locals.authenticatedUser.id });
    },
  );
  app.use(router);
  app.use(errorHandler);

  const server: Server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    getProtectedCalls: () => protectedCalls,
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

const coordinator: UsuarioAuthState = {
  id: userId,
  email: "coordenador@example.invalid",
  nome: "Coordenação sintética",
  perfil: "COORDENADOR",
  ativo: true,
  trocaSenhaObrigatoria: false,
};

test("token válido usa identidade e perfil atualizados do banco", async () => {
  let currentUser: UsuarioAuthState | null = coordinator;
  const auth = new AuthService(createStore(() => currentUser), authEnv);
  const app = await startProtectedApp(auth);
  const token = createToken();

  try {
    const allowedResponse = await fetch(`${app.baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(allowedResponse.status, 200);
    assert.deepEqual(await allowedResponse.json(), { id: userId });
    assert.equal(app.getProtectedCalls(), 1);

    currentUser = { ...coordinator, perfil: "ALUNO" };
    const deniedResponse = await fetch(`${app.baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(deniedResponse.status, 403);
    assert.equal(
      (await deniedResponse.json()).erro.codigo,
      "PERMISSAO_NEGADA",
    );
    assert.equal(app.getProtectedCalls(), 1);

    currentUser = { ...coordinator, ativo: false };
    const inactiveResponse = await fetch(`${app.baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(inactiveResponse.status, 401);
    assert.equal(inactiveResponse.headers.get("www-authenticate"), "Bearer");
  } finally {
    await app.close();
  }
});

test("ausência ou esquema não Bearer retorna 401 com WWW-Authenticate", async () => {
  const auth = new AuthService(createStore(() => coordinator), authEnv);
  const app = await startProtectedApp(auth);

  try {
    for (const authorization of [undefined, "Basic dXNlcjpwYXNz"]) {
      const response = await fetch(`${app.baseUrl}/protected`, {
        headers: authorization ? { Authorization: authorization } : {},
      });

      assert.equal(response.status, 401);
      assert.equal(response.headers.get("www-authenticate"), "Bearer");
      assert.equal(
        (await response.json()).erro.codigo,
        "AUTENTICACAO_NECESSARIA",
      );
    }
  } finally {
    await app.close();
  }
});

test("token inválido, expirado ou com issuer/audience incorretos retorna 401", async () => {
  const auth = new AuthService(createStore(() => coordinator), authEnv);
  const app = await startProtectedApp(auth);
  const invalidTokens = [
    createToken({}, "another-synthetic-secret-that-is-long-enough"),
    createToken({ expiresIn: -1 }),
    createToken({ issuer: "another-issuer" }),
    createToken({ audience: "another-audience" }),
    jwt.sign(
      { perfil: "COORDENADOR" },
      authEnv.AUTH_JWT_SECRET,
      {
        algorithm: "HS384",
        subject: userId,
        issuer: authEnv.AUTH_JWT_ISSUER,
        audience: authEnv.AUTH_JWT_AUDIENCE,
        expiresIn: 60,
      },
    ),
    jwt.sign(
      { perfil: "COORDENADOR" },
      authEnv.AUTH_JWT_SECRET,
      {
        algorithm: "HS256",
        issuer: authEnv.AUTH_JWT_ISSUER,
        audience: authEnv.AUTH_JWT_AUDIENCE,
        expiresIn: 60,
      },
    ),
  ];

  try {
    for (const token of invalidTokens) {
      const response = await fetch(`${app.baseUrl}/protected`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      assert.equal(response.status, 401);
      assert.equal(response.headers.get("www-authenticate"), "Bearer");
      assert.equal((await response.json()).erro.codigo, "TOKEN_INVALIDO");
    }
  } finally {
    await app.close();
  }
});

test("erro de banco ao recarregar usuário propaga sem virar 401", async () => {
  const databaseError = new Error("Falha sintética de conexão.");
  const users: UsuarioAuthStore = {
    async findAuthRecordByEmail() {
      return null;
    },
    async findAuthRecordById() {
      return null;
    },
    async findAuthStateById() {
      throw databaseError;
    },
    async findPublicById() {
      throw databaseError;
    },
  };
  const token = createToken();

  await assert.rejects(
    resolveAuthenticatedUser(token, users, authEnv),
    (error: unknown) => {
      assert.equal(error, databaseError);
      assert.equal(error instanceof ApiError, false);
      return true;
    },
  );
});
