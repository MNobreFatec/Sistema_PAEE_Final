import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import { ApiError } from "../src/errors/ApiError.js";
import { AssinaturaRepository } from "../src/repositories/assinatura.repository.js";
import type { FormularioDatabasePool } from "../src/repositories/formulario.repository.js";

const formularioUuid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const formularioId = `frm_${formularioUuid}`;
const coordinatorUuid = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const coordinatorId = `usr_${coordinatorUuid}`;
const assistantUuid = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const assistantId = `usr_${assistantUuid}`;
const signatureUuid = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const signatureId = `asi_${signatureUuid}`;

interface SignatureRow extends QueryResultRow {
  assinatura_public_id: string;
  usuario_public_id: string;
  papel_snapshot: string;
  assinado_em: Date;
}

interface TestOptions {
  formularioStatus?: string;
  solicitacaoStatus?: string;
  actorId?: string;
  actorPerfil?: string;
  autorId?: string | null;
  assinaturas?: SignatureRow[];
  hasActiveAssignment?: boolean;
  failRequestTransition?: boolean;
  insertConflict?: boolean;
}

function signatureRow(
  userId: string,
  role: string,
  publicId = signatureUuid,
): SignatureRow {
  return {
    assinatura_public_id: publicId,
    usuario_public_id: userId.replace(/^usr_/, ""),
    papel_snapshot: role,
    assinado_em: new Date("2026-11-23T12:30:00.000Z"),
  };
}

function setupRepository(options: TestOptions = {}) {
  const queries: Array<{ text: string; values?: unknown[] }> = [];
  let released = false;
  let insertCount = 0;
  const formId = "42";
  const solicitationId = "31";
  const assistantInternalId = "22";
  const coordinatorInternalId = "19";
  const actorId = options.actorId ?? coordinatorId;
  const actorUuid = actorId.replace(/^usr_/, "");
  const actorInternalId =
    actorId === assistantId ? assistantInternalId : coordinatorInternalId;
  const actorPerfil =
    options.actorPerfil ??
    (actorId === assistantId ? "ASSISTENTE" : "COORDENADOR");
  const authorId = options.autorId === undefined ? assistantId : options.autorId;
  const authorInternalId =
    authorId === assistantId
      ? assistantInternalId
      : authorId
        ? "24"
        : null;
  const assistantPublicId = authorId?.replace(/^usr_/, "") ?? null;

  const client = {
    async query<Row extends QueryResultRow>(
      text: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      queries.push({ text, values });
      let rows: QueryResultRow[] = [];

      if (text.includes("FROM public.formularios AS f")) {
        rows = [
          {
            formulario_id_interno: formId,
            formulario_public_id: formularioUuid,
            formulario_status: options.formularioStatus ?? "EM_PREENCHIMENTO",
            assistente_autor_id_interno: authorInternalId,
            assistente_autor_public_id: assistantPublicId,
            solicitacao_id_interno: solicitationId,
            solicitacao_public_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
            solicitacao_status: options.solicitacaoStatus ?? "EM_PREENCHIMENTO",
            aluno_id_interno: "8",
          },
        ];
      } else if (text.includes("FROM public.usuarios AS u")) {
        rows = [
          {
            usuario_id_interno: actorInternalId,
            usuario_public_id: actorUuid,
            perfil: actorPerfil,
          },
        ];
      } else if (text.includes("FROM public.assinaturas_formulario AS assinatura")) {
        rows = options.assinaturas ?? [];
      } else if (text.includes("FROM public.designacoes AS d")) {
        rows = options.hasActiveAssignment === false
          ? []
          : text.includes("SELECT d.id_assistente::text AS id")
            ? [{ id: assistantInternalId }]
            : [{ "?column?": 1 }];
      } else if (text.startsWith("INSERT INTO public.assinaturas_formulario")) {
        if (options.insertConflict) {
          throw Object.assign(new Error("unique violation"), { code: "23505" });
        }
        insertCount += 1;
        rows = [
          {
            public_id: signatureUuid,
            assinado_em: new Date("2026-11-23T12:40:00.000Z"),
          },
        ];
      } else if (text.startsWith("UPDATE public.solicitacoes")) {
        rows =
          options.failRequestTransition === true
            ? []
            : [{ id_solicitacao: solicitationId }];
      } else if (text.startsWith("UPDATE public.formularios")) {
        rows = [{ id_formulario: formId }];
      }

      return { rows: rows as Row[] };
    },
    release() {
      released = true;
    },
  };
  const pool: FormularioDatabasePool = {
    async query<Row extends QueryResultRow>(): Promise<{ rows: Row[] }> {
      throw new Error("A operação deve usar conexão transacional.");
    },
    async connect() {
      return client;
    },
  };

  return {
    repository: new AssinaturaRepository(pool),
    queries,
    get insertCount() {
      return insertCount;
    },
    get released() {
      return released;
    },
  };
}

function expectApiError(statusCode: number, code: string) {
  return (error: unknown) =>
    error instanceof ApiError &&
    error.statusCode === statusCode &&
    error.code === code;
}

test("coordenação assina primeiro e transiciona formulário e solicitação na mesma transação", async () => {
  const setup = setupRepository();
  const signature = await setup.repository.assinar(formularioId, {
    id: coordinatorId,
    perfil: "COORDENADOR",
  });

  assert.deepEqual(signature, {
    id: signatureId,
    formularioId,
    usuarioId: coordinatorId,
    papel: "COORDENADOR",
    assinadoEm: "2026-11-23T12:40:00.000Z",
  });
  assert.equal(setup.queries[0].text, "BEGIN");
  assert.match(
    setup.queries.find((query) => query.text.includes("FOR UPDATE OF s, f"))
      ?.text ?? "",
    /FOR UPDATE OF s, f/,
  );
  assert.equal(setup.insertCount, 1);
  assert.equal(
    setup.queries.some((query) =>
      query.text.startsWith("UPDATE public.solicitacoes"),
    ),
    true,
  );
  assert.equal(
    setup.queries.some((query) =>
      query.text.startsWith("UPDATE public.formularios"),
    ),
    true,
  );
  assert.equal(
    setup.queries.some((query) =>
      query.text.includes("'ASSINAR_FORMULARIO'"),
    ),
    true,
  );
  assert.equal(setup.queries.at(-1)?.text, "COMMIT");
  assert.equal(setup.released, true);
});

test("assistente autor assina somente após coordenação e com designação ativa", async () => {
  const setup = setupRepository({
    actorId: assistantId,
    formularioStatus: "AGUARDANDO_ASSINATURAS",
    solicitacaoStatus: "AGUARDANDO_ASSINATURAS",
    assinaturas: [signatureRow(coordinatorId, "COORDENADOR")],
  });

  const signature = await setup.repository.assinar(formularioId, {
    id: assistantId,
    perfil: "ASSISTENTE",
  });

  assert.equal(signature.papel, "ASSISTENTE");
  assert.equal(signature.usuarioId, assistantId);
  assert.equal(setup.insertCount, 1);
  assert.equal(
    setup.queries.some((query) =>
      query.text.startsWith("UPDATE public.solicitacoes") &&
      query.text.includes("status = 'APROVADA'"),
    ),
    true,
  );
  assert.equal(
    setup.queries.some((query) =>
      query.text.startsWith("UPDATE public.formularios") &&
      query.text.includes("status = 'APROVADO'"),
    ),
    true,
  );
  assert.equal(
    setup.queries.some((query) => query.text.includes("FROM public.designacoes AS d")),
    true,
  );
  assert.equal(setup.queries.at(-1)?.text, "COMMIT");
});

test("coordenação assina mesmo sem seção preenchida", async () => {
  const setup = setupRepository({ autorId: null });
  await setup.repository.assinar(formularioId, {
    id: coordinatorId,
    perfil: "COORDENADOR",
  });
  assert.equal(
    setup.queries.some((query) => query.text.includes("formulario_secoes")),
    false,
  );
  const assignmentUpdate = setup.queries.find((query) =>
    query.text.startsWith("UPDATE public.formularios") &&
    query.text.includes("COALESCE(id_assistente_autor, $2)"),
  );
  assert.deepEqual(assignmentUpdate?.values, ["42", "22"]);
  assert.equal(setup.queries.at(-1)?.text, "COMMIT");
});

test("rejeita assistente fora da ordem e assinatura duplicada", async (t) => {
  await t.test("assistente sem assinatura da coordenação", async () => {
    const setup = setupRepository({
      actorId: assistantId,
      formularioStatus: "AGUARDANDO_ASSINATURAS",
      solicitacaoStatus: "AGUARDANDO_ASSINATURAS",
    });

    await assert.rejects(
      setup.repository.assinar(formularioId, {
        id: assistantId,
        perfil: "ASSISTENTE",
      }),
      expectApiError(409, "ORDEM_ASSINATURA_INVALIDA"),
    );
    assert.equal(setup.insertCount, 0);
    assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
  });

  await t.test("ator que já assinou", async () => {
    const setup = setupRepository({
      assinaturas: [signatureRow(coordinatorId, "COORDENADOR")],
    });

    await assert.rejects(
      setup.repository.assinar(formularioId, {
        id: coordinatorId,
        perfil: "COORDENADOR",
      }),
      expectApiError(409, "ASSINATURA_DUPLICADA"),
    );
    assert.equal(setup.insertCount, 0);
    assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
  });
});

test("reverte assinatura quando a transição da solicitação falha", async () => {
  const setup = setupRepository({ failRequestTransition: true });

  await assert.rejects(
    setup.repository.assinar(formularioId, {
      id: coordinatorId,
      perfil: "COORDENADOR",
    }),
    expectApiError(409, "TRANSICAO_SOLICITACAO_INVALIDA"),
  );

  assert.equal(setup.insertCount, 1);
  assert.equal(
    setup.queries.some((query) =>
      query.text.startsWith("UPDATE public.formularios"),
    ),
    false,
  );
  assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
});

test("revalida perfil e designação dentro da transação", async (t) => {
  await t.test("perfil atual diferente do ator autenticado", async () => {
    const setup = setupRepository({ actorPerfil: "ASSISTENTE" });

    await assert.rejects(
      setup.repository.assinar(formularioId, {
        id: coordinatorId,
        perfil: "COORDENADOR",
      }),
      expectApiError(403, "PERMISSAO_NEGADA"),
    );
    assert.equal(setup.insertCount, 0);
    assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
  });

  await t.test("designação encerrada antes da assinatura do assistente", async () => {
    const setup = setupRepository({
      actorId: assistantId,
      formularioStatus: "AGUARDANDO_ASSINATURAS",
      solicitacaoStatus: "AGUARDANDO_ASSINATURAS",
      assinaturas: [signatureRow(coordinatorId, "COORDENADOR")],
      hasActiveAssignment: false,
    });

    await assert.rejects(
      setup.repository.assinar(formularioId, {
        id: assistantId,
        perfil: "ASSISTENTE",
      }),
      expectApiError(403, "DESIGNACAO_INATIVA"),
    );
    assert.equal(setup.insertCount, 0);
    assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
  });
});

test("traduz conflito da constraint de unicidade para erro de domínio", async () => {
  const setup = setupRepository({ insertConflict: true });

  await assert.rejects(
    setup.repository.assinar(formularioId, {
      id: coordinatorId,
      perfil: "COORDENADOR",
    }),
    expectApiError(409, "ASSINATURA_DUPLICADA"),
  );

  assert.equal(setup.insertCount, 0);
  assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
});

test("assistente finaliza o formulário atomicamente após a assinatura da coordenação", async () => {
  const setup = setupRepository({
    actorId: assistantId,
    formularioStatus: "AGUARDANDO_ASSINATURAS",
    solicitacaoStatus: "AGUARDANDO_ASSINATURAS",
    assinaturas: [signatureRow(coordinatorId, "COORDENADOR")],
  });

  await setup.repository.assinar(formularioId, {
    id: assistantId,
    perfil: "ASSISTENTE",
  });

  const formUpdate = setup.queries.findIndex((query) =>
    query.text.startsWith("UPDATE public.formularios") &&
    query.text.includes("status = 'APROVADO'"),
  );
  const requestUpdate = setup.queries.findIndex((query) =>
    query.text.startsWith("UPDATE public.solicitacoes") &&
    query.text.includes("status = 'APROVADA'"),
  );
  assert.ok(formUpdate > 0);
  assert.ok(requestUpdate > formUpdate);
  assert.equal(
    setup.queries.some((query) => query.text.includes("'ASSINAR_FORMULARIO'")),
    true,
  );
  assert.equal(setup.queries.at(-1)?.text, "COMMIT");
});

test("reverte assinatura final se a transição da solicitação falhar", async () => {
  const setup = setupRepository({
    actorId: assistantId,
    formularioStatus: "AGUARDANDO_ASSINATURAS",
    solicitacaoStatus: "AGUARDANDO_ASSINATURAS",
    assinaturas: [signatureRow(coordinatorId, "COORDENADOR")],
    failRequestTransition: true,
  });

  await assert.rejects(
    setup.repository.assinar(formularioId, {
      id: assistantId,
      perfil: "ASSISTENTE",
    }),
    expectApiError(409, "TRANSICAO_SOLICITACAO_INVALIDA"),
  );

  assert.ok(setup.queries.some((query) =>
    query.text.startsWith("UPDATE public.formularios") &&
    query.text.includes("status = 'APROVADO'"),
  ));
  assert.equal(setup.queries.at(-1)?.text, "ROLLBACK");
});
