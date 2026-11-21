import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import { loadEnv } from "../src/config/env.js";

test("usa valores padrão de desenvolvimento", () => {
  assert.deepEqual(loadEnv({}), {
    NODE_ENV: "development",
    PORT: 3000,
  });
});

test("converte uma porta válida", () => {
  assert.equal(loadEnv({ PORT: "4100" }).PORT, 4100);
});

test("rejeita porta fora do intervalo permitido", () => {
  assert.throws(() => loadEnv({ PORT: "70000" }), ZodError);
});

test("rejeita ambiente desconhecido", () => {
  assert.throws(
    () => loadEnv({ NODE_ENV: "staging" }),
    ZodError,
  );
});