import assert from "node:assert/strict";
import test from "node:test";
import { ZodError } from "zod";
import { loadEnv } from "../src/config/env.js";

const validDatabaseUrl = "postgresql://localhost:5432/paee_test";
const syntheticAuthSecret = "synthetic-auth-secret-for-tests-only-32";
const baseTestEnv = {
  NODE_ENV: "test",
  PORT: "3000",
  AUTH_JWT_SECRET: syntheticAuthSecret,
};

test("rejeita DATABASE_URL vazia", () => {
  assert.throws(
    () =>
      loadEnv({
        ...baseTestEnv,
        DATABASE_URL: "",
      }),
    ZodError,
  );
});

test("rejeita DATABASE_URL ausente", () => {
  assert.throws(
    () =>
      loadEnv({
        ...baseTestEnv,
      }),
    ZodError,
  );
});

test("rejeita URL que não é PostgreSQL", () => {
  assert.throws(
    () =>
      loadEnv({
        ...baseTestEnv,
        DATABASE_URL: "https://exemplo.invalid",
      }),
    ZodError,
  );
});

test("aceita URL PostgreSQL sintética sem conectar ao banco", () => {
  const env = loadEnv({
    ...baseTestEnv,
    DATABASE_URL: validDatabaseUrl,
  });

  assert.equal(new URL(env.DATABASE_URL).protocol, "postgresql:");
});

test("rejeita segredo JWT ausente, vazio ou curto", () => {
  for (const secret of [undefined, "", "curto"]) {
    assert.throws(
      () =>
        loadEnv({
          ...baseTestEnv,
          DATABASE_URL: validDatabaseUrl,
          AUTH_JWT_SECRET: secret,
        }),
      ZodError,
    );
  }
});

test("identifica segredo JWT ausente na validação", () => {
  assert.throws(
    () =>
      loadEnv({
        ...baseTestEnv,
        DATABASE_URL: validDatabaseUrl,
        AUTH_JWT_SECRET: undefined,
      }),
    (error: unknown) =>
      error instanceof ZodError &&
      error.issues.some((issue) => issue.path[0] === "AUTH_JWT_SECRET"),
  );
});

test("não inclui o valor inválido do segredo na mensagem de erro", () => {
  const invalidSecret = "short-secret-123";

  assert.throws(
    () =>
      loadEnv({
        ...baseTestEnv,
        DATABASE_URL: validDatabaseUrl,
        AUTH_JWT_SECRET: invalidSecret,
      }),
    (error: unknown) =>
      error instanceof ZodError &&
      error.issues.some((issue) => issue.path[0] === "AUTH_JWT_SECRET") &&
      !error.message.includes(invalidSecret),
  );
});

test("aceita configuração JWT sintética e aplica defaults", () => {
  const env = loadEnv({
    ...baseTestEnv,
    DATABASE_URL: validDatabaseUrl,
  });

  assert.equal(env.AUTH_JWT_ISSUER, "paee-api");
  assert.equal(env.AUTH_JWT_AUDIENCE, "paee-client");
  assert.equal(env.AUTH_JWT_EXPIRES_IN_SECONDS, 3_600);
});

test("rejeita expiração JWT fora dos limites ou não inteira", () => {
  for (const expiration of ["59", "86401", "60.5"]) {
    assert.throws(
      () =>
        loadEnv({
          ...baseTestEnv,
          DATABASE_URL: validDatabaseUrl,
          AUTH_JWT_EXPIRES_IN_SECONDS: expiration,
        }),
      ZodError,
    );
  }
});
