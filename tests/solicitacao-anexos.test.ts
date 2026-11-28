import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { ApiError } from "../src/errors/ApiError.js";
import type { AnexoSolicitacaoPersistido } from "../src/models/AnexoSolicitacao.js";
import type {
  SolicitacaoDetalhe,
  StatusSolicitacao,
} from "../src/models/Solicitacao.js";
import type {
  AnexoSolicitacaoStore,
  NovoAnexoSolicitacao,
} from "../src/repositories/anexo-solicitacao.repository.js";
import type { PrivateObjectStorage } from "../src/storage/privateObjectStorage.js";
import { SolicitacaoAnexoService } from "../src/services/solicitacao-anexo.service.js";

const solicitacaoId = "sol_11111111-1111-4111-8111-111111111111";
const alunoId = "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const coordenadorId = "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const anexoId = "ans_22222222-2222-4222-8222-222222222222";
const bucket = "paee-documentos";
const pdf = Buffer.from("%PDF-1.7\nsynthetic");

function anexo(
  overrides: Partial<AnexoSolicitacaoPersistido> = {},
): AnexoSolicitacaoPersistido {
  return {
    id: anexoId,
    solicitacaoId,
    enviadoPor: alunoId,
    nomeOriginal: "laudo.pdf",
    contentType: "application/pdf",
    tamanhoBytes: String(pdf.length),
    enviadoEm: "2026-11-24T12:00:00.000Z",
    storageBucket: bucket,
    storagePath: "solicitacoes/request/file.pdf",
    sha256: createHash("sha256").update(pdf).digest("hex"),
    ...overrides,
  };
}

function createService(options: {
  status?: StatusSolicitacao;
  documentosEditaveis?: boolean;
  saveError?: Error;
} = {}) {
  const calls = {
    stored: [] as string[],
    removed: [] as string[],
    downloaded: [] as string[],
    uploads: [] as NovoAnexoSolicitacao[][],
    deleted: [] as string[],
  };
  const storage: PrivateObjectStorage = {
    async put(path) {
      calls.stored.push(path);
    },
    async remove(path) {
      calls.removed.push(path);
    },
    async get(path) {
      calls.downloaded.push(path);
      return pdf;
    },
  };
  const repository: AnexoSolicitacaoStore = {
    async salvarVarios(_id, _ator, files) {
      calls.uploads.push(files);
      if (options.saveError) throw options.saveError;
      return files.map((file) => anexo({
        nomeOriginal: file.nomeOriginal,
        tamanhoBytes: String(file.tamanhoBytes),
        storagePath: file.storagePath,
        storageBucket: file.storageBucket,
      }));
    },
    async listar() {
      return [anexo()];
    },
    async localizar() {
      return anexo();
    },
    async remover() {
      calls.deleted.push(anexoId);
      return anexo();
    },
  };
  const solicitacoes = {
    async obter(): Promise<SolicitacaoDetalhe> {
      return {
        id: solicitacaoId,
        alunoId: "alu_33333333-3333-4333-8333-333333333333",
        alunoNome: "Aluno Teste",
        matricula: "TESTE-001",
        categoriaFuncional: "AUTISMO",
        motivo: "Apoio nas atividades",
        status: options.status ?? "ABERTA",
        criadoEm: "2026-11-24T12:00:00.000Z",
        atualizadoEm: "2026-11-24T12:00:00.000Z",
        formularioId: "frm_44444444-4444-4444-8444-444444444444",
        deficiencia: null,
        documentosEditaveis:
          options.documentosEditaveis ??
          options.status !== "EM_PREENCHIMENTO",
      };
    },
  };

  return {
    calls,
    service: new SolicitacaoAnexoService(
      storage,
      repository,
      solicitacoes,
      bucket,
    ),
  };
}

const files = [
  { buffer: pdf, originalname: "laudo.pdf", mimetype: "application/pdf" },
  { buffer: pdf, originalname: "outro.pdf", mimetype: "application/pdf" },
];

test("solicitação aceita anexos opcionais múltiplos somente durante a coleta", async () => {
  const active = createService();
  const saved = await active.service.enviar(
    solicitacaoId,
    { id: alunoId, perfil: "ALUNO" },
    files,
  );
  assert.equal(active.calls.stored.length, 2);
  assert.equal(active.calls.uploads[0]?.length, 2);
  assert.equal(saved.length, 2);
  assert.equal("storagePath" in (saved[0] ?? {}), false);

  const closed = createService({ status: "EM_PREENCHIMENTO" });
  await assert.rejects(
    closed.service.enviar(
      solicitacaoId,
      { id: alunoId, perfil: "ALUNO" },
      files,
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === "COLETA_DOCUMENTAL_ENCERRADA",
  );
  assert.equal(closed.calls.stored.length, 0);

  const reopened = createService({
    status: "EM_ANALISE",
    documentosEditaveis: false,
  });
  await assert.rejects(
    reopened.service.enviar(
      solicitacaoId,
      { id: alunoId, perfil: "ALUNO" },
      files,
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === "COLETA_DOCUMENTAL_ENCERRADA",
  );
  assert.equal(reopened.calls.stored.length, 0);
});

test("upload compensa objetos privados se o banco não salvar os metadados", async () => {
  const error = new Error("database failure");
  const { calls, service } = createService({ saveError: error });
  await assert.rejects(
    service.enviar(
      solicitacaoId,
      { id: alunoId, perfil: "ALUNO" },
      files,
    ),
    error,
  );
  assert.equal(calls.stored.length, 2);
  assert.deepEqual(calls.removed, calls.stored);
});

test("somente aluno e coordenação baixam documentos dentro do escopo da solicitação", async () => {
  const { calls, service } = createService();
  const download = await service.baixar(
    solicitacaoId,
    anexoId,
    { id: coordenadorId, perfil: "COORDENADOR" },
  );
  assert.equal(download.filename, "laudo.pdf");
  assert.deepEqual(calls.downloaded, ["solicitacoes/request/file.pdf"]);
  await assert.rejects(
    service.baixar(
      solicitacaoId,
      anexoId,
      { id: coordenadorId, perfil: "ASSISTENTE" },
    ),
    (error: unknown) =>
      error instanceof ApiError && error.code === "PERMISSAO_NEGADA",
  );
});
