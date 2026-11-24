import assert from "node:assert/strict";
import test from "node:test";
import { dateOnlySchema } from "../src/schemas/date.schema.js";
import { filtrosEstatisticaSchema } from "../src/schemas/estatistica.schema.js";
import { criarFeedbackSchema } from "../src/schemas/feedback.schema.js";
import { criarRelatorioSchema } from "../src/schemas/relatorio.schema.js";

const avaliacao = { nota: 4, comentario: "  progresso observado  " };

const relatorioValido = {
  aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  data_relatorio: "2026-02-28",
  data_inicio: "2026-02-01",
  data_fim: "2026-02-28",
  materia: "  Matemática  ",
  titulo: "  Relatório mensal ",
  tipo: "Acompanhamento",
  descricao: "  Acompanhamento do período. ",
  avaliacoes: {
    adaptacao_ambiente: avaliacao,
    ferramentas_auxilio: { nota: 5 },
  },
};

test("dateOnlySchema aceita datas de calendário válidas", () => {
  assert.equal(dateOnlySchema.safeParse("2028-02-29").success, true);
  assert.equal(dateOnlySchema.safeParse("2026-12-31").success, true);
});

test("dateOnlySchema rejeita datas impossíveis e formatos alternativos", () => {
  for (const date of [
    "2026-02-29",
    "2026-02-30",
    "2026-2-01",
    "2026-13-01",
    "0000-01-01",
  ]) {
    assert.equal(dateOnlySchema.safeParse(date).success, false, date);
  }
});

test("relatório normaliza campos opcionais e textos sem aceitar identidade do cliente", () => {
  assert.deepEqual(criarRelatorioSchema.parse(relatorioValido), {
    ...relatorioValido,
    materia: "Matemática",
    titulo: "Relatório mensal",
    descricao: "Acompanhamento do período.",
    observacao: "",
    situacao: "Em andamento",
    avaliacoes: {
      adaptacao_ambiente: {
        nota: 4,
        comentario: "progresso observado",
      },
      ferramentas_auxilio: { nota: 5, comentario: "" },
    },
  });

  assert.equal(
    criarRelatorioSchema.safeParse({
      ...relatorioValido,
      responsavel: "Cliente",
    }).success,
    false,
  );
});

test("relatório converte situação legada e rejeita período, nota e aspectos inválidos", () => {
  assert.equal(
    criarRelatorioSchema.parse({
      ...relatorioValido,
      situacao: "Todas",
    }).situacao,
    "Em andamento",
  );

  assert.equal(
    criarRelatorioSchema.safeParse({
      ...relatorioValido,
      data_fim: "2026-01-31",
    }).success,
    false,
  );
  assert.equal(
    criarRelatorioSchema.safeParse({
      ...relatorioValido,
      avaliacoes: {
        adaptacao_ambiente: { nota: 5.5 },
        ferramentas_auxilio: { nota: 5 },
      },
    }).success,
    false,
  );
  assert.equal(
    criarRelatorioSchema.safeParse({
      ...relatorioValido,
      avaliacoes: {
        adaptacao_ambiente: { nota: 4 },
        aspecto_desconhecido: { nota: 5 },
      },
    }).success,
    false,
  );
  assert.equal(
    criarRelatorioSchema.safeParse({
      ...relatorioValido,
      avaliacoes: {
        adaptacao_ambiente: { nota: 4 },
      },
    }).success,
    false,
  );
});

test("filtros de estatística aceitam somente matéria não vazia e limitada", () => {
  assert.deepEqual(
    filtrosEstatisticaSchema.parse({ materia: " Matemática " }),
    { materia: "Matemática" },
  );
  assert.deepEqual(filtrosEstatisticaSchema.parse({}), {});
  assert.equal(
    filtrosEstatisticaSchema.safeParse({ materia: " " }).success,
    false,
  );
  assert.equal(
    filtrosEstatisticaSchema.safeParse({ materia: "m".repeat(121) }).success,
    false,
  );
  assert.equal(
    filtrosEstatisticaSchema.safeParse({ data_inicio: "2026-01-01" }).success,
    false,
  );
});

test("feedback aceita somente assunto e comentário válidos sem identidade atribuída pelo cliente", () => {
  assert.deepEqual(
    criarFeedbackSchema.parse({
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "  Fluxo claro. ",
    }),
    {
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "Fluxo claro.",
    },
  );

  assert.equal(
    criarFeedbackSchema.safeParse({
      assunto: "Outro assunto",
      avaliacao: 5,
      comentario: "Comentário",
    }).success,
    false,
  );
  assert.equal(
    criarFeedbackSchema.safeParse({
      assunto: "Outro",
      avaliacao: 5.5,
      comentario: "Comentário",
    }).success,
    false,
  );
  assert.equal(
    criarFeedbackSchema.safeParse({
      assunto: "Outro",
      avaliacao: 5,
      comentario: "Comentário",
      usuario_id: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    }).success,
    false,
  );
});
