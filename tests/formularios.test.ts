import assert from "node:assert/strict";
import test from "node:test";
import {
  CATEGORIAS_DEFICIENCIA,
  ASPECTOS_AVALIACAO_POR_CATEGORIA,
  STATUS_FORMULARIO,
  TRANSICOES_FORMULARIO,
  isStatusFormulario,
  isTransicaoFormularioValida,
  type StatusFormulario,
} from "../src/models/Formulario.js";
import {
  conteudoAvaliacaoAspectoSchema,
  secaoFormularioSchema,
  secaoFormularioSchemaPorCategoria,
} from "../src/schemas/formulario.schema.js";
import { assinarFormularioSchema } from "../src/schemas/assinatura.schema.js";

const conteudoValido = {
  nota: 4,
  comentario: "Texto livre sobre o aspecto avaliado.",
};

test("estados do formulário correspondem à máquina e às transições aprovadas", () => {
  assert.deepEqual(STATUS_FORMULARIO, [
    "RASCUNHO",
    "EM_PREENCHIMENTO",
    "AGUARDANDO_ASSINATURAS",
    "APROVADO",
  ]);
  assert.equal(Object.keys(TRANSICOES_FORMULARIO).length, STATUS_FORMULARIO.length);
  assert.equal(isStatusFormulario("AGUARDANDO_ASSINATURAS"), true);
  assert.equal(isStatusFormulario("AGUARDANDO_APROVACAO"), false);

  const expected: Record<StatusFormulario, readonly StatusFormulario[]> = {
    RASCUNHO: ["EM_PREENCHIMENTO"],
    EM_PREENCHIMENTO: ["AGUARDANDO_ASSINATURAS"],
    AGUARDANDO_ASSINATURAS: ["EM_PREENCHIMENTO", "APROVADO"],
    APROVADO: [],
  };

  for (const current of STATUS_FORMULARIO) {
    assert.deepEqual(TRANSICOES_FORMULARIO[current], expected[current]);
    for (const next of STATUS_FORMULARIO) {
      assert.equal(
        isTransicaoFormularioValida(current, next),
        expected[current].includes(next),
        `${current} -> ${next}`,
      );
    }
  }
});

test("schema por categoria aceita somente os aspectos correspondentes", () => {
  for (const category of CATEGORIAS_DEFICIENCIA) {
    const aspects = ASPECTOS_AVALIACAO_POR_CATEGORIA[category];
    const schema = secaoFormularioSchemaPorCategoria[category];

    for (const aspect of aspects) {
      assert.equal(
        schema.safeParse({ nome: aspect, conteudo: conteudoValido }).success,
        true,
        `${category}: ${aspect}`,
      );
    }

    const disallowedAspect =
      Object.values(ASPECTOS_AVALIACAO_POR_CATEGORIA)
        .flat()
        .find((aspect) => !aspects.includes(aspect));
    if (disallowedAspect) {
      assert.equal(
        schema.safeParse({
          nome: disallowedAspect,
          conteudo: conteudoValido,
        }).success,
        false,
        `${category}: ${disallowedAspect}`,
      );
    }
  }
});

test("conteúdo da avaliação exige nota de 1 a 5 e comentário textual limitado", () => {
  assert.equal(
    conteudoAvaliacaoAspectoSchema.safeParse({
      nota: 1,
      comentario: "",
    }).success,
    true,
  );
  assert.equal(
    conteudoAvaliacaoAspectoSchema.safeParse({
      nota: 5,
      comentario: "x".repeat(2000),
    }).success,
    true,
  );
  assert.equal(
    conteudoAvaliacaoAspectoSchema.safeParse({ nota: 3 }).success,
    false,
  );

  for (const nota of [0, 6, 2.5, true]) {
    assert.equal(
      conteudoAvaliacaoAspectoSchema.safeParse({ nota, comentario: "" }).success,
      false,
      `nota inválida: ${String(nota)}`,
    );
  }

  assert.equal(
    conteudoAvaliacaoAspectoSchema.safeParse({
      nota: 3,
      comentario: "x".repeat(2001),
    }).success,
    false,
  );
  assert.equal(
    conteudoAvaliacaoAspectoSchema.safeParse({
      nota: 3,
      comentario: "",
      storagePath: "uploads/private.pdf",
    }).success,
    false,
  );
});

test("schema da seção rejeita campos de identidade e metadados não aprovados", () => {
  assert.equal(
    secaoFormularioSchema.safeParse({
      nome: "adaptacao_ambiente",
      conteudo: conteudoValido,
      status: "APROVADO",
      atualizadoPor: "usr_injetado",
    }).success,
    false,
  );
});

test("payload de assinatura não aceita identidade, papel ou horário do cliente", () => {
  assert.deepEqual(assinarFormularioSchema.parse({}), {});
  assert.equal(
    assinarFormularioSchema.safeParse({
      usuarioId: "usr_injetado",
      papel: "COORDENADOR",
      assinadoEm: "2026-01-01T00:00:00Z",
    }).success,
    false,
  );
});
