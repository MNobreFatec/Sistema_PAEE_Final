import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import { ApiError } from "../src/errors/ApiError.js";
import {
  EstatisticaRepository,
  type EstatisticaQueryExecutor,
  type EstatisticaStore,
} from "../src/repositories/estatistica.repository.js";
import { EstatisticaService } from "../src/services/estatistica.service.js";

const coordinator = {
  id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  perfil: "COORDENADOR" as const,
};
const assistant = {
  id: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  perfil: "ASSISTENTE" as const,
};
const studentId = "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function createExecutor(
  handler: (
    queryText: string,
    values?: unknown[],
  ) => QueryResultRow[] | Promise<QueryResultRow[]>,
): { executor: EstatisticaQueryExecutor; calls: Array<{ text: string; values?: unknown[] }> } {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const executor: EstatisticaQueryExecutor = {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      calls.push(
        values === undefined ? { text: queryText } : { text: queryText, values },
      );
      return { rows: (await handler(queryText, values)) as Row[] };
    },
  };

  return { executor, calls };
}

test("repositório agrega notas válidas sem multiplicar relatórios e aplica filtro parametrizado", async () => {
  const { executor, calls } = createExecutor((queryText) => {
    if (queryText.includes("SELECT materias.materia")) {
      return [{ materia: "Matemática" }];
    }
    if (queryText.includes("WITH filtered_reports AS")) {
      return [
        {
          mes: "2026-02",
          quantidade_relatorios: 2,
          media: "4.25",
          medias_aspectos: {
            integracao_ambiente: 4.5,
            socializacao: 4,
          },
        },
      ];
    }

    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new EstatisticaRepository(executor);

  const result = await repository.listGeneral("matemática");

  assert.deepEqual(result, {
    materias: ["Matemática"],
    estatisticasMensais: [
      {
        mes: "2026-02",
        quantidadeRelatorios: 2,
        media: 4.25,
        mediasAspectos: {
          integracao_ambiente: 4.5,
          socializacao: 4,
        },
      },
    ],
  });
  const aggregateCall = calls.find(({ text }) =>
    text.includes("WITH filtered_reports AS"),
  );
  assert.deepEqual(aggregateCall?.values, [null, "matemática"]);
  assert.match(
    aggregateCall?.text ?? "",
    /monthly_reports AS \([\s\S]*?COUNT\(\*\)::integer AS quantidade_relatorios[\s\S]*?FROM filtered_reports/,
  );
  assert.match(
    aggregateCall?.text ?? "",
    /JOIN monthly_reports AS reports USING \(mes_inicio\)/,
  );
  assert.match(
    aggregateCall?.text ?? "",
    /ROUND\(AVG\(nota\)::numeric, 2\) AS media[\s\S]*?FROM valid_scores/,
  );
  assert.match(
    aggregateCall?.text ?? "",
    /aspecto\.id_categoria = filtered\.id_categoria_snapshot/,
  );
  assert.match(
    aggregateCall?.text ?? "",
    /lower\(relatorio\.materia\) = lower\(\$2::text\)/,
  );
});

test("repositório resolve ID público do aluno e limita matérias, aspectos e médias ao seu histórico", async () => {
  const { executor, calls } = createExecutor((queryText) => {
    if (queryText.includes("FROM public.alunos AS aluno")) {
      return [
        {
          id: "17",
          public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          matricula: "PAEE-017",
          nome: "Aluno de teste",
          categoria_funcional: "AUTISMO",
        },
      ];
    }
    if (queryText.includes("SELECT materias.materia")) {
      return [{ materia: "Matemática" }];
    }
    if (queryText.includes("WITH filtered_reports AS")) {
      return [
        {
          mes: "2026-02",
          quantidade_relatorios: 1,
          media: "4.50",
          medias_aspectos: { socializacao: 4.5 },
        },
      ];
    }
    if (queryText.includes("SELECT DISTINCT ON (aspecto.codigo)")) {
      return [{ codigo: "socializacao", nome: "Socialização" }];
    }

    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new EstatisticaRepository(executor);

  const result = await repository.listForStudent(studentId, "Matemática");

  assert.deepEqual(result.aluno, {
    id: studentId,
    matricula: "PAEE-017",
    nome: "Aluno de teste",
    categoriaFuncional: "AUTISMO",
  });
  assert.deepEqual(result.materias, ["Matemática"]);
  assert.deepEqual(result.aspectos, [
    { codigo: "socializacao", nome: "Socialização" },
  ]);
  assert.equal(result.estatisticasMensais[0]?.quantidadeRelatorios, 1);
  assert.deepEqual(
    calls.find(({ text }) => text.includes("WITH filtered_reports AS"))?.values,
    ["17", "Matemática"],
  );
  assert.deepEqual(
    calls.find(({ text }) => text.includes("SELECT DISTINCT ON"))?.values,
    ["17"],
  );
});

test("repositório oculta aluno inexistente e rejeita identificador público inválido", async () => {
  let queries = 0;
  const { executor } = createExecutor((queryText) => {
    queries += 1;
    if (queryText.includes("FROM public.alunos AS aluno")) {
      return [];
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new EstatisticaRepository(executor);

  await assert.rejects(
    repository.listForStudent("alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 404 &&
      error.code === "ALUNO_NAO_ENCONTRADO",
  );
  assert.equal(queries, 1);

  await assert.rejects(
    repository.listForStudent("17"),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 404 &&
      error.code === "ALUNO_NAO_ENCONTRADO",
  );
  assert.equal(queries, 1);
});

test("serviço restringe estatísticas à coordenação e valida filtros", async () => {
  let generalCalls = 0;
  let requestedSubject: string | undefined;
  const store: EstatisticaStore = {
    async listGeneral(materia) {
      generalCalls += 1;
      requestedSubject = materia;
      return { materias: [], estatisticasMensais: [] };
    },
    async listForStudent() {
      return {
        aluno: {
          id: studentId,
          matricula: "PAEE-017",
          nome: "Aluno de teste",
          categoriaFuncional: "AUTISMO",
        },
        materias: [],
        aspectos: [],
        estatisticasMensais: [],
      };
    },
  };
  const service = new EstatisticaService(store);

  await service.consultarGeral(coordinator, { materia: " Matemática " });
  assert.equal(generalCalls, 1);
  assert.equal(requestedSubject, "Matemática");

  await assert.rejects(
    service.consultarGeral(assistant, {}),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  await assert.rejects(
    service.consultarGeral(coordinator, { data_inicio: "2026-01-01" }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(generalCalls, 1);
});
