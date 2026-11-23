import assert from "node:assert/strict";
import test from "node:test";
import {
  STATUS_SOLICITACAO,
  TRANSICOES_SOLICITACAO,
  type StatusSolicitacao,
} from "../src/models/Solicitacao.js";
import {
  alterarStatusSolicitacaoSchema,
  criarSolicitacaoSchema,
} from "../src/schemas/solicitacao.schema.js";

test("solicitação aceita motivo válido e rejeita payload de identidade ou estado", () => {
  assert.deepEqual(criarSolicitacaoSchema.parse({ motivo: "Apoio nas atividades" }), {
    motivo: "Apoio nas atividades",
  });
  assert.equal(criarSolicitacaoSchema.safeParse({ motivo: "   abc " }).success, false);
  assert.equal(
    criarSolicitacaoSchema.safeParse({
      motivo: "Apoio nas atividades",
      aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      status: "APROVADA",
    }).success,
    false,
  );
});

test("payload de status aceita apenas o campo status e códigos conhecidos", () => {
  assert.equal(
    alterarStatusSolicitacaoSchema.safeParse({ status: "EM_ANALISE" }).success,
    true,
  );
  assert.equal(
    alterarStatusSolicitacaoSchema.safeParse({ status: "DESCONHECIDO" }).success,
    false,
  );
  assert.equal(
    alterarStatusSolicitacaoSchema.safeParse({
      status: "EM_ANALISE",
      criado_por: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    }).success,
    false,
  );
});

test("máquina de estados define todas as situações e somente transições permitidas", () => {
  assert.equal(Object.keys(TRANSICOES_SOLICITACAO).length, STATUS_SOLICITACAO.length);

  const expected: Record<StatusSolicitacao, readonly StatusSolicitacao[]> = {
    ABERTA: ["EM_ANALISE", "INDEFERIDA"],
    EM_ANALISE: ["EM_PREENCHIMENTO", "INDEFERIDA"],
    EM_PREENCHIMENTO: ["AGUARDANDO_ASSINATURAS", "EM_ANALISE"],
    AGUARDANDO_ASSINATURAS: ["APROVADA", "EM_PREENCHIMENTO"],
    APROVADA: ["CONCLUIDA"],
    CONCLUIDA: [],
    INDEFERIDA: [],
  };

  for (const current of STATUS_SOLICITACAO) {
    assert.deepEqual(TRANSICOES_SOLICITACAO[current], expected[current]);
    for (const next of STATUS_SOLICITACAO) {
      assert.equal(
        TRANSICOES_SOLICITACAO[current].includes(next),
        expected[current].includes(next),
        `${current} -> ${next}`,
      );
    }
  }
});
