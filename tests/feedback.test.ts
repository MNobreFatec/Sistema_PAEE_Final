import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import { ApiError } from "../src/errors/ApiError.js";
import {
  FeedbackRepository,
  type FeedbackQueryExecutor,
  type FeedbackStore,
} from "../src/repositories/feedback.repository.js";
import { criarFeedbackSchema } from "../src/schemas/feedback.schema.js";
import { FeedbackService } from "../src/services/feedback.service.js";
import { encodePageCursor } from "../src/utils/pageCursor.js";

const userId = "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const normalizedFeedback = {
  assunto: "Usabilidade do sistema",
  avaliacao: 5,
  comentario: "O fluxo ficou fácil de acompanhar.",
};

function createExecutor(
  handler: (
    queryText: string,
    values?: unknown[],
  ) => QueryResultRow[] | Promise<QueryResultRow[]>,
): {
  executor: FeedbackQueryExecutor;
  calls: Array<{ text: string; values?: unknown[] }>;
} {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const executor: FeedbackQueryExecutor = {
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

function feedbackRow(): QueryResultRow {
  return {
    public_id: "11111111-1111-4111-8111-111111111111",
    nome_snapshot: "Usuário de teste",
    email_snapshot: "usuario@example.invalid",
    assunto: "Usabilidade do sistema",
    avaliacao: 5,
    comentario: "O fluxo ficou fácil de acompanhar.",
    criado_em: new Date("2026-11-24T12:00:00.000Z"),
    cursor_criado_em: "2026-11-24 12:00:00+00",
  };
}

test("schema de feedback normaliza comentário e rejeita dados extras ou inválidos", () => {
  assert.deepEqual(
    criarFeedbackSchema.parse({
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "  Feedback claro.  ",
    }),
    {
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "Feedback claro.",
    },
  );

  for (const input of [
    { ...normalizedFeedback, nome: "Falsificado" },
    { ...normalizedFeedback, email: "falso@example.invalid" },
    { ...normalizedFeedback, usuario_id: userId },
    { ...normalizedFeedback, avaliacao: 5.5 },
    { ...normalizedFeedback, avaliacao: 0 },
    { ...normalizedFeedback, comentario: "   " },
  ]) {
    assert.equal(criarFeedbackSchema.safeParse(input).success, false);
  }
});

test("repositório cria feedback com identidade consultada no servidor e parâmetros", async () => {
  const { executor, calls } = createExecutor(() => [feedbackRow()]);
  const repository = new FeedbackRepository(executor);

  const feedback = await repository.create(
    userId,
    criarFeedbackSchema.parse(normalizedFeedback),
  );

  assert.deepEqual(feedback, {
    id: "fee_11111111-1111-4111-8111-111111111111",
    usuarioId: userId,
    nomeSnapshot: "Usuário de teste",
    emailSnapshot: "usuario@example.invalid",
    assunto: "Usabilidade do sistema",
    avaliacao: 5,
    comentario: "O fluxo ficou fácil de acompanhar.",
    criadoEm: "2026-11-24T12:00:00.000Z",
  });
  assert.deepEqual(calls[0]?.values, [
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "Usabilidade do sistema",
    5,
    "O fluxo ficou fácil de acompanhar.",
  ]);
  assert.match(calls[0]?.text ?? "", /usuario\.nome/);
  assert.match(calls[0]?.text ?? "", /usuario\.email/);
  assert.match(
    calls[0]?.text ?? "",
    /tipo\.codigo = 'ALUNO'/,
  );
});

test("repositório limita a página e retorna cursor para continuar a listagem", async () => {
  const { executor, calls } = createExecutor(() => [
    feedbackRow(),
    {
      ...feedbackRow(),
      public_id: "22222222-2222-4222-8222-222222222222",
      cursor_criado_em: "2026-11-23 12:00:00+00",
    },
  ]);
  const repository = new FeedbackRepository(executor);

  const page = await repository.list({ limit: 1 });

  assert.deepEqual(page.items, [
    {
      id: "fee_11111111-1111-4111-8111-111111111111",
      nomeSnapshot: "Usuário de teste",
      emailSnapshot: "usuario@example.invalid",
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "O fluxo ficou fácil de acompanhar.",
      criadoEm: "2026-11-24T12:00:00.000Z",
    },
  ]);
  assert.ok(page.nextCursor);
  assert.deepEqual(calls[0]?.values, [null, null, 2]);
  assert.match(calls[0]?.text ?? "", /ORDER BY criado_em DESC, public_id DESC/);
  assert.match(calls[0]?.text ?? "", /LIMIT \$3::int/);
  assert.doesNotMatch(calls[0]?.text ?? "", /id_usuario/);
});

test("repositório rejeita cursor inválido antes de consultar o banco", async () => {
  let queries = 0;
  const { executor } = createExecutor(() => {
    queries += 1;
    return [];
  });
  const repository = new FeedbackRepository(executor);

  await assert.rejects(
    repository.list({ limit: 50, cursor: "inválido" }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(queries, 0);
});

test("repositório rejeita timestamp de cursor impossível sem consultar o banco", async () => {
  let queries = 0;
  const { executor } = createExecutor(() => {
    queries += 1;
    return [];
  });
  const repository = new FeedbackRepository(executor);
  const cursor = encodePageCursor({
    sortValue: "2026-02-31 12:00:00+00",
    publicId: "11111111-1111-4111-8111-111111111111",
  });

  await assert.rejects(
    repository.list({ limit: 50, cursor }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(queries, 0);
});

test("repositório rejeita ator inválido ou que não pode mais enviar feedback", async () => {
  let queries = 0;
  const { executor } = createExecutor(() => {
    queries += 1;
    return [];
  });
  const repository = new FeedbackRepository(executor);
  const input = criarFeedbackSchema.parse(normalizedFeedback);

  await assert.rejects(
    repository.create("usr_invalido", input),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 401 &&
      error.code === "TOKEN_INVALIDO",
  );
  await assert.rejects(
    repository.create(userId, input),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  assert.equal(queries, 1);
});

test("serviço permite somente perfis aprovados e deriva autoria do ator", async () => {
  const createActors: string[] = [];
  let listCalls = 0;
  const store: FeedbackStore = {
    async create(actorId, input) {
      createActors.push(actorId);
      return {
        id: "fee_11111111-1111-4111-8111-111111111111",
        usuarioId: actorId,
        nomeSnapshot: "Snapshot",
        emailSnapshot: "snapshot@example.invalid",
        assunto: input.assunto,
        avaliacao: input.avaliacao,
        comentario: input.comentario,
        criadoEm: "2026-11-24T12:00:00.000Z",
      };
    },
    async list() {
      listCalls += 1;
      return { items: [], nextCursor: null };
    },
  };
  const service = new FeedbackService(store);

  await service.enviar(
    { id: userId, perfil: "ALUNO" },
    normalizedFeedback,
  );
  assert.deepEqual(createActors, [userId]);

  for (const perfil of ["ASSISTENTE", "PROFESSOR", "COORDENADOR"] as const) {
    await assert.rejects(
      service.enviar({ id: userId, perfil }, normalizedFeedback),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 403 &&
        error.code === "PERMISSAO_NEGADA",
    );
  }
  await assert.rejects(
    service.enviar(
      { id: userId, perfil: "ALUNO" },
      { ...normalizedFeedback, email: "falso@example.invalid" },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );

  assert.deepEqual(await service.listar(
    { id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", perfil: "COORDENADOR" },
    {},
  ), { items: [], nextCursor: null });
  assert.equal(listCalls, 1);
  await assert.rejects(
    async () => service.listar(
      { id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", perfil: "COORDENADOR" },
      { limit: "101" },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(listCalls, 1);
  await assert.rejects(
    async () => service.listar({ id: userId, perfil: "PROFESSOR" }, {}),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  assert.equal(listCalls, 1);
});
