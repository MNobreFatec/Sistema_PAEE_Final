import assert from "node:assert/strict";
import test from "node:test";
import { criarDesignacaoSchema } from "../src/schemas/designacao.schema.js";

const basePayload = {
  aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  assistente_id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  data_inicio: "2026-02-01",
  data_fim: "2026-06-30",
};

test("designação aceita período civil válido e data final inclusiva", () => {
  assert.deepEqual(criarDesignacaoSchema.parse(basePayload), basePayload);
  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      data_inicio: "2028-02-29",
      data_fim: "2028-02-29",
    }).success,
    true,
  );
  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      data_fim: basePayload.data_inicio,
    }).success,
    true,
  );
});

test("designação aceita período aberto com data_fim omitida ou nula", () => {
  assert.equal(
    criarDesignacaoSchema.safeParse({
      aluno_id: basePayload.aluno_id,
      assistente_id: basePayload.assistente_id,
      data_inicio: basePayload.data_inicio,
    }).success,
    true,
  );
  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      data_fim: null,
    }).success,
    true,
  );
});

test("designação rejeita datas impossíveis, formato inválido e período invertido", () => {
  for (const date of [
    "2026-02-29",
    "2026-02-30",
    "2026-2-01",
    "2026-13-01",
    "0000-01-01",
  ]) {
    assert.equal(
      criarDesignacaoSchema.safeParse({
        ...basePayload,
        data_inicio: date,
      }).success,
      false,
      date,
    );
  }

  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      data_fim: "2026-01-31",
    }).success,
    false,
  );
});

test("designação exige IDs públicos do tipo correto e rejeita campos extras", () => {
  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      aluno_id: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    }).success,
    false,
  );
  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      assistente_id: "alu_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    }).success,
    false,
  );
  assert.equal(
    criarDesignacaoSchema.safeParse({
      ...basePayload,
      criado_por: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    }).success,
    false,
  );
});
