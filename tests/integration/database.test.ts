import assert from "node:assert/strict";
import test from "node:test";
import { loadEnv } from "../../src/config/env.js";
import { createDatabasePool } from "../../src/database/pool.js";

test("conecta ao Supabase de desenvolvimento", async (context) => {
  if (process.env.RUN_DATABASE_INTEGRATION_TESTS !== "1") {
    context.skip("Ative explicitamente para um banco de desenvolvimento isolado.");
    return;
  }

  const env = loadEnv();
  const pool = createDatabasePool({
    connectionString: env.DATABASE_URL,
  });

  try {
    const result = await pool.query<{ result: number }>(
      "SELECT 1 AS result",
    );
    assert.equal(result.rows[0]?.result, 1);
  } finally {
    await pool.end();
  }
});
