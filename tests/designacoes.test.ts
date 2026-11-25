import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import { ApiError } from "../src/errors/ApiError.js";
import {
  DesignacaoRepository,
  type DesignacaoDatabasePool,
} from "../src/repositories/designacao.repository.js";
import { criarDesignacaoSchema } from "../src/schemas/designacao.schema.js";
import { DesignacaoService } from "../src/services/designacao.service.js";

const basePayload = {
  aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  assistente_id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  data_inicio: "2026-02-01",
  data_fim: "2026-06-30",
};

type QueryHandler = (
  queryText: string,
  values?: unknown[],
) => QueryResultRow[] | Promise<QueryResultRow[]>;

function createDesignacaoPool(
  onPoolQuery: QueryHandler,
  onClientQuery: QueryHandler,
): DesignacaoDatabasePool {
  const client = {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      return { rows: (await onClientQuery(queryText, values)) as Row[] };
    },
    release() {},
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

test("repositório cria designação em transação e bloqueia os registros envolvidos", async () => {
  const statements: Array<{ text: string; values?: unknown[] }> = [];
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada.");
      },
      async (text, values) => {
        statements.push({ text, values });
        if (text.includes("t.codigo = 'COORDENADOR'")) {
          return [{ id: "51" }];
        }
        if (text.includes("t.codigo = 'ALUNO'")) {
          return [{ id: "72" }];
        }
        if (text.includes("t.codigo = 'ASSISTENTE'")) {
          return [{ id: "93" }];
        }
        if (text.startsWith("SELECT 1")) {
          return [];
        }
        if (text.startsWith("INSERT INTO public.designacoes")) {
          return [{
            public_id: "11111111-1111-4111-8111-111111111111",
            data_inicio: "2026-02-01",
            data_fim: "2026-06-30",
            encerrada_em: null,
            ativa: true,
            criado_em: new Date("2026-01-15T13:30:00.000Z"),
          }];
        }
        return [];
      },
    ),
  );

  const created = await repository.create(
    "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    {
      alunoId: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      assistenteId: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      dataInicio: "2026-02-01",
      dataFim: "2026-06-30",
    },
  );

  assert.deepEqual(created, {
    id: "des_11111111-1111-4111-8111-111111111111",
    alunoId: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    assistenteId: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    dataInicio: "2026-02-01",
    dataFim: "2026-06-30",
    encerradaEm: null,
    ativa: true,
    criadoEm: "2026-01-15T13:30:00.000Z",
  });
  assert.equal(statements[0]?.text, "BEGIN");
  assert.match(statements[1]?.text ?? "", /FOR SHARE OF u/);
  assert.match(statements[2]?.text ?? "", /FOR UPDATE OF a, u/);
  assert.match(statements[4]?.text ?? "", /data_inicio <= \$2::date/);
  assert.match(statements[4]?.text ?? "", /data_fim >= \$3::date/);
  assert.deepEqual(statements[4]?.values, ["72", "2026-06-30", "2026-02-01"]);
  assert.match(statements[5]?.text ?? "", /INSERT INTO public\.designacoes/);
  assert.equal(statements.at(-1)?.text, "COMMIT");
});

test("período sobreposto reverte sem executar o INSERT", async () => {
  const statements: string[] = [];
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada.");
      },
      async (text) => {
        statements.push(text);
        if (text.includes("t.codigo = 'COORDENADOR'")) return [{ id: "51" }];
        if (text.includes("t.codigo = 'ALUNO'")) return [{ id: "72" }];
        if (text.includes("t.codigo = 'ASSISTENTE'")) return [{ id: "93" }];
        if (text.startsWith("SELECT 1")) return [{ "?column?": 1 }];
        return [];
      },
    ),
  );

  await assert.rejects(
    repository.create("usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc", {
      alunoId: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      assistenteId: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      dataInicio: "2026-06-30",
      dataFim: "2026-07-15",
    }),
    (error) =>
      error instanceof ApiError &&
      error.statusCode === 409 &&
      error.code === "DESIGNACAO_CONFLITANTE",
  );

  assert.equal(
    statements.some((statement) =>
      statement.startsWith("INSERT INTO public.designacoes"),
    ),
    false,
  );
  assert.equal(statements.at(-1), "ROLLBACK");
});

test("assistente inexistente ou de outro perfil impede a criação", async () => {
  const statements: string[] = [];
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada.");
      },
      async (text) => {
        statements.push(text);
        if (text.includes("t.codigo = 'COORDENADOR'")) return [{ id: "51" }];
        if (text.includes("t.codigo = 'ALUNO'")) return [{ id: "72" }];
        if (text.includes("t.codigo = 'ASSISTENTE'")) return [];
        return [];
      },
    ),
  );

  await assert.rejects(
    repository.create("usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc", {
      alunoId: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      assistenteId: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      dataInicio: "2026-02-01",
    }),
    (error) =>
      error instanceof ApiError &&
      error.statusCode === 404 &&
      error.code === "ASSISTENTE_NAO_ENCONTRADO",
  );
  assert.equal(
    statements.some((statement) => statement.startsWith("INSERT INTO")),
    false,
  );
  assert.equal(statements.at(-1), "ROLLBACK");
});

test("coordenação recebe IDs públicos e dados relacionados na listagem", async () => {
  let queryText = "";
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async (text) => {
        queryText = text;
        return [{
          designacao_public_id: "11111111-1111-4111-8111-111111111111",
          aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          aluno_nome: "Aluno de teste",
          matricula: "PAEE-017",
          assistente_public_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          assistente_nome: "Assistente de teste",
          data_inicio: "2026-02-01",
          data_fim: null,
          encerrada_em: null,
          ativa: true,
          criado_em: new Date("2026-01-15T13:30:00.000Z"),
        }];
      },
      async () => {
        throw new Error("Transação não esperada neste teste.");
      },
    ),
  );

  const designacoes = await repository.listAll();

  assert.deepEqual(designacoes, [{
    id: "des_11111111-1111-4111-8111-111111111111",
    alunoId: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    alunoNome: "Aluno de teste",
    matricula: "PAEE-017",
    assistenteId: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    assistenteNome: "Assistente de teste",
    dataInicio: "2026-02-01",
    dataFim: null,
    encerradaEm: null,
    ativa: true,
    criadoEm: "2026-01-15T13:30:00.000Z",
  }]);
  assert.match(queryText, /ORDER BY d\.criado_em DESC/);
});

test("encerramento preserva o registro e bloqueia uma designação ativa uma única vez", async () => {
  const statements: Array<{ text: string; values?: unknown[] }> = [];
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async () => {
        throw new Error("Consulta fora da transação não esperada.");
      },
      async (text, values) => {
        statements.push({ text, values });
        if (text.includes("t.codigo = 'COORDENADOR'")) return [{ id: "51" }];
        if (text.startsWith("SELECT d.id_designacao")) return [{ id: "72" }];
        if (text.startsWith("SELECT") && text.includes("designacao_public_id")) {
          return [{
            designacao_public_id: "11111111-1111-4111-8111-111111111111",
            aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            aluno_nome: "Aluno de teste",
            matricula: "PAEE-017",
            assistente_public_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            assistente_nome: "Assistente de teste",
            data_inicio: "2026-01-01",
            data_fim: null,
            encerrada_em: new Date("2026-11-25T13:30:00.000Z"),
            ativa: false,
            criado_em: new Date("2026-01-01T13:30:00.000Z"),
          }];
        }
        return [];
      },
    ),
  );

  const ended = await repository.end(
    "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "des_11111111-1111-4111-8111-111111111111",
  );

  assert.equal(ended.ativa, false);
  assert.equal(ended.encerradaEm, "2026-11-25T13:30:00.000Z");
  assert.ok(statements.some(({ text }) => text.includes("FOR UPDATE OF d")));
  assert.ok(statements.some(({ text }) => text.includes("SET encerrada_em = NOW()")));
  assert.ok(statements.some(({ text }) => text.includes("ENCERRAR_DESIGNACAO")));
  assert.equal(statements.some(({ text }) => text.startsWith("DELETE")), false);
  assert.equal(statements.at(-1)?.text, "COMMIT");
});

test("listagem administrativa de alunos retorna IDs públicos e estado", async () => {
  let queryText = "";
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async (text) => {
        queryText = text;
        return [
          {
            aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            matricula: "PAEE-017",
            aluno_nome: "Aluno de teste",
            categoria_funcional: "AUTISMO",
            ativo: true,
          },
          {
            aluno_public_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            matricula: "PAEE-018",
            aluno_nome: "Aluna inativa",
            categoria_funcional: "SURDO",
            ativo: false,
          },
        ];
      },
      async () => {
        throw new Error("Transação não esperada neste teste.");
      },
    ),
  );

  assert.deepEqual(await repository.listStudents(), [
    {
      id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      matricula: "PAEE-017",
      nome: "Aluno de teste",
      categoriaFuncional: "AUTISMO",
      ativo: true,
    },
    {
      id: "alu_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      matricula: "PAEE-018",
      nome: "Aluna inativa",
      categoriaFuncional: "SURDO",
      ativo: false,
    },
  ]);
  assert.match(queryText, /a\.public_id::text AS aluno_public_id/);
  assert.match(queryText, /t\.codigo = 'ALUNO'/);
  assert.match(queryText, /ORDER BY u\.nome, a\.matricula/);
});

test("listagem do assistente filtra pela identidade e pelo período ativo no SQL", async () => {
  let queryText = "";
  let queryValues: unknown[] | undefined;
  const repository = new DesignacaoRepository(
    createDesignacaoPool(
      async (text, values) => {
        queryText = text;
        queryValues = values;
        return [{
          aluno_public_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          matricula: "PAEE-017",
          aluno_nome: "Aluno de teste",
          categoria_funcional: "AUTISMO",
        }];
      },
      async () => {
        throw new Error("Transação não esperada neste teste.");
      },
    ),
  );

  const students = await repository.listActiveStudentsForAssistant(
    "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  );

  assert.deepEqual(students, [{
    id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    matricula: "PAEE-017",
    nome: "Aluno de teste",
    categoriaFuncional: "AUTISMO",
  }]);
  assert.deepEqual(queryValues, ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"]);
  assert.match(queryText, /assistente\.public_id = \$1::uuid/);
  assert.match(queryText, /d\.data_inicio <= CURRENT_DATE/);
  assert.match(queryText, /d\.data_fim >= CURRENT_DATE/);
});

test("serviço exige coordenação para criar e lista e valida novamente o período", async () => {
  const createCalls: Array<{ actorId: string; input: unknown }> = [];
  const service = new DesignacaoService({
    async create(actorId, input) {
      createCalls.push({ actorId, input });
      return {
        id: "des_11111111-1111-4111-8111-111111111111",
        alunoId: input.alunoId,
        assistenteId: input.assistenteId,
        dataInicio: input.dataInicio,
        dataFim: input.dataFim ?? null,
        encerradaEm: null,
        ativa: true,
        criadoEm: "2026-01-15T13:30:00.000Z",
      };
    },
    async listAll() {
      return [];
    },
    async end() {
      return {
        id: "des_11111111-1111-4111-8111-111111111111",
        alunoId: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        alunoNome: "Aluno de teste",
        matricula: "PAEE-017",
        assistenteId: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        assistenteNome: "Assistente de teste",
        dataInicio: "2026-01-01",
        dataFim: null,
        encerradaEm: "2026-11-25T13:30:00.000Z",
        ativa: false,
        criadoEm: "2026-01-01T13:30:00.000Z",
      };
    },
    async listStudents() {
      return [];
    },
    async listActiveStudentsForAssistant() {
      return [];
    },
  });

  await assert.rejects(
    service.criar(
      { id: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", perfil: "ALUNO" },
      {
        alunoId: basePayload.aluno_id,
        assistenteId: basePayload.assistente_id,
        dataInicio: basePayload.data_inicio,
      },
    ),
    (error) => error instanceof ApiError && error.statusCode === 403,
  );
  await assert.rejects(
    service.criar(
      {
        id: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        perfil: "COORDENADOR",
      },
      {
        alunoId: basePayload.aluno_id,
        assistenteId: basePayload.assistente_id,
        dataInicio: "2026-02-30",
      },
    ),
    (error) => error instanceof ApiError && error.statusCode === 400,
  );
  assert.equal(createCalls.length, 0);

  await service.criar(
    {
      id: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      perfil: "COORDENADOR",
    },
    {
      alunoId: basePayload.aluno_id,
      assistenteId: basePayload.assistente_id,
      dataInicio: basePayload.data_inicio,
      dataFim: null,
    },
  );
  assert.deepEqual(createCalls, [{
    actorId: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    input: {
      alunoId: basePayload.aluno_id,
      assistenteId: basePayload.assistente_id,
      dataInicio: basePayload.data_inicio,
      dataFim: null,
    },
  }]);

  assert.throws(
    () => service.listarAlunos({
      id: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      perfil: "ALUNO",
    }),
    (error) => error instanceof ApiError && error.statusCode === 403,
  );
});
