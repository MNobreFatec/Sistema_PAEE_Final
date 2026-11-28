import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { QueryResultRow } from "pg";
import { test } from "node:test";
import { ApiError } from "../src/errors/ApiError.js";
import type { FormularioDetalhe } from "../src/models/Formulario.js";
import type { AnexoFormularioPersistido } from "../src/models/Anexo.js";
import type {
  FormularioDatabasePool,
  FormularioQueryClient,
} from "../src/repositories/formulario.repository.js";
import {
  AnexoRepository,
  type SaveAnexoMetadataInput,
} from "../src/repositories/anexo.repository.js";
import { AnexoService } from "../src/services/anexo.service.js";
import type { FormularioAtor } from "../src/services/formulario.service.js";
import { SupabasePrivateObjectStorage } from "../src/storage/supabasePrivateObjectStorage.js";
import type { PrivateObjectStorage } from "../src/storage/privateObjectStorage.js";

const formularioId = "frm_11111111-1111-4111-8111-111111111111";
const actorId = "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const anexoId = "ane_22222222-2222-4222-8222-222222222222";
const actor: FormularioAtor = { id: actorId, perfil: "COORDENADOR" };
const pdf = Buffer.from("%PDF-1.7\nsynthetic");
const storageBucket = "paee-documentos";

function createFormulario(
  overrides: Partial<FormularioDetalhe> = {},
): FormularioDetalhe {
  return {
    id: formularioId,
    solicitacaoId: "sol_33333333-3333-4333-8333-333333333333",
    status: "EM_PREENCHIMENTO",
    criadoEm: "2026-11-23T12:00:00.000Z",
    atualizadoEm: "2026-11-23T12:00:00.000Z",
    secoes: [],
    assinaturas: [],
    anexo: null,
    ...overrides,
  };
}

function createPersistedAnexo(
  overrides: Partial<AnexoFormularioPersistido> = {},
): AnexoFormularioPersistido {
  return {
    id: anexoId,
    formularioId,
    enviadoPor: actorId,
    storageBucket,
    storagePath: `${formularioId.slice(4)}/new-object.pdf`,
    nomeOriginal: "laudo.pdf",
    contentType: "application/pdf",
    tamanhoBytes: String(pdf.length),
    sha256: createHash("sha256").update(pdf).digest("hex"),
    enviadoEm: "2026-11-23T12:50:00.000Z",
    ...overrides,
  };
}

function createService(options: {
  form?: FormularioDetalhe;
  saved?: {
    anexo: AnexoFormularioPersistido;
    objetoAnterior: { storageBucket: string; storagePath: string } | null;
  };
  saveError?: Error;
} = {}) {
  const calls = {
    puts: [] as string[],
    removes: [] as string[],
    gets: [] as string[],
    saveInputs: [] as SaveAnexoMetadataInput[],
    findInputs: [] as Array<[string, string]>,
  };
  const storage: PrivateObjectStorage = {
    async put(path) {
      calls.puts.push(path);
    },
    async remove(path) {
      calls.removes.push(path);
    },
    async get(path) {
      calls.gets.push(path);
      return pdf;
    },
  };
  const repository = {
    async saveMetadata(input: SaveAnexoMetadataInput) {
      calls.saveInputs.push(input);
      if (options.saveError) {
        throw options.saveError;
      }
      return (
        options.saved ?? {
          anexo: createPersistedAnexo(),
          objetoAnterior: null,
        }
      );
    },
    async findByIdAndForm(id: string, idFormulario: string) {
      calls.findInputs.push([id, idFormulario]);
      return createPersistedAnexo();
    },
  };
  const formularios = {
    async obter() {
      return options.form ?? createFormulario();
    },
  };

  return {
    calls,
    service: new AnexoService(
      storage,
      repository,
      formularios,
      storageBucket,
    ),
  };
}

test("upload valida o PDF antes de gravar e persiste metadados sem expor o caminho", async () => {
  const { calls, service } = createService();
  const invalidFiles = [
    {
      buffer: Buffer.from("not a PDF"),
      originalname: "laudo.pdf",
      mimetype: "application/pdf",
    },
    {
      buffer: pdf,
      originalname: "laudo.pdf",
      mimetype: "application/octet-stream",
    },
    {
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
      originalname: "laudo.pdf",
      mimetype: "application/pdf",
    },
  ];
  for (const file of invalidFiles) {
    await assert.rejects(
      service.upload(formularioId, actor, file),
      (error: unknown) =>
        error instanceof ApiError && error.code === "ARQUIVO_INVALIDO",
    );
  }
  assert.equal(calls.puts.length, 0);
  assert.equal(calls.saveInputs.length, 0);

  const uploaded = await service.upload(formularioId, actor, {
    buffer: pdf,
    originalname: "laudo.pdf",
    mimetype: "application/pdf",
  });
  assert.match(
    calls.puts[0] ?? "",
    /^frm_[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/,
  );
  assert.equal(calls.saveInputs[0]?.storageBucket, storageBucket);
  assert.equal(calls.saveInputs[0]?.storagePath, calls.puts[0]);
  assert.equal(
    calls.saveInputs[0]?.sha256,
    createHash("sha256").update(pdf).digest("hex"),
  );
  assert.equal(calls.saveInputs[0]?.tamanhoBytes, pdf.length);
  assert.equal(uploaded.nomeOriginal, "laudo.pdf");
  assert.equal("storagePath" in uploaded, false);
});

test("upload compensa falha de metadados e remove objeto anterior só após substituir", async () => {
  const saveError = new Error("metadata insert failed");
  const failed = createService({ saveError });
  await assert.rejects(
    failed.service.upload(formularioId, actor, {
      buffer: pdf,
      originalname: "laudo.pdf",
      mimetype: "application/pdf",
    }),
    saveError,
  );
  assert.equal(failed.calls.puts.length, 1);
  assert.deepEqual(failed.calls.removes, [failed.calls.puts[0]]);

  const previous = {
    storageBucket,
    storagePath: `${formularioId.slice(4)}/old-object.pdf`,
  };
  const replaced = createService({
    saved: {
      anexo: createPersistedAnexo(),
      objetoAnterior: previous,
    },
  });
  await replaced.service.upload(formularioId, actor, {
    buffer: pdf,
    originalname: "laudo.pdf",
    mimetype: "application/pdf",
  });
  assert.deepEqual(replaced.calls.removes, [previous.storagePath]);
});

test("upload bloqueia perfil, estado ou assinatura incompatível antes do Storage", async () => {
  const { calls, service } = createService({
    form: createFormulario({ status: "AGUARDANDO_ASSINATURAS" }),
  });
  await assert.rejects(
    service.upload(formularioId, actor, {
      buffer: pdf,
      originalname: "laudo.pdf",
      mimetype: "application/pdf",
    }),
    (error: unknown) =>
      error instanceof ApiError && error.statusCode === 409,
  );
  assert.equal(calls.puts.length, 0);

  const assistantAttempt = createService();
  await assert.rejects(
    assistantAttempt.service.upload(
      formularioId,
      { id: actorId, perfil: "ASSISTENTE" },
      {
        buffer: pdf,
        originalname: "laudo.pdf",
        mimetype: "application/pdf",
      },
    ),
    (error: unknown) =>
      error instanceof ApiError && error.statusCode === 403,
  );
  assert.equal(assistantAttempt.calls.puts.length, 0);

  const signedByCurrentActor = createService({
    form: createFormulario({
      status: "AGUARDANDO_ASSINATURAS",
      assinaturas: [{
        id: "asi_44444444-4444-4444-8444-444444444444",
        formularioId,
        usuarioId: actorId,
        papel: "COORDENADOR",
        assinadoEm: "2026-11-23T12:00:00.000Z",
      }],
    }),
  });
  await signedByCurrentActor.service.upload(formularioId, actor, {
    buffer: pdf,
    originalname: "assinado.pdf",
    mimetype: "application/pdf",
  });
  assert.equal(signedByCurrentActor.calls.puts.length, 1);

  const unauthorized = createService();
  await assert.rejects(
    unauthorized.service.upload(
      formularioId,
      { ...actor, perfil: "ALUNO" },
      {
        buffer: pdf,
        originalname: "laudo.pdf",
        mimetype: "application/pdf",
      },
    ),
    (error: unknown) =>
      error instanceof ApiError && error.statusCode === 403,
  );
  assert.equal(unauthorized.calls.puts.length, 0);
});

test("download autoriza o formulário antes de buscar o anexo ou o objeto privado", async () => {
  let storageReads = 0;
  const storage: PrivateObjectStorage = {
    async put() {},
    async remove() {},
    async get() {
      storageReads += 1;
      return pdf;
    },
  };
  const repository = {
    async saveMetadata() {
      throw new Error("save não esperado");
    },
    async findByIdAndForm() {
      return createPersistedAnexo({
        nomeOriginal: "laudo\nprivado.pdf",
      });
    },
  };
  const service = new AnexoService(
    storage,
    repository,
    {
      async obter() {
        throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
      },
    },
    storageBucket,
  );
  await assert.rejects(
    service.download(formularioId, anexoId, actor),
    (error: unknown) =>
      error instanceof ApiError && error.statusCode === 403,
  );
  assert.equal(storageReads, 0);

  const authorized = createService();
  const result = await authorized.service.download(
    formularioId,
    anexoId,
    actor,
  );
  assert.deepEqual(authorized.calls.findInputs, [[anexoId, formularioId]]);
  assert.deepEqual(authorized.calls.gets, [
    createPersistedAnexo().storagePath,
  ]);
  assert.equal(result.filename, "laudo.pdf");
  assert.deepEqual(result.file, pdf);
  assert.equal(result.contentType, "application/pdf");
});

test("download não lê Storage quando o bucket do metadado diverge da configuração", async () => {
  let storageReads = 0;
  const service = new AnexoService(
    {
      async put() {},
      async remove() {},
      async get() {
        storageReads += 1;
        return pdf;
      },
    },
    {
      async saveMetadata() {
        throw new Error("save não esperado");
      },
      async findByIdAndForm() {
        return createPersistedAnexo({ storageBucket: "unexpected-bucket" });
      },
    },
    {
      async obter() {
        return createFormulario();
      },
    },
    storageBucket,
  );

  await assert.rejects(
    service.download(formularioId, anexoId, actor),
    (error: unknown) =>
      error instanceof ApiError && error.code === "ANEXO_INCONSISTENTE",
  );
  assert.equal(storageReads, 0);
});

test("repositório grava metadados sob lock e não permite atuação do assistente", async () => {
  const queries: string[] = [];
  let latestSignature: QueryResultRow | undefined;
  let formularioStatus = "EM_PREENCHIMENTO";
  let solicitacaoStatus = "EM_PREENCHIMENTO";
  let invalidContentType = false;
  let released = false;
  const client: FormularioQueryClient = {
    async query<Row extends QueryResultRow>(sql: string) {
      queries.push(sql);
      let rows: QueryResultRow[] = [];
      if (sql.includes("FOR UPDATE OF s, f")) {
        rows = [
          {
            formulario_id_interno: "form-internal",
            formulario_public_id: formularioId.slice(4),
            formulario_status: formularioStatus,
            assistente_autor_id_interno: null,
            solicitacao_id_interno: "request-internal",
            solicitacao_status: solicitacaoStatus,
            aluno_id_interno: "student-internal",
          },
        ];
      } else if (sql.includes("FOR UPDATE OF u")) {
        rows = [
          {
            usuario_id_interno: "actor-internal",
            usuario_public_id: actorId.slice(4),
            perfil: "COORDENADOR",
          },
        ];
      } else if (sql.includes("public.assinaturas_formulario")) {
        rows = latestSignature ? [latestSignature] : [];
      } else if (sql.includes("FROM public.anexos_formulario")) {
        rows = [
          {
            storage_bucket: storageBucket,
            storage_path: `${formularioId.slice(4)}/old-object.pdf`,
          },
        ];
      } else if (sql.includes("INSERT INTO public.anexos_formulario")) {
        rows = [
          {
            anexo_public_id: anexoId.slice(4),
            formulario_public_id: formularioId.slice(4),
            enviado_por_public_id: actorId.slice(4),
            storage_bucket: storageBucket,
            storage_path: `${formularioId.slice(4)}/new-object.pdf`,
            nome_original: "laudo.pdf",
            content_type: invalidContentType
              ? "application/octet-stream"
              : "application/pdf",
            tamanho_bytes: String(pdf.length),
            sha256: "a".repeat(64),
            enviado_em: new Date("2026-11-23T12:50:00.000Z"),
          },
        ];
      }
      return { rows: rows as Row[] };
    },
    release() {
      released = true;
    },
  };
  const pool: FormularioDatabasePool = {
    async connect() {
      return client;
    },
    async query<Row extends QueryResultRow>() {
      return { rows: [] as Row[] };
    },
  };
  const repository = new AnexoRepository(pool);
  const input: SaveAnexoMetadataInput = {
    formularioId,
    actorId,
    perfil: "COORDENADOR",
    storageBucket,
    storagePath: `${formularioId.slice(4)}/new-object.pdf`,
    nomeOriginal: "laudo.pdf",
    contentType: "application/pdf",
    tamanhoBytes: pdf.length,
    sha256: "a".repeat(64),
  };

  const saved = await repository.saveMetadata(input);
  assert.equal(saved.anexo.id, anexoId);
  assert.deepEqual(saved.objetoAnterior, {
    storageBucket,
    storagePath: `${formularioId.slice(4)}/old-object.pdf`,
  });
  const beginIndex = queries.findIndex((query) => query === "BEGIN");
  const formLockIndex = queries.findIndex((query) =>
    query.includes("FOR UPDATE OF s, f"),
  );
  assert.ok(beginIndex < formLockIndex);
  assert.ok(
    queries.some((query) => query.includes("ON CONFLICT (id_formulario)")),
  );
  assert.equal(queries.at(-1), "COMMIT");
  assert.equal(released, true);

  latestSignature = {
    usuario_id_interno: "actor-internal",
    papel_snapshot: "COORDENADOR",
  };
  formularioStatus = "AGUARDANDO_ASSINATURAS";
  solicitacaoStatus = "AGUARDANDO_ASSINATURAS";
  queries.length = 0;
  released = false;
  const submittedAfterSignature = await repository.saveMetadata(input);
  assert.equal(submittedAfterSignature.anexo.id, anexoId);
  assert.equal(queries.at(-1), "COMMIT");

  latestSignature = {
    usuario_id_interno: "coordinator-internal",
    papel_snapshot: "COORDENADOR",
  };
  queries.length = 0;
  released = false;
  await assert.rejects(
    repository.saveMetadata(input),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === "FORMULARIO_BLOQUEADO",
  );
  assert.equal(queries.some((query) => query.includes("INSERT INTO")), false);
  assert.equal(queries.at(-1), "ROLLBACK");
  assert.equal(released, true);

  latestSignature = undefined;
  formularioStatus = "EM_PREENCHIMENTO";
  solicitacaoStatus = "EM_PREENCHIMENTO";
  invalidContentType = true;
  queries.length = 0;
  released = false;
  await assert.rejects(
    repository.saveMetadata(input),
    /Tipo de anexo de formulário desconhecido/,
  );
  assert.equal(queries.at(-1), "ROLLBACK");
  assert.equal(released, true);
});

test("adaptador de Storage usa autenticação de servidor e rejeita caminhos inválidos", async () => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const storage = new SupabasePrivateObjectStorage(
    {
      url: "https://example.supabase.co/",
      serviceRoleKey: "server-only-key",
      bucket: storageBucket,
    },
    async (input, init) => {
      requests.push({ url: String(input), init: init ?? {} });
      return new Response(pdf, { status: 200 });
    },
  );

  await storage.put(
    `${formularioId.slice(4)}/new-object.pdf`,
    pdf,
    { contentType: "application/pdf" },
  );
  assert.equal(requests[0]?.init?.method, "POST");
  assert.equal(
    (requests[0]?.init?.headers as Record<string, string>).authorization,
    "Bearer server-only-key",
  );
  assert.equal(
    requests[0]?.url,
    `https://example.supabase.co/storage/v1/object/${storageBucket}/${formularioId.slice(4)}/new-object.pdf`,
  );

  const nestedObjectPath = "solicitacoes/request-id/file-id.pdf";
  await storage.put(nestedObjectPath, pdf, {
    contentType: "application/pdf",
  });
  assert.equal(
    requests[1]?.url,
    `https://example.supabase.co/storage/v1/object/${storageBucket}/${nestedObjectPath}`,
  );

  await assert.rejects(storage.get("../outside.pdf"), (error: unknown) =>
    error instanceof ApiError && error.code === "CAMINHO_STORAGE_INVALIDO",
  );
  await assert.rejects(
    storage.get("solicitacoes/../outside.pdf"),
    (error: unknown) =>
      error instanceof ApiError && error.code === "CAMINHO_STORAGE_INVALIDO",
  );
  assert.equal(requests.length, 2);
});

test("adaptador de Storage não expõe erros remotos, credenciais ou caminhos", async () => {
  const sensitiveValues = [
    "https://example.supabase.co",
    "server-only-key",
    `${formularioId.slice(4)}/private.pdf`,
    "remote-secret-error",
  ];
  const storage = new SupabasePrivateObjectStorage(
    {
      url: "https://example.supabase.co",
      serviceRoleKey: "server-only-key",
      bucket: storageBucket,
    },
    async () =>
      new Response("remote-secret-error", {
        status: 403,
      }),
  );

  await assert.rejects(
    storage.get(`${formularioId.slice(4)}/private.pdf`),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.statusCode, 503);
      assert.equal(error.code, "STORAGE_INDISPONIVEL");
      for (const sensitiveValue of sensitiveValues) {
        assert.equal(error.message.includes(sensitiveValue), false);
      }
      return true;
    },
  );

  const unavailable = new SupabasePrivateObjectStorage({
    bucket: storageBucket,
  });
  await assert.rejects(
    unavailable.get(`${formularioId.slice(4)}/private.pdf`),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 503 &&
      error.code === "STORAGE_INDISPONIVEL",
  );
});
