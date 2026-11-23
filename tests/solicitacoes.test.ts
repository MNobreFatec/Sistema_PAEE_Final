import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import {
  STATUS_SOLICITACAO,
  TRANSICOES_SOLICITACAO,
  type StatusSolicitacao,
} from "../src/models/Solicitacao.js";
import {
  SolicitacaoRepository,
  type SolicitacaoDatabasePool,
} from "../src/repositories/solicitacao.repository.js";
import {
  alterarStatusSolicitacaoSchema,
  criarSolicitacaoSchema,
} from "../src/schemas/solicitacao.schema.js";
import { SolicitacaoService } from "../src/services/solicitacao.service.js";

type QueryHandler = (
  queryText: string,
  values?: unknown[],
) => QueryResultRow[] | Promise<QueryResultRow[]>;

function createSolicitacaoPool(
  onPoolQuery: QueryHandler,
  onClientQuery: QueryHandler,
  onRelease?: () => void,
): SolicitacaoDatabasePool {
  const client = {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      return { rows: (await onClientQuery(queryText, values)) as Row[] };
    },
    release() {
      onRelease?.();
    },
  };

  return {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      return { rows: (await onPoolQuery(queryText, values)) as Row[] };
    },
    async connect() {
      return client;
    },
  };
}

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

test("repositório resolve o aluno pela identidade pública ativa e categoria vigente", async () => {
  const publicId = "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456";
  const queryUuid = "d9428888-122b-4f4a-9b2d-3e6f4a123456";
  let queryValues: unknown[] | undefined;
  let queryText = "";
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async (text, values) => {
        queryText = text;
        queryValues = values;
        return [
          {
            aluno_id: "17",
            categoria_id: "3",
            matricula: "PAEE-017",
            usuario_id: "29",
          },
        ];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  const aluno = await repository.findAlunoSolicitante(publicId);

  assert.deepEqual(aluno, {
    alunoId: "17",
    categoriaId: "3",
    matricula: "PAEE-017",
    usuarioId: "29",
  });
  assert.deepEqual(queryValues, [queryUuid]);
  assert.match(queryText, /u\.public_id = \$1::uuid/);
  assert.match(queryText, /u\.ativo = TRUE/);
  assert.match(queryText, /tu\.codigo = 'ALUNO'/);
  assert.match(queryText, /c\.ativo = TRUE/);
});

test("repositório não consulta perfil com identificador público inválido", async () => {
  let queryCount = 0;
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        queryCount += 1;
        return [];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  assert.equal(await repository.findAlunoSolicitante("29"), null);
  assert.equal(queryCount, 0);
});

test("repositório cria solicitação e formulário na mesma transação", async () => {
  const statements: string[] = [];
  const parameters: unknown[][] = [];
  let released = false;
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText, values) => {
        statements.push(queryText);
        parameters.push(values ?? []);
        if (queryText.startsWith("INSERT INTO public.solicitacoes")) {
          return [
            {
              id_interno: "71",
              public_id: "11111111-1111-4111-8111-111111111111",
              criado_em: new Date("2026-11-23T12:00:00.000Z"),
            },
          ];
        }
        if (queryText.startsWith("INSERT INTO public.formularios")) {
          return [
            { public_id: "22222222-2222-4222-8222-222222222222" },
          ];
        }
        return [];
      },
      () => {
        released = true;
      },
    ),
  );

  const created = await repository.createSolicitacaoWithInitialForm({
    alunoId: "17",
    criadoPor: "29",
    categoriaId: "3",
    motivo: "Apoio nas atividades",
  });

  assert.deepEqual(created, {
    id: "sol_11111111-1111-4111-8111-111111111111",
    formularioId: "frm_22222222-2222-4222-8222-222222222222",
    status: "ABERTA",
    criadoEm: "2026-11-23T12:00:00.000Z",
  });
  assert.equal(statements[0], "BEGIN");
  assert.match(statements[1] ?? "", /INSERT INTO public\.solicitacoes/);
  assert.match(statements[2] ?? "", /INSERT INTO public\.formularios/);
  assert.equal(statements[3], "COMMIT");
  assert.deepEqual(parameters[1], ["17", "29", "3", "Apoio nas atividades"]);
  assert.deepEqual(parameters[2], ["71"]);
  assert.equal(released, true);
});

test("falha ao criar o formulário reverte a solicitação e propaga o erro original", async () => {
  const statements: string[] = [];
  const insertFormError = new Error("Falha controlada ao criar formulário.");
  let released = false;
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText) => {
        statements.push(queryText);
        if (queryText.startsWith("INSERT INTO public.solicitacoes")) {
          return [
            {
              id_interno: "71",
              public_id: "11111111-1111-4111-8111-111111111111",
              criado_em: new Date("2026-11-23T12:00:00.000Z"),
            },
          ];
        }
        if (queryText.startsWith("INSERT INTO public.formularios")) {
          throw insertFormError;
        }
        return [];
      },
      () => {
        released = true;
      },
    ),
  );

  await assert.rejects(
    repository.createSolicitacaoWithInitialForm({
      alunoId: "17",
      criadoPor: "29",
      categoriaId: "3",
      motivo: "Apoio nas atividades",
    }),
    (error) => error === insertFormError,
  );
  assert.equal(statements[0], "BEGIN");
  assert.match(statements[1] ?? "", /INSERT INTO public\.solicitacoes/);
  assert.match(statements[2] ?? "", /INSERT INTO public\.formularios/);
  assert.equal(statements[3], "ROLLBACK");
  assert.equal(released, true);
});

test("serviço deriva aluno, criador e categoria do perfil autenticado", async () => {
  const findCalls: string[] = [];
  const createCalls: Array<{
    alunoId: string;
    criadoPor: string;
    categoriaId: string;
    motivo: string;
  }> = [];
  const service = new SolicitacaoService({
    async findAlunoSolicitante(usuarioId) {
      findCalls.push(usuarioId);
      return {
        alunoId: "17",
        categoriaId: "3",
        matricula: "PAEE-017",
        usuarioId: "29",
      };
    },
    async createSolicitacaoWithInitialForm(input) {
      createCalls.push(input);
      return {
        id: "sol_11111111-1111-4111-8111-111111111111",
        formularioId: "frm_22222222-2222-4222-8222-222222222222",
        status: "ABERTA",
        criadoEm: "2026-11-23T12:00:00.000Z",
      };
    },
  });

  const result = await service.criar(
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    { motivo: "Apoio nas atividades" },
  );

  assert.deepEqual(findCalls, ["usr_d9428888-122b-4f4a-9b2d-3e6f4a123456"]);
  assert.deepEqual(createCalls, [
    {
      alunoId: "17",
      criadoPor: "29",
      categoriaId: "3",
      motivo: "Apoio nas atividades",
    },
  ]);
  assert.equal(result.formularioId, "frm_22222222-2222-4222-8222-222222222222");
});

test("serviço rejeita usuário sem perfil de aluno pronto para solicitar", async () => {
  let createCalled = false;
  const service = new SolicitacaoService({
    async findAlunoSolicitante() {
      return null;
    },
    async createSolicitacaoWithInitialForm() {
      createCalled = true;
      throw new Error("Não deveria tentar persistir sem perfil.");
    },
  });

  await assert.rejects(
    service.criar("usr_d9428888-122b-4f4a-9b2d-3e6f4a123456", {
      motivo: "Apoio nas atividades",
    }),
    (error: unknown) =>
      error instanceof Error &&
      "statusCode" in error &&
      error.statusCode === 409,
  );
  assert.equal(createCalled, false);
});
