import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../src/errors/ApiError.js";
import { parsePaginationQuery } from "../src/schemas/pagination.schema.js";
import {
  decodePageCursor,
  encodePageCursor,
} from "../src/utils/pageCursor.js";

test("parâmetros de paginação aplicam padrão, limite máximo e removem filtros alheios", () => {
  assert.deepEqual(parsePaginationQuery({}), { limit: 50 });
  assert.deepEqual(parsePaginationQuery({ limit: "1", other: "ignored" }), {
    limit: 1,
  });
  assert.deepEqual(parsePaginationQuery({ limit: "100" }), { limit: 100 });

  for (const limit of ["0", "101", "1.5", "abc", ["10"]]) {
    assert.throws(
      () => parsePaginationQuery({ limit }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 400 &&
        error.code === "VALIDACAO_ERRO",
    );
  }
});

test("cursor codifica a posição estável e rejeita tokens alterados ou inválidos", () => {
  const expected = {
    sortValue: "2026-02-28",
    publicId: "11111111-1111-4111-8111-111111111111",
  };
  const token = encodePageCursor(expected);

  assert.deepEqual(
    decodePageCursor(token, (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)),
    expected,
  );
  assert.throws(
    () => decodePageCursor("not-base64", () => true),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.throws(
    () => decodePageCursor(token, () => false),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
});
