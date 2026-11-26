import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import { ApiError } from "../src/errors/ApiError.js";
import type { Relatorio } from "../src/models/Relatorio.js";
import {
  RelatorioRepository,
  type RelatorioDatabasePool,
  type RelatorioStore,
} from "../src/repositories/relatorio.repository.js";
import { dateOnlySchema } from "../src/schemas/date.schema.js";
import { filtrosEstatisticaSchema } from "../src/schemas/estatistica.schema.js";
import { criarFeedbackSchema } from "../src/schemas/feedback.schema.js";
import {
  criarRelatorioSchema,
  decisaoRevisaoRelatorioSchema,
} from "../src/schemas/relatorio.schema.js";
import { RelatorioService } from "../src/services/relatorio.service.js";

const avaliacao = { nota: 4, comentario: "  progresso observado  " };

const relatorioValido = {
  aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  data_relatorio: "2026-02-28",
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
  assert.equal(
    criarRelatorioSchema.safeParse({
      ...relatorioValido,
      tipo: "Geral",
    }).success,
    false,
  );
});

test("relatório converte situação legada e rejeita datas extras, nota e aspectos inválidos", () => {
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
      data_inicio: "2026-02-01",
      data_fim: "2026-02-28",
    }).success,
    false,
  );
  for (const nota of [0, 6, 5.5, "5", true]) {
    assert.equal(
      criarRelatorioSchema.safeParse({
        ...relatorioValido,
        avaliacoes: {
          adaptacao_ambiente: { nota },
          ferramentas_auxilio: { nota: 5 },
        },
      }).success,
      false,
      `nota inválida: ${String(nota)}`,
    );
  }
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

test("revisão exige parecer para rejeitar e aceita decisões válidas", () => {
  assert.equal(
    decisaoRevisaoRelatorioSchema.safeParse({ decisao: "ASSINAR" }).success,
    true,
  );
  assert.equal(
    decisaoRevisaoRelatorioSchema.safeParse({ decisao: "REJEITAR" }).success,
    false,
  );
  assert.deepEqual(
    decisaoRevisaoRelatorioSchema.parse({
      decisao: "REJEITAR",
      parecer: "  Corrija a descrição. ",
    }),
    { decisao: "REJEITAR", parecer: "Corrija a descrição." },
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

function createReportRow(): QueryResultRow {
  return {
    id_relatorio_interno: "40",
    relatorio_public_id: "11111111-1111-4111-8111-111111111111",
    aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    assistente_public_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    designacao_public_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    categoria_id_snapshot: "20",
    categoria_codigo_snapshot: "AUTISMO",
    data_relatorio: "2026-02-28",
    materia: "Matemática",
    titulo: "Relatório mensal",
    tipo: "Acompanhamento",
    descricao: "Acompanhamento do período.",
    observacao: "",
    campos_especificos: {},
    situacao: "Em andamento",
    status_envio: "RASCUNHO",
    enviado_em: null,
    coordenador_public_id: null,
    coordenador_revisou_em: null,
    parecer_coordenacao: null,
    assistente_assinou_em: null,
    criado_em: new Date("2026-02-28T12:00:00.000Z"),
  };
}

function createEvaluationRows(): QueryResultRow[] {
  return [
    {
      relatorio_id_interno: "40",
      aspecto_codigo: "integracao_ambiente",
      aspecto_nome: "Integração ao ambiente",
      nota: 4,
      comentario: "",
    },
    {
      relatorio_id_interno: "40",
      aspecto_codigo: "socializacao",
      aspecto_nome: "Socialização",
      nota: 5,
      comentario: "Progresso.",
    },
  ];
}

function createReportPool(
  handler: (
    queryText: string,
    values?: unknown[],
  ) => QueryResultRow[] | Promise<QueryResultRow[]>,
): {
  pool: RelatorioDatabasePool;
  statements: string[];
  released: () => boolean;
} {
  const statements: string[] = [];
  let wasReleased = false;
  const client = {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      statements.push(queryText);
      return { rows: (await handler(queryText, values)) as Row[] };
    },
    release() {
      wasReleased = true;
    },
  };

  const pool: RelatorioDatabasePool = {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      statements.push(queryText);
      return { rows: (await handler(queryText, values)) as Row[] };
    },
    async connect() {
      return client;
    },
  };

  return {
    pool,
    statements,
    released: () => wasReleased,
  };
}

test("serviço de relatórios valida o perfil e encaminha a identidade do assistente", async () => {
  let createdBy: string | undefined;
  let listedBy: string | undefined;
  let listCalls = 0;
  let listedLimit: number | undefined;
  let coordinatorListCalls = 0;
  let savedStudentId: string | undefined;
  const store: RelatorioStore = {
    async create(actorId, input) {
      createdBy = actorId;
      savedStudentId = input.aluno_id;
      return {
        id: "rel_11111111-1111-4111-8111-111111111111",
        alunoId: input.aluno_id,
        assistenteAutorId: actorId,
        designacaoId: null,
        categoriaIdSnapshot: "20",
        categoriaFuncional: "AUTISMO",
        dataRelatorio: input.data_relatorio,
        materia: input.materia,
        titulo: input.titulo,
        tipo: input.tipo,
        descricao: input.descricao,
        observacao: input.observacao,
        camposEspecificos: {},
        situacao: input.situacao,
        statusEnvio: "RASCUNHO",
        enviadoEm: null,
        coordenadorRevisorId: null,
        coordenadorRevisouEm: null,
        parecerCoordenacao: null,
        assistenteAssinouEm: null,
        criadoEm: "2026-02-28T12:00:00.000Z",
        avaliacoes: [
          {
            aspectoCodigo: "adaptacao_ambiente",
            aspectoNome: "Adaptação do ambiente",
            nota: 4,
            comentario: "progresso observado",
          },
          {
            aspectoCodigo: "ferramentas_auxilio",
            aspectoNome: "Ferramentas de auxílio",
            nota: 5,
            comentario: "",
          },
        ],
      };
    },
    async listForAssistant(assistantId, pagination) {
      listCalls += 1;
      listedBy = assistantId;
      listedLimit = pagination.limit;
      return { items: [], nextCursor: null };
    },
    async update(_actorId, _reportId, input) {
      return {
        ...await this.create("usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", input),
      };
    },
    async submit() {
      throw new Error("Envio não esperado neste teste.");
    },
    async review() {
      throw new Error("Revisão não esperada neste teste.");
    },
    async finalize() {
      throw new Error("Finalização não esperada neste teste.");
    },
    async listForCoordinator() {
      coordinatorListCalls += 1;
      return { items: [], nextCursor: null };
    },
  };
  const service = new RelatorioService(store);
  const assistantId = "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  await service.criar(
    { id: assistantId, perfil: "ASSISTENTE" },
    relatorioValido,
  );
  assert.equal(createdBy, assistantId);
  assert.equal(savedStudentId, relatorioValido.aluno_id);
  assert.deepEqual(
    await service.listar(
      { id: assistantId, perfil: "ASSISTENTE" },
      { limit: "3" },
    ),
    { items: [], nextCursor: null },
  );
  assert.equal(listedBy, assistantId);
  assert.equal(listedLimit, 3);
  await assert.rejects(
    async () =>
      service.listar(
        { id: assistantId, perfil: "ASSISTENTE" },
        { limit: "101" },
      ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(listCalls, 1);
  assert.deepEqual(
    await service.listar(
      { id: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc", perfil: "COORDENADOR" },
      {},
    ),
    { items: [], nextCursor: null },
  );
  assert.equal(coordinatorListCalls, 1);

  await assert.rejects(
    service.criar({ id: assistantId, perfil: "COORDENADOR" }, relatorioValido),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  await assert.rejects(
    service.criar(
      { id: assistantId, perfil: "ASSISTENTE" },
      { ...relatorioValido, responsavel: "forjado" },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(createdBy, assistantId);
});

test("repositório cria relatório e avaliações na mesma transação e devolve IDs públicos", async () => {
  const assignmentId = "30";
  let insertedReportValues: unknown[] | undefined;
  const pool = createReportPool((queryText, values) => {
    if (queryText === "BEGIN" || queryText === "COMMIT") {
      return [];
    }
    if (queryText.includes("FROM public.usuarios AS u")) {
      return [{ id: "90" }];
    }
    if (queryText.includes("FROM public.alunos AS a")) {
      return [{
        aluno_id: "10",
        categoria_id: "20",
        categoria_codigo: "AUTISMO",
      }];
    }
    if (queryText.includes("FROM public.designacoes AS d")) {
      return [{ id: assignmentId }];
    }
    if (queryText.includes("FROM public.aspectos_avaliacao AS aspecto")) {
      return [
        { id: "1", codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
        { id: "2", codigo: "socializacao", nome: "Socialização" },
      ];
    }
    if (queryText.startsWith("INSERT INTO public.relatorios")) {
      insertedReportValues = values;
      return [{ id: "40" }];
    }
    if (queryText.startsWith("INSERT INTO public.avaliacoes_relatorio")) {
      return [];
    }
    if (queryText.includes("FROM public.relatorios AS relatorio")) {
      return [createReportRow()];
    }
    if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
      return createEvaluationRows();
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new RelatorioRepository(pool.pool);
  const input = criarRelatorioSchema.parse({
    ...relatorioValido,
    avaliacoes: {
      socializacao: { nota: 5, comentario: "Progresso." },
      integracao_ambiente: { nota: 4 },
    },
  });

  const report = await repository.create(
    "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    input,
  );

  assert.equal(report.id, "rel_11111111-1111-4111-8111-111111111111");
  assert.equal(report.alunoId, relatorioValido.aluno_id);
  assert.equal(report.categoriaFuncional, "AUTISMO");
  assert.equal(insertedReportValues?.[4], input.data_relatorio);
  assert.equal(insertedReportValues?.filter(
    (value) => value === input.data_relatorio,
  ).length, 1);
  assert.equal(report.categoriaIdSnapshot, "20");
  assert.equal(report.designacaoId, "des_cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  assert.deepEqual(
    report.avaliacoes.map(({ aspectoCodigo }) => aspectoCodigo),
    ["integracao_ambiente", "socializacao"],
  );
  assert.ok(pool.statements.includes("COMMIT"));
  assert.equal(pool.released(), true);
});

test("repositório permite editar o próprio rascunho e persiste avaliações atomicamente", async () => {
  const pool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "COMMIT") return [];
    if (queryText.includes("SELECT u.id_usuario::text AS id")) {
      return [{ id: "90" }];
    }
    if (queryText.includes("JOIN public.alunos AS aluno") && queryText.includes("FOR UPDATE")) {
      return [{
        id: "40",
        aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        status_envio: "RASCUNHO",
      }];
    }
    if (queryText.includes("FROM public.designacoes AS designacao")) {
      return [{ id: "12" }];
    }
    if (queryText.includes("FROM public.aspectos_avaliacao AS aspecto")) {
      return [
        { id: "1", codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
        { id: "2", codigo: "socializacao", nome: "Socialização" },
      ];
    }
    if (queryText.startsWith("UPDATE public.relatorios")) return [];
    if (queryText.startsWith("DELETE FROM public.avaliacoes_relatorio")) return [];
    if (queryText.startsWith("INSERT INTO public.avaliacoes_relatorio")) return [];
    if (queryText.includes("AS id_relatorio_interno")) return [createReportRow()];
    if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
      return createEvaluationRows();
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new RelatorioRepository(pool.pool);
  const input = criarRelatorioSchema.parse({
    ...relatorioValido,
    aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    avaliacoes: {
      socializacao: { nota: 5, comentario: "Melhora." },
      integracao_ambiente: { nota: 4 },
    },
  });

  const updated = await repository.update(
    "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "rel_11111111-1111-4111-8111-111111111111",
    input,
  );

  assert.equal(updated.statusEnvio, "RASCUNHO");
  assert.ok(pool.statements.some((statement) => statement.startsWith("UPDATE public.relatorios")));
  assert.ok(pool.statements.some((statement) => statement.startsWith("DELETE FROM public.avaliacoes_relatorio")));
  assert.ok(pool.statements.includes("COMMIT"));
});

test("repositório envia rascunho uma vez e bloqueia a alteração depois do envio", async () => {
  const pool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "COMMIT") return [];
    if (queryText.includes("SELECT u.id_usuario::text AS id")) return [{ id: "90" }];
    if (queryText.includes("SELECT relatorio.id_relatorio::text AS id")) {
      return [{ id: "40" }];
    }
    if (queryText.includes("FROM public.designacoes AS designacao")) {
      return [{ id: "12" }];
    }
    if (queryText.startsWith("UPDATE public.relatorios")) return [];
    if (queryText.includes("AS id_relatorio_interno")) {
      return [{
        ...createReportRow(),
        status_envio: "ENVIADO_COORDENACAO",
        enviado_em: new Date("2026-03-01T12:00:00.000Z"),
      }];
    }
    if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
      return createEvaluationRows();
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new RelatorioRepository(pool.pool);
  const submitted = await repository.submit(
    "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "rel_11111111-1111-4111-8111-111111111111",
  );

  assert.equal(submitted.statusEnvio, "ENVIADO_COORDENACAO");
  assert.equal(submitted.enviadoEm, "2026-03-01T12:00:00.000Z");
  assert.ok(pool.statements.some((statement) =>
    statement.includes("SET status_envio = 'ENVIADO_COORDENACAO'"),
  ));

  const lockedPool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "ROLLBACK") return [];
    if (queryText.includes("SELECT u.id_usuario::text AS id")) return [{ id: "90" }];
    if (queryText.includes("JOIN public.alunos AS aluno") && queryText.includes("FOR UPDATE")) {
      return [{
        id: "40",
        aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        status_envio: "ENVIADO_COORDENACAO",
      }];
    }
    if (queryText.includes("FROM public.designacoes AS designacao")) {
      return [{ id: "12" }];
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const input = criarRelatorioSchema.parse({
    ...relatorioValido,
    aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    avaliacoes: {
      socializacao: { nota: 5 },
      integracao_ambiente: { nota: 4 },
    },
  });
  await assert.rejects(
    new RelatorioRepository(lockedPool.pool).update(
      "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "rel_11111111-1111-4111-8111-111111111111",
      input,
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 409 &&
      error.code === "RELATORIO_ENVIADO",
  );
  assert.equal(
    lockedPool.statements.some((statement) =>
      statement.startsWith("UPDATE public.relatorios"),
    ),
    false,
  );
});

test("coordenação rejeita relatório como rascunho editável ou o encaminha para assinatura", async (t) => {
  for (const decision of ["REJEITAR", "ASSINAR"] as const) {
    await t.test(decision, async () => {
      let updatedStatus: unknown;
      const pool = createReportPool((queryText, values) => {
        if (queryText === "BEGIN" || queryText === "COMMIT") return [];
        if (queryText.includes("SELECT u.id_usuario::text AS id")) {
          return [{ id: "91" }];
        }
        if (queryText.includes("FOR UPDATE OF relatorio")) {
          return [{
            id: "40",
            status_envio: "ENVIADO_COORDENACAO",
            assinatura_arquivo_etapa: decision === "ASSINAR"
              ? "ENVIADO_COORDENACAO"
              : null,
          }];
        }
        if (queryText.startsWith("UPDATE public.relatorios")) {
          updatedStatus = values?.[1];
          return [{ id: "40" }];
        }
        if (queryText.startsWith("INSERT INTO public.auditoria")) return [];
        if (queryText.includes("AS id_relatorio_interno")) {
          return [{
            ...createReportRow(),
            status_envio: decision === "REJEITAR"
              ? "RASCUNHO"
              : "AGUARDANDO_ASSINATURA_ASSISTENTE",
            enviado_em: decision === "REJEITAR" ? null : new Date(),
            coordenador_public_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            coordenador_revisou_em: new Date("2026-03-01T12:00:00.000Z"),
            parecer_coordenacao: decision === "REJEITAR"
              ? "Corrija a descrição."
              : null,
          }];
        }
        if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
          return createEvaluationRows();
        }
        throw new Error(`Consulta inesperada: ${queryText}`);
      });

      const report = await new RelatorioRepository(pool.pool).review(
        "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        "rel_11111111-1111-4111-8111-111111111111",
        {
          decisao: decision,
          parecer: decision === "REJEITAR" ? "Corrija a descrição." : "",
        },
      );

      assert.equal(
        updatedStatus,
        decision === "REJEITAR"
          ? "RASCUNHO"
          : "AGUARDANDO_ASSINATURA_ASSISTENTE",
      );
      assert.equal(
        report.statusEnvio,
        decision === "REJEITAR"
          ? "RASCUNHO"
          : "AGUARDANDO_ASSINATURA_ASSISTENTE",
      );
      assert.ok(pool.statements.some((statement) =>
        statement.startsWith("INSERT INTO public.auditoria"),
      ));
      assert.ok(pool.statements.includes("COMMIT"));
    });
  }
});

test("assinaturas de relatório são bloqueadas até anexar o PDF da etapa", async () => {
  const coordinatorPool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "ROLLBACK") return [];
    if (queryText.includes("SELECT u.id_usuario::text AS id")) {
      return [{ id: "91" }];
    }
    if (queryText.includes("FOR UPDATE OF relatorio")) {
      return [{
        id: "40",
        status_envio: "ENVIADO_COORDENACAO",
        assinatura_arquivo_etapa: null,
      }];
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  await assert.rejects(
    new RelatorioRepository(coordinatorPool.pool).review(
      "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "rel_11111111-1111-4111-8111-111111111111",
      { decisao: "ASSINAR" },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === "PDF_ASSINADO_OBRIGATORIO",
  );
  assert.equal(
    coordinatorPool.statements.some((statement) =>
      statement.startsWith("UPDATE public.relatorios"),
    ),
    false,
  );

  const assistantPool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "ROLLBACK") return [];
    if (queryText.includes("SELECT u.id_usuario::text AS id")) {
      return [{ id: "90" }];
    }
    if (queryText.includes("FOR UPDATE OF relatorio")) {
      return [{
        id: "40",
        status_envio: "AGUARDANDO_ASSINATURA_ASSISTENTE",
        assinatura_arquivo_etapa: "ENVIADO_COORDENACAO",
      }];
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  await assert.rejects(
    new RelatorioRepository(assistantPool.pool).finalize(
      "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "rel_11111111-1111-4111-8111-111111111111",
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === "PDF_ASSINADO_OBRIGATORIO",
  );
  assert.equal(
    assistantPool.statements.some((statement) =>
      statement.startsWith("UPDATE public.relatorios"),
    ),
    false,
  );
});

test("assistente finaliza o relatório aceito com designação vigente", async () => {
  const pool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "COMMIT") return [];
    if (queryText.includes("SELECT u.id_usuario::text AS id")) return [{ id: "90" }];
    if (queryText.includes("FOR UPDATE OF relatorio")) {
      return [{
        id: "40",
        status_envio: "AGUARDANDO_ASSINATURA_ASSISTENTE",
        assinatura_arquivo_etapa: "AGUARDANDO_ASSINATURA_ASSISTENTE",
      }];
    }
    if (queryText.includes("FROM public.designacoes AS d")) return [{ id: "30" }];
    if (queryText.startsWith("UPDATE public.relatorios")) return [{ id: "40" }];
    if (queryText.startsWith("INSERT INTO public.auditoria")) return [];
    if (queryText.includes("AS id_relatorio_interno")) {
      return [{
        ...createReportRow(),
        status_envio: "FINALIZADO",
        assistente_assinou_em: new Date("2026-03-02T12:00:00.000Z"),
      }];
    }
    if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
      return createEvaluationRows();
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });

  const report = await new RelatorioRepository(pool.pool).finalize(
    "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "rel_11111111-1111-4111-8111-111111111111",
  );

  assert.equal(report.statusEnvio, "FINALIZADO");
  assert.equal(report.assistenteAssinouEm, "2026-03-02T12:00:00.000Z");
  assert.ok(pool.statements.some((statement) =>
    statement.includes("FOR SHARE OF d"),
  ));
  assert.ok(pool.statements.some((statement) =>
    statement.startsWith("INSERT INTO public.auditoria"),
  ));
  assert.ok(pool.statements.includes("COMMIT"));
});

test("repositório reverte criação integral se persistir avaliação falhar", async () => {
  const pool = createReportPool((queryText) => {
    if (queryText === "BEGIN" || queryText === "ROLLBACK") {
      return [];
    }
    if (queryText.includes("FROM public.usuarios AS u")) {
      return [{ id: "90" }];
    }
    if (queryText.includes("FROM public.alunos AS a")) {
      return [{
        aluno_id: "10",
        categoria_id: "20",
        categoria_codigo: "AUTISMO",
      }];
    }
    if (queryText.includes("FROM public.designacoes AS d")) {
      return [{ id: "30" }];
    }
    if (queryText.includes("FROM public.aspectos_avaliacao AS aspecto")) {
      return [
        { id: "1", codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
        { id: "2", codigo: "socializacao", nome: "Socialização" },
      ];
    }
    if (queryText.startsWith("INSERT INTO public.relatorios")) {
      return [{ id: "40" }];
    }
    if (queryText.startsWith("INSERT INTO public.avaliacoes_relatorio")) {
      throw new Error("Falha sintética ao persistir avaliações.");
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new RelatorioRepository(pool.pool);
  const input = criarRelatorioSchema.parse({
    ...relatorioValido,
    avaliacoes: {
      socializacao: { nota: 5 },
      integracao_ambiente: { nota: 4 },
    },
  });

  await assert.rejects(
    repository.create("usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", input),
    /Falha sintética ao persistir avaliações/,
  );
  assert.ok(pool.statements.includes("ROLLBACK"));
  assert.equal(pool.statements.includes("COMMIT"), false);
  assert.equal(pool.released(), true);
});

test("repositório lista relatórios com escopo do assistente e sem consulta N+1", async () => {
  const queries: Array<{ text: string; values?: unknown[] }> = [];
  const pool: RelatorioDatabasePool = {
    async connect() {
      throw new Error("Não deve abrir transação para listagem.");
    },
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      queries.push(
        values === undefined
          ? { text: queryText }
          : { text: queryText, values },
      );
      if (queryText.includes("LIMIT $4::int")) {
        const rows: QueryResultRow[] = [
          {
            id: "40",
            public_id: "11111111-1111-4111-8111-111111111111",
            data_relatorio: "2026-02-28",
          },
          {
            id: "41",
            public_id: "22222222-2222-4222-8222-222222222222",
            data_relatorio: "2026-02-27",
          },
        ];
        return { rows: rows as Row[] };
      }
      if (queryText.includes("FROM public.relatorios AS relatorio")) {
        return { rows: [createReportRow()] as Row[] };
      }
      if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
        return { rows: createEvaluationRows() as Row[] };
      }
      throw new Error(`Consulta inesperada: ${queryText}`);
    },
  };
  const repository = new RelatorioRepository(pool);
  const page = await repository.listForAssistant(
    "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    { limit: 1 },
  );

  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.id, "rel_11111111-1111-4111-8111-111111111111");
  assert.ok(page.nextCursor);
  assert.equal(queries.length, 3);
  assert.deepEqual(queries[0]?.values, [
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    null,
    null,
    2,
  ]);
  assert.match(queries[0]?.text ?? "", /assistente\.public_id = \$1::uuid/);
  assert.match(queries[0]?.text ?? "", /relatorio\.id_assistente_autor/);
  assert.match(queries[0]?.text ?? "", /LIMIT \$4::int/);
});

test("coordenação lista apenas relatórios enviados", async () => {
  const pool = createReportPool((queryText) => {
    if (queryText.includes("SELECT") && queryText.includes("LIMIT $3::int")) {
      return [{
        id: "40",
        public_id: "11111111-1111-4111-8111-111111111111",
        data_relatorio: "2026-02-28",
      }];
    }
    if (queryText.includes("AS id_relatorio_interno")) {
      return [{
        ...createReportRow(),
        status_envio: "ENVIADO_COORDENACAO",
        enviado_em: new Date("2026-03-01T12:00:00.000Z"),
      }];
    }
    if (queryText.includes("FROM public.avaliacoes_relatorio AS avaliacao")) {
      return createEvaluationRows();
    }
    throw new Error(`Consulta inesperada: ${queryText}`);
  });
  const repository = new RelatorioRepository(pool.pool);

  const page = await repository.listForCoordinator({ limit: 50 });

  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.statusEnvio, "ENVIADO_COORDENACAO");
  assert.ok(pool.statements.some((statement) =>
    statement.includes("WHERE relatorio.status_envio = 'ENVIADO_COORDENACAO'"),
  ));
});
