import assert from "node:assert/strict";
import test from "node:test";
import { checkDatabase } from "../../src/database/health.js";

test("health check executa uma consulta simples", async () => {
  let queried = false;
  const fakeDatabase = {
    async query(sql: string) {
      queried = true;
      assert.equal(sql, "SELECT 1");
      return undefined;
    },
  };

  await checkDatabase(fakeDatabase);
  assert.equal(queried, true);
});

test("health check propaga falha de conexão", async () => {
  const expectedError = new Error("conexão indisponível");
  const fakeDatabase = {
    async query() {
      throw expectedError;
    },
  };

  await assert.rejects(
    checkDatabase(fakeDatabase),
    expectedError,
  );
});
