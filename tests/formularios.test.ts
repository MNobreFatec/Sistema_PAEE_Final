import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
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
import { ApiError } from "../src/errors/ApiError.js";
import {
  FormularioRepository,
  type FormularioAccessContext,
  type FormularioDatabasePool,
  type FormularioStore,
} from "../src/repositories/formulario.repository.js";
import { FormularioService } from "../src/services/formulario.service.js";

const conteudoValido = {
  nota: 4,
  comentario: "Texto livre sobre o aspecto avaliado.",
};
const formularioPublicId = "frm_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const formularioUuid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const coordenadorPublicId = "usr_11111111-1111-4111-8111-111111111111";
const coordenadorUuid = "11111111-1111-4111-8111-111111111111";
const assistentePublicId = "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

type QueryHandler = (
  queryText: string,
  values?: unknown[],
) => QueryResultRow[] | Promise<QueryResultRow[]>;

function createFormularioPool(
  onPoolQuery: QueryHandler,
  onClientQuery: QueryHandler,
  onRelease?: () => void,
): FormularioDatabasePool {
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

function formularioAccessRow() {
  return {
    formulario_id_interno: "42",
    formulario_public_id: formularioUuid,
    formulario_status: "RASCUNHO",
    solicitacao_public_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    aluno_public_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    criado_por_public_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    categoria_deficiencia: "AUTISMO",
    ator_id_interno: "19",
    criado_em: new Date("2026-11-23T12:00:00.000Z"),
    atualizado_em: new Date("2026-11-23T12:00:00.000Z"),
  };
}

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
    EM_PREENCHIMENTO: ["APROVADO"],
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

test("repositório restringe o formulário à coordenação", async () => {
  let queryText = "";
  let queryValues: unknown[] | undefined;
  const repository = new FormularioRepository(
    createFormularioPool(
      async (text, values) => {
        queryText = text;
        queryValues = values;
        return [formularioAccessRow()];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  assert.equal(
    await repository.findAccessContext(
      "sol_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      assistentePublicId,
      "ASSISTENTE",
    ),
    null,
  );
  assert.equal(queryText, "");

  const context = await repository.findAccessContext(
    formularioPublicId,
    coordenadorPublicId,
    "COORDENADOR",
  );
  assert.equal(context?.categoriaDeficiencia, "AUTISMO");
  assert.equal(context?.alunoId, "alu_dddddddd-dddd-4ddd-8ddd-dddddddddddd");
  assert.match(queryText, /tipo_ator\.codigo = 'COORDENADOR'/);
  assert.doesNotMatch(queryText, /public\.designacoes|id_assistente_autor/);
  assert.deepEqual(queryValues, [formularioUuid, coordenadorUuid]);
});

test("listagem da coordenação não depende de designações", async () => {
  let queryText = "";
  let queryValues: unknown[] | undefined;
  const repository = new FormularioRepository(
    createFormularioPool(
      async (text, values) => {
        queryText = text;
        queryValues = values;
        return [
          {
            formulario_public_id: formularioUuid,
            solicitacao_public_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            formulario_status: "EM_PREENCHIMENTO",
            criado_em: new Date("2026-11-23T12:00:00.000Z"),
            atualizado_em: new Date("2026-11-23T12:15:00.000Z"),
          },
        ];
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  const items = await repository.listForUser(
    coordenadorPublicId,
    "COORDENADOR",
  );

  assert.match(queryText, /tipo_ator\.codigo = 'COORDENADOR'/);
  assert.doesNotMatch(queryText, /public\.designacoes|id_assistente_autor/);
  assert.match(queryText, /ORDER BY f\.criado_em DESC/);
  assert.deepEqual(queryValues, [coordenadorUuid]);
  assert.deepEqual(items, [
    {
      id: formularioPublicId,
      solicitacaoId: "sol_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      status: "EM_PREENCHIMENTO",
      criadoEm: "2026-11-23T12:00:00.000Z",
      atualizadoEm: "2026-11-23T12:15:00.000Z",
    },
  ]);
});

test("leitura autorizada mapeia seções e metadados sem expor o caminho do Storage", async () => {
  const repository = new FormularioRepository(
    createFormularioPool(
      async (queryText) => {
        if (queryText.includes("FROM public.formularios AS f")) {
          return [formularioAccessRow()];
        }
        if (queryText.includes("FROM public.formulario_secoes AS secao")) {
          return [
            {
              nome_secao: "socializacao",
              conteudo: conteudoValido,
              atualizado_por_public_id: coordenadorUuid,
              atualizado_em: new Date("2026-11-23T12:15:00.000Z"),
            },
          ];
        }
        if (queryText.includes("FROM public.assinaturas_formulario AS assinatura")) {
          return [
            {
              public_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
              usuario_public_id: coordenadorUuid,
              papel_snapshot: "COORDENADOR",
              assinado_em: new Date("2026-11-23T12:20:00.000Z"),
            },
          ];
        }
        if (queryText.includes("FROM public.anexos_formulario")) {
          return [
            {
              public_id: "11111111-2222-4222-8222-333333333333",
              nome_original: "documento.pdf",
              content_type: "application/pdf",
              tamanho_bytes: "2048",
              enviado_em: new Date("2026-11-23T12:25:00.000Z"),
            },
          ];
        }
        throw new Error(`Consulta inesperada: ${queryText}`);
      },
      async () => {
        throw new Error("Conexão transacional não esperada neste teste.");
      },
    ),
  );

  const detail = await repository.findById(
    formularioPublicId,
    coordenadorPublicId,
    "COORDENADOR",
  );

  assert.equal(detail?.id, formularioPublicId);
  assert.equal(detail?.secoes[0].nome, "socializacao");
  assert.equal(detail?.assinaturas[0].papel, "COORDENADOR");
  assert.equal(detail?.anexo?.id, "ane_11111111-2222-4222-8222-333333333333");
  assert.equal(
    "storagePath" in (detail?.anexo ?? {}),
    false,
  );
});

test("gravação bloqueia o formulário, valida assinaturas e salva na mesma transação", async () => {
  const queries: Array<{ text: string; values?: unknown[] }> = [];
  let released = false;
  const repository = new FormularioRepository(
    createFormularioPool(
      async () => {
        throw new Error("A gravação deve usar conexão transacional.");
      },
      async (text, values) => {
        queries.push({ text, values });
        if (text.includes("FROM public.formularios AS f")) {
          return [formularioAccessRow()];
        }
        if (text.startsWith("SELECT 1")) {
          return [];
        }
        if (text.startsWith("INSERT INTO public.formulario_secoes")) {
          return [
            {
              nome_secao: "socializacao",
              conteudo: conteudoValido,
              atualizado_em: new Date("2026-11-23T12:30:00.000Z"),
            },
          ];
        }
        if (text.startsWith("UPDATE public.formularios")) {
          return [{ id_formulario: "42" }];
        }
        return [];
      },
      () => {
        released = true;
      },
    ),
  );

  const section = await repository.saveSection(
    formularioPublicId,
    coordenadorPublicId,
    "AUTISMO",
    {
      nome: "socializacao",
      conteudo: conteudoValido,
    },
  );

  assert.equal(section.nome, "socializacao");
  assert.equal(section.atualizadoPor, coordenadorPublicId);
  assert.equal(queries[0].text, "BEGIN");
  assert.equal(queries.at(-1)?.text, "COMMIT");
  assert.equal(
    queries.some((query) => query.text.includes("FOR UPDATE OF f")),
    true,
  );
  const insert = queries.find((query) =>
    query.text.startsWith("INSERT INTO public.formulario_secoes"),
  );
  assert.deepEqual(insert?.values, [
    "42",
    "socializacao",
    JSON.stringify(conteudoValido),
    "19",
  ]);
  const formUpdate = queries.find((query) =>
    query.text.startsWith("UPDATE public.formularios"),
  );
  assert.doesNotMatch(formUpdate?.text ?? "", /id_assistente_autor/);
  assert.equal(released, true);
});

test("gravação reverte e não atualiza a seção quando já há assinatura", async () => {
  const queries: string[] = [];
  const repository = new FormularioRepository(
    createFormularioPool(
      async () => {
        throw new Error("A gravação deve usar conexão transacional.");
      },
      async (text) => {
        queries.push(text);
        if (text.includes("FROM public.formularios AS f")) {
          return [formularioAccessRow()];
        }
        if (text.startsWith("SELECT 1")) {
          return [{ "?column?": 1 }];
        }
        return [];
      },
    ),
  );

  await assert.rejects(
    repository.saveSection(
      formularioPublicId,
      coordenadorPublicId,
      "AUTISMO",
      {
        nome: "socializacao",
        conteudo: conteudoValido,
      },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 409 &&
      error.code === "FORMULARIO_BLOQUEADO",
  );
  assert.equal(
    queries.some((query) =>
      query.startsWith("INSERT INTO public.formulario_secoes"),
    ),
    false,
  );
  assert.equal(queries.at(-1), "ROLLBACK");
});

test("formulários são exclusivos da coordenação", async () => {
  let repositoryCalls = 0;
  const store: FormularioStore = {
    async listForUser() {
      return [];
    },
    async findAccessContext() {
      repositoryCalls += 1;
      return null;
    },
    async findById() {
      repositoryCalls += 1;
      return null;
    },
    async saveSection() {
      repositoryCalls += 1;
      throw new Error("Gravação não esperada neste teste.");
    },
  };
  const service = new FormularioService(store, {
    async assinar() {
      throw new Error("Assinatura não esperada neste teste.");
    },
  });

  await assert.rejects(
    service.obter("frm_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", {
      id: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      perfil: "ALUNO",
    }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  assert.throws(
    () => service.listar({
      id: assistentePublicId,
      perfil: "ASSISTENTE",
    }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  assert.equal(repositoryCalls, 0);
});

test("edição valida o aspecto pela categoria e só persiste conteúdo autorizado", async () => {
  const context: FormularioAccessContext = {
    idInterno: "42",
    formularioId: "frm_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    solicitacaoId: "sol_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    alunoId: "alu_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    criadoPor: "usr_dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    status: "RASCUNHO",
    categoriaDeficiencia: "AUTISMO",
    atorInternoId: "19",
  };
  let saved: unknown;
  const store: FormularioStore = {
    async listForUser() {
      return [];
    },
    async findAccessContext() {
      return context;
    },
    async findById() {
      return null;
    },
    async saveSection(_formularioId, actorId, category, section) {
      saved = { actorId, category, section };
      return {
        ...section,
        atualizadoPor: actorId,
        atualizadoEm: "2026-11-23T12:00:00.000Z",
      };
    },
  };
  const service = new FormularioService(store, {
    async assinar() {
      throw new Error("Assinatura não esperada neste teste.");
    },
  });
  const actor = {
    id: coordenadorPublicId,
    perfil: "COORDENADOR" as const,
  };

  await assert.rejects(
    service.salvarSecao(
      context.formularioId,
      "adaptacao_ambiente",
      conteudoValido,
      actor,
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "VALIDACAO_ERRO",
  );
  assert.equal(saved, undefined);

  const section = await service.salvarSecao(
    context.formularioId,
    "socializacao",
    { nota: 5, comentario: "  Avaliação textual.  " },
    actor,
  );
  assert.equal(section.nome, "socializacao");
  assert.deepEqual(section.conteudo, {
    nota: 5,
    comentario: "Avaliação textual.",
  });
  assert.deepEqual(saved, {
    actorId: actor.id,
    category: "AUTISMO",
    section: {
      nome: "socializacao",
      conteudo: { nota: 5, comentario: "Avaliação textual." },
    },
  });

  await assert.rejects(
    service.salvarSecao(
      context.formularioId,
      "socializacao",
      conteudoValido,
      { id: assistentePublicId, perfil: "ASSISTENTE" },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
});
