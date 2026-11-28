import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import {
  STATUS_SOLICITACAO,
  TRANSICOES_SOLICITACAO,
  type StatusSolicitacao,
} from "../src/models/Solicitacao.js";
import { ApiError } from "../src/errors/ApiError.js";
import {
  SolicitacaoRepository,
  type SolicitacaoDatabasePool,
} from "../src/repositories/solicitacao.repository.js";
import {
  alterarStatusSolicitacaoSchema,
  classificarSolicitacaoSchema,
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

function unusedConsultaMethods() {
  return {
    async findAlunoSolicitante() {
      return null;
    },
    async createSolicitacaoWithInitialForm() {
      throw new Error("Criação de solicitação não esperada neste teste.");
    },
    async listForUser() {
      return [];
    },
    async findById() {
      return null;
    },
    async listStudentHistory() {
      return null;
    },
    async findStatusForUser() {
      return null;
    },
    async changeStatus() {
      throw new Error("Atualização de status não esperada neste teste.");
    },
    async classify() {
      throw new Error("Classificação não esperada neste teste.");
    },
  };
}

test("solicitação aceita motivo válido e rejeita payload de identidade ou estado", () => {
  assert.deepEqual(criarSolicitacaoSchema.parse({ motivo: "Apoio nas atividades" }), {
    tipo: "SOLICITACAO_PAEE",
    motivo: "Apoio nas atividades",
  });

  test("classificação exige descrição livre e categoria funcional conhecida", () => {
    assert.equal(
      classificarSolicitacaoSchema.safeParse({
        deficiencia: "Transtorno do espectro autista - nível 1",
        categoria_deficiencia: "AUTISMO",
      }).success,
      true,
    );
    assert.equal(
      classificarSolicitacaoSchema.safeParse({
        deficiencia: "  ",
        categoria_deficiencia: "AUTISMO",
      }).success,
      false,
    );
    assert.equal(
      classificarSolicitacaoSchema.safeParse({
        deficiencia: "Descrição livre",
        categoria_deficiencia: "OUTRA",
      }).success,
      false,
    );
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

test("serviço permite classificar somente pela coordenação", async () => {
  const calls: unknown[][] = [];
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
    async classify(...args) {
      calls.push(args);
      return {
        id: "sol_11111111-1111-4111-8111-111111111111",
        deficiencia: "Deficiência e nível em texto livre",
        categoriaDeficiencia: "AUTISMO",
      };
    },
  });
  const input = {
    deficiencia: "Deficiência e nível em texto livre",
    categoria_deficiencia: "AUTISMO" as const,
  };
  const coordinator = {
    id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    perfil: "COORDENADOR" as const,
  };

  assert.deepEqual(
    await service.classificar(
      "sol_11111111-1111-4111-8111-111111111111",
      input,
      coordinator,
    ),
    {
      id: "sol_11111111-1111-4111-8111-111111111111",
      deficiencia: input.deficiencia,
      categoriaDeficiencia: "AUTISMO",
    },
  );
  await assert.rejects(
    service.classificar(
      "sol_11111111-1111-4111-8111-111111111111",
      input,
      { id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456", perfil: "ALUNO" },
    ),
    (error) => error instanceof ApiError && error.statusCode === 403,
  );
  assert.equal(calls.length, 1);
});

test("repositório grava a descrição livre e categoria funcional na mesma transação", async () => {
  const statements: string[] = [];
  const parameters: unknown[][] = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText, values) => {
        statements.push(queryText);
        parameters.push(values ?? []);
        if (queryText.includes("FOR UPDATE OF s, aluno")) {
          return [{
            id_interno: "71",
            public_id: "11111111-1111-4111-8111-111111111111",
            status: "EM_ANALISE",
            aluno_id_interno: "17",
          }];
        }
        if (queryText.includes("FROM public.usuarios AS u")) {
          return [{ id: "29", perfil: "COORDENADOR" }];
        }
        if (queryText.includes("FROM public.categorias_deficiencia")) {
          return [{ id: "3" }];
        }
        if (queryText.startsWith("UPDATE public.solicitacoes")) {
          return [{ id_solicitacao: "71" }];
        }
        return [];
      },
    ),
  );
  const description = "Transtorno do espectro autista - nível 1";

  const result = await repository.classify(
    "sol_11111111-1111-4111-8111-111111111111",
    description,
    "AUTISMO",
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
  );

  assert.deepEqual(result, {
    id: "sol_11111111-1111-4111-8111-111111111111",
    deficiencia: description,
    categoriaDeficiencia: "AUTISMO",
  });
  assert.equal(statements[0], "BEGIN");
  assert.ok(statements.some((statement) => statement.startsWith("UPDATE public.alunos")));
  assert.ok(statements.some((statement) => statement.startsWith("UPDATE public.solicitacoes")));
  const auditIndex = statements.findIndex((statement) =>
    statement.startsWith("INSERT INTO public.auditoria"),
  );
  const auditDetails = JSON.parse(String(parameters[auditIndex]?.[3]));
  assert.deepEqual(auditDetails.campos, ["deficiencia", "categoria_deficiencia"]);
  assert.equal(JSON.stringify(auditDetails).includes(description), false);
  assert.equal(statements.at(-1), "COMMIT");
});

test("repositório impede iniciar formulário enquanto a classificação estiver pendente", async () => {
  const statements: string[] = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText) => {
        statements.push(queryText);
        if (queryText.includes("FOR UPDATE OF s, f")) {
          return [{
            id_interno: "71",
            public_id: "11111111-1111-4111-8111-111111111111",
            status: "EM_ANALISE",
            formulario_id_interno: "81",
            formulario_status: "RASCUNHO",
            id_categoria_snapshot: null,
            deficiencia: null,
          }];
        }
        return [];
      },
    ),
  );

  await assert.rejects(
    repository.changeStatus(
      "sol_11111111-1111-4111-8111-111111111111",
      "EM_ANALISE",
      "EM_PREENCHIMENTO",
      "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    ),
    (error) =>
      error instanceof ApiError && error.code === "CLASSIFICACAO_PENDENTE",
  );
  assert.equal(statements[0], "BEGIN");
  assert.equal(statements.at(-1), "ROLLBACK");
  assert.equal(
    statements.some((statement) => statement.includes("INSERT INTO public.auditoria")),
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
    EM_PREENCHIMENTO: [],
    AGUARDANDO_ASSINATURAS: ["DEFERIDA"],
    APROVADA: ["CONCLUIDA"],
    CONCLUIDA: [],
    DEFERIDA: [],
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

test("repositório filtra listagem do aluno no SQL e projeta IDs públicos", async () => {
  const queries: Array<{ text: string; values: unknown[] | undefined }> = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async (text, values) => {
        queries.push({ text, values });
        return [
          {
            solicitacao_public_id: "11111111-1111-4111-8111-111111111111",
            aluno_public_id: "22222222-2222-4222-8222-222222222222",
            aluno_nome: "Aluno de teste",
            matricula: "PAEE-017",
            categoria_funcional: "AUTISMO",
            motivo: "Apoio nas atividades",
            status: "ABERTA",
            criado_em: new Date("2026-11-23T12:00:00.000Z"),
            atualizado_em: new Date("2026-11-23T12:00:00.000Z"),
          },
        ];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  const results = await repository.listForUser(
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    "ALUNO",
  );

  assert.deepEqual(results, [
    {
      id: "sol_11111111-1111-4111-8111-111111111111",
      alunoId: "alu_22222222-2222-4222-8222-222222222222",
      alunoNome: "Aluno de teste",
      matricula: "PAEE-017",
      categoriaFuncional: "AUTISMO",
      motivo: "Apoio nas atividades",
      status: "ABERTA",
      criadoEm: "2026-11-23T12:00:00.000Z",
      atualizadoEm: "2026-11-23T12:00:00.000Z",
    },
  ]);
  assert.match(queries[0]?.text ?? "", /u\.public_id = \$1::uuid/);
  assert.deepEqual(queries[0]?.values, [
    "d9428888-122b-4f4a-9b2d-3e6f4a123456",
  ]);
});

test("repositório rejeita perfis sem escopo de consulta", async () => {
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

  await assert.rejects(
    repository.listForUser(
      "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
      "ASSISTENTE",
    ),
    (error) => error instanceof ApiError && error.statusCode === 403,
  );
  assert.equal(queryCount, 0);
});

test("repositório consulta detalhe do aluno com escopo aplicado no SQL", async () => {
  let queryText = "";
  let queryValues: unknown[] | undefined;
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async (text, values) => {
        queryText = text;
        queryValues = values;
        return [
          {
            solicitacao_public_id: "11111111-1111-4111-8111-111111111111",
            aluno_public_id: "22222222-2222-4222-8222-222222222222",
            aluno_nome: "Aluno de teste",
            matricula: "PAEE-017",
            categoria_funcional: "AUTISMO",
            motivo: "Apoio nas atividades",
            status: "ABERTA",
            criado_em: new Date("2026-11-23T12:00:00.000Z"),
            atualizado_em: new Date("2026-11-23T12:00:00.000Z"),
            formulario_public_id: "33333333-3333-4333-8333-333333333333",
          },
        ];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  const detail = await repository.findById(
    "sol_11111111-1111-4111-8111-111111111111",
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    "ALUNO",
  );

  assert.equal(detail?.formularioId, "frm_33333333-3333-4333-8333-333333333333");
  assert.match(queryText, /s\.public_id = \$1::uuid/);
  assert.match(queryText, /u\.public_id = \$2::uuid/);
  assert.deepEqual(queryValues, [
    "11111111-1111-4111-8111-111111111111",
    "d9428888-122b-4f4a-9b2d-3e6f4a123456",
  ]);
});

test("histórico existente sem solicitações retorna lista vazia", async () => {
  let queryCount = 0;
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        queryCount += 1;
        return queryCount === 1 ? [{ existe: 1 }] : [];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  assert.deepEqual(
    await repository.listStudentHistory(
      "alu_22222222-2222-4222-8222-222222222222",
    ),
    [],
  );
  assert.equal(queryCount, 2);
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
    categoriaId: null,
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
  assert.deepEqual(parameters[1], ["17", "29", null, "Apoio nas atividades"]);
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
      categoriaId: null,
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
    categoriaId: string | null;
    motivo: string;
  }> = [];
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
    async findAlunoSolicitante(usuarioId) {
      findCalls.push(usuarioId);
      return {
        alunoId: "17",
        categoriaId: null,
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
      categoriaId: null,
      motivo: "Apoio nas atividades",
    },
  ]);
  assert.equal(result.formularioId, "frm_22222222-2222-4222-8222-222222222222");
});

test("serviço rejeita usuário sem perfil de aluno pronto para solicitar", async () => {
  let createCalled = false;
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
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

test("serviço permite listar apenas para aluno e coordenação", async () => {
  const calls: Array<[string, string]> = [];
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
    async listForUser(usuarioId, perfil) {
      calls.push([usuarioId, perfil]);
      return [];
    },
  });

  assert.deepEqual(
    await service.listar({
      id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
      perfil: "ALUNO",
    }),
    [],
  );
  await assert.rejects(
    service.listar({
      id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
      perfil: "ASSISTENTE",
    }),
    (error) => error instanceof ApiError && error.statusCode === 403,
  );
  assert.deepEqual(calls, [
    ["usr_d9428888-122b-4f4a-9b2d-3e6f4a123456", "ALUNO"],
  ]);
});

test("serviço oculta solicitação fora do escopo e restringe histórico à coordenação", async () => {
  let historyCalled = false;
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
    async findById() {
      return null;
    },
    async listStudentHistory() {
      historyCalled = true;
      return [];
    },
  });

  await assert.rejects(
    service.obter("sol_11111111-1111-4111-8111-111111111111", {
      id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
      perfil: "ALUNO",
    }),
    (error) => error instanceof ApiError && error.statusCode === 404,
  );
  await assert.rejects(
    service.listarHistorico("alu_11111111-1111-4111-8111-111111111111", {
      id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
      perfil: "ALUNO",
    }),
    (error) => error instanceof ApiError && error.statusCode === 403,
  );
  assert.equal(historyCalled, false);
});

test("serviço verifica transição manual e rejeita estados controlados por assinatura", async () => {
  const changes: unknown[][] = [];
  let status: StatusSolicitacao = "ABERTA";
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
    async findStatusForUser() {
      return status;
    },
    async changeStatus(...args) {
      changes.push(args);
      return {
        id: "sol_11111111-1111-4111-8111-111111111111",
        status: args[2],
        atualizadoEm: "2026-11-23T12:00:00.000Z",
      };
    },
  });
  const coordinator = {
    id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    perfil: "COORDENADOR" as const,
  };

  const updated = await service.alterarStatus(
    "sol_11111111-1111-4111-8111-111111111111",
    "EM_ANALISE",
    coordinator,
  );
  assert.equal(updated.status, "EM_ANALISE");
  assert.deepEqual(changes[0], [
    "sol_11111111-1111-4111-8111-111111111111",
    "ABERTA",
    "EM_ANALISE",
    coordinator.id,
  ]);

  status = "EM_PREENCHIMENTO";
  await assert.rejects(
    service.alterarStatus(
      "sol_11111111-1111-4111-8111-111111111111",
      "DEFERIDA",
      coordinator,
    ),
    (error) => error instanceof ApiError && error.code === "TRANSICAO_RESERVADA",
  );

  status = "CONCLUIDA";
  await assert.rejects(
    service.alterarStatus(
      "sol_11111111-1111-4111-8111-111111111111",
      "INDEFERIDA",
      coordinator,
    ),
    (error) => error instanceof ApiError && error.code === "TRANSICAO_INVALIDA",
  );
  await assert.rejects(
    service.alterarStatus(
      "sol_11111111-1111-4111-8111-111111111111",
      "APROVADA",
      coordinator,
    ),
    (error) => error instanceof ApiError && error.code === "TRANSICAO_RESERVADA",
  );
  await assert.rejects(
    service.alterarStatus(
      "sol_11111111-1111-4111-8111-111111111111",
      "DEFERIDA",
      coordinator,
    ),
    (error) => error instanceof ApiError && error.code === "TRANSICAO_RESERVADA",
  );
  assert.equal(changes.length, 1);
});

test("serviço permite concluir um chamado legado somente após a assinatura da coordenação", async () => {
  const changes: unknown[][] = [];
  const service = new SolicitacaoService({
    ...unusedConsultaMethods(),
    async findStatusForUser() {
      return "AGUARDANDO_ASSINATURAS";
    },
    async changeStatus(...args) {
      changes.push(args);
      return {
        id: "sol_11111111-1111-4111-8111-111111111111",
        status: args[2],
        atualizadoEm: "2026-11-23T12:00:00.000Z",
      };
    },
  });

  const updated = await service.alterarStatus(
    "sol_11111111-1111-4111-8111-111111111111",
    "DEFERIDA",
    {
      id: "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
      perfil: "COORDENADOR",
    },
  );

  assert.equal(updated.status, "DEFERIDA");
  assert.equal(changes.length, 1);
});

test("iniciar o preenchimento atualiza solicitação e formulário na mesma transação", async () => {
  const statements: string[] = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText) => {
        statements.push(queryText);
        if (queryText.includes("FOR UPDATE OF s, f")) {
          return [{
            id_interno: "71",
            public_id: "11111111-1111-4111-8111-111111111111",
            status: "EM_ANALISE",
            id_categoria_snapshot: "3",
            deficiencia: "Descrição registrada pela coordenação",
            formulario_id_interno: "81",
            formulario_status: "RASCUNHO",
          }];
        }
        if (queryText.includes("u.public_id")) {
          return [{ id: "29", perfil: "COORDENADOR" }];
        }
        if (queryText.startsWith("UPDATE public.formularios")) {
          return [{ id_formulario: "81" }];
        }
        if (queryText.startsWith("UPDATE public.solicitacoes")) {
          return [{
            public_id: "11111111-1111-4111-8111-111111111111",
            status: "EM_PREENCHIMENTO",
            atualizado_em: new Date("2026-11-23T12:00:00.000Z"),
          }];
        }
        return [];
      },
    ),
  );

  const updated = await repository.changeStatus(
    "sol_11111111-1111-4111-8111-111111111111",
    "EM_ANALISE",
    "EM_PREENCHIMENTO",
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
  );

  assert.equal(updated.status, "EM_PREENCHIMENTO");
  assert.ok(statements.some((statement) =>
    statement.includes("UPDATE public.formularios") &&
    statement.includes("status = 'EM_PREENCHIMENTO'"),
  ));
  assert.ok(statements.some((statement) =>
    statement.includes("UPDATE public.solicitacoes"),
  ));
  assert.equal(statements.at(-1), "COMMIT");
});

test("deferimento legado exige a assinatura da coordenação e finaliza ambos os recursos", async () => {
  const statements: string[] = [];
  const parameters: unknown[][] = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText, values) => {
        statements.push(queryText);
        parameters.push(values ?? []);

        if (queryText.startsWith("SELECT") && queryText.includes("FOR UPDATE OF s, f")) {
          return [
            {
              id_interno: "71",
              public_id: "11111111-1111-4111-8111-111111111111",
              status: "AGUARDANDO_ASSINATURAS",
              id_categoria_snapshot: "3",
              deficiencia: "Descrição registrada pela coordenação",
              formulario_id_interno: "81",
              formulario_status: "AGUARDANDO_ASSINATURAS",
            },
          ];
        }
        if (queryText.startsWith("SELECT") && queryText.includes("ator")) {
          return [{ id: "29", perfil: "COORDENADOR" }];
        }
        if (queryText.startsWith("SELECT") && queryText.includes("u.public_id")) {
          return [{ id: "29", perfil: "COORDENADOR" }];
        }
        if (queryText.includes("FROM public.assinaturas_formulario")) {
          return [{ "?column?": 1 }];
        }
        if (queryText.startsWith("UPDATE public.formularios")) {
          return [{ id_formulario: "81" }];
        }
        if (queryText.startsWith("UPDATE public.solicitacoes")) {
          return [
            {
              public_id: "11111111-1111-4111-8111-111111111111",
              status: "DEFERIDA",
              atualizado_em: new Date("2026-11-23T12:00:00.000Z"),
            },
          ];
        }
        return [];
      },
    ),
  );

  const updated = await repository.changeStatus(
    "sol_11111111-1111-4111-8111-111111111111",
    "AGUARDANDO_ASSINATURAS",
    "DEFERIDA",
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
  );

  assert.deepEqual(updated, {
    id: "sol_11111111-1111-4111-8111-111111111111",
    status: "DEFERIDA",
    atualizadoEm: "2026-11-23T12:00:00.000Z",
  });
  assert.equal(statements[0], "BEGIN");
  assert.ok(statements.some((statement) => statement.includes("FROM public.assinaturas_formulario")));
  assert.ok(statements.some((statement) => statement.startsWith("UPDATE public.formularios")));
  assert.ok(statements.some((statement) => statement.startsWith("UPDATE public.solicitacoes")));
  assert.ok(statements.some((statement) => statement.startsWith("INSERT INTO public.auditoria")));
  assert.equal(statements.at(-1), "COMMIT");

  const auditIndex = statements.findIndex((statement) =>
    statement.startsWith("INSERT INTO public.auditoria"),
  );
  const details = JSON.parse(String(parameters[auditIndex]?.[4]));
  assert.equal(details.status_anterior, "AGUARDANDO_ASSINATURAS");
  assert.equal(details.status_novo, "DEFERIDA");
  assert.deepEqual(details.assinaturas_invalidadas, []);
});

test("mudança administrativa comum atualiza e audita sem alterar o formulário", async () => {
  const statements: string[] = [];
  const parameters: unknown[][] = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText, values) => {
        statements.push(queryText);
        parameters.push(values ?? []);

        if (queryText.startsWith("SELECT") && queryText.includes("FOR UPDATE OF s, f")) {
          return [
            {
              id_interno: "71",
              public_id: "11111111-1111-4111-8111-111111111111",
              status: "ABERTA",
              formulario_id_interno: "81",
              formulario_status: "RASCUNHO",
            },
          ];
        }
        if (queryText.startsWith("SELECT") && queryText.includes("u.public_id")) {
          return [{ id: "29", perfil: "COORDENADOR" }];
        }
        if (queryText.startsWith("UPDATE public.solicitacoes")) {
          return [
            {
              public_id: "11111111-1111-4111-8111-111111111111",
              status: "EM_ANALISE",
              atualizado_em: new Date("2026-11-23T12:00:00.000Z"),
            },
          ];
        }
        return [];
      },
    ),
  );

  const updated = await repository.changeStatus(
    "sol_11111111-1111-4111-8111-111111111111",
    "ABERTA",
    "EM_ANALISE",
    "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
  );

  assert.equal(updated.status, "EM_ANALISE");
  assert.equal(
    statements.some((statement) =>
      statement.startsWith("DELETE FROM public.assinaturas_formulario"),
    ),
    false,
  );
  assert.equal(
    statements.some((statement) =>
      statement.startsWith("UPDATE public.formularios"),
    ),
    false,
  );
  const auditIndex = statements.findIndex((statement) =>
    statement.startsWith("INSERT INTO public.auditoria"),
  );
  const details = JSON.parse(String(parameters[auditIndex]?.[4]));
  assert.deepEqual(details, {
    status_anterior: "ABERTA",
    status_novo: "EM_ANALISE",
    assinaturas_invalidadas: [],
  });
  assert.equal(statements.at(-1), "COMMIT");
});

test("status concorrente diferente reverte sem alterar recursos", async () => {
  const statements: string[] = [];
  const repository = new SolicitacaoRepository(
    createSolicitacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada neste teste.");
      },
      async (queryText) => {
        statements.push(queryText);
        if (queryText.startsWith("SELECT") && queryText.includes("FOR UPDATE OF s, f")) {
          return [
            {
              id_interno: "71",
              public_id: "11111111-1111-4111-8111-111111111111",
              status: "INDEFERIDA",
              formulario_id_interno: "81",
              formulario_status: "RASCUNHO",
            },
          ];
        }
        return [];
      },
    ),
  );

  await assert.rejects(
    repository.changeStatus(
      "sol_11111111-1111-4111-8111-111111111111",
      "ABERTA",
      "EM_ANALISE",
      "usr_d9428888-122b-4f4a-9b2d-3e6f4a123456",
    ),
    (error) => error instanceof ApiError && error.code === "SOLICITACAO_ALTERADA",
  );
  assert.equal(statements[0], "BEGIN");
  assert.equal(statements[1]?.startsWith("SELECT"), true);
  assert.equal(statements[2], "ROLLBACK");
  assert.equal(statements.length, 3);
});
