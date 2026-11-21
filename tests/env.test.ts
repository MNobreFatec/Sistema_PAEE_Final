import assert from "node:assert/strict";
import test from "node:test";
import { ZodError } from "zod";
import { loadEnv } from "../src/config/env.js";

test("rejeita DATABASE_URL vazia", () => {
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "test",
        PORT: "3000",
        DATABASE_URL: "",
      }),
    ZodError,
  );
});

test("rejeita DATABASE_URL ausente", () => {
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "test",
        PORT: "3000",
      }),
    ZodError,
  );
});

test("rejeita URL que não é PostgreSQL", () => {
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "test",
        PORT: "3000",
        DATABASE_URL: "https://exemplo.invalid",
      }),
    ZodError,
  );
});

test("aceita URL PostgreSQL sintética sem conectar ao banco", () => {
  const env = loadEnv({
    NODE_ENV: "test",
    PORT: "3000",
    DATABASE_URL: "postgresql://localhost:5432/paee_test",
  });

  assert.equal(new URL(env.DATABASE_URL).protocol, "postgresql:");
});
