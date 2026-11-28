import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import type { AnexoServicePort } from "../src/services/anexo.service.js";
import type { FormularioServicePort } from "../src/services/formulario.service.js";
import { secaoFormularioSchema } from "../src/schemas/formulario.schema.js";
import type { DesignacaoServicePort } from "../src/services/designacao.service.js";
import type { SolicitacaoService } from "../src/services/solicitacao.service.js";
import type { RelatorioServicePort } from "../src/services/relatorio.service.js";
import type { Relatorio } from "../src/models/Relatorio.js";
import type { EstatisticaServicePort } from "../src/services/estatistica.service.js";
import type { Feedback, FeedbackAdministrativo } from "../src/models/Feedback.js";
import type { FeedbackServicePort } from "../src/services/feedback.service.js";

let server: Server;
let baseUrl: string;
let databaseAvailable = true;
let meRequestedId: string | undefined;
let listUsersCalls = 0;
let passwordChangeRequired = false;
let solicitacaoCreateCalls = 0;
let solicitacaoCreateActorId: string | undefined;
let solicitacaoCreateMotivo: string | undefined;
let solicitacaoListCalls = 0;
let solicitacaoRequestedId: string | undefined;
let solicitacaoRequestedBy: string | undefined;
let historicoRequestedAlunoId: string | undefined;
let statusUpdateRequestedId: string | undefined;
let statusUpdateRequestedTo: string | undefined;
let solicitacaoClassificationCalls = 0;
let solicitacaoClassificationId: string | undefined;
let solicitacaoClassificationActorId: string | undefined;
let solicitacaoAttachmentDownloadCalls = 0;
let designacaoCreateCalls = 0;
let designacaoCreateActorId: string | undefined;
let designacaoCreateAlunoId: string | undefined;
let designacaoCreateAssistenteId: string | undefined;
let designacaoListCalls = 0;
let designacaoEndCalls = 0;
let designacaoEndActorId: string | undefined;
let designacaoEndRequestedId: string | undefined;
let studentListCalls = 0;
let assignedStudentsCalls = 0;
let assignedStudentsActorId: string | undefined;
let formularioReadCalls = 0;
let formularioReadActorId: string | undefined;
let formularioListCalls = 0;
let formularioSectionsCalls = 0;
let formularioSectionsRequestedId: string | undefined;
let formularioSectionsActorId: string | undefined;
let formularioSaveCalls = 0;
let formularioSaveActorId: string | undefined;
let formularioSaveSection: string | undefined;
let anexoUploadCalls = 0;
let anexoUploadActorId: string | undefined;
let anexoDownloadCalls = 0;
let anexoDownloadActorId: string | undefined;
let relatorioCreateCalls = 0;
let relatorioCreateActorId: string | undefined;
let relatorioListCalls = 0;
let relatorioListActorId: string | undefined;
let relatorioListQuery: unknown;
let estatisticaGeralCalls = 0;
let estatisticaGeralActorId: string | undefined;
let estatisticaGeralMateria: unknown;
let estatisticaAlunoCalls = 0;
let estatisticaAlunoActorId: string | undefined;
let estatisticaAlunoId: string | undefined;
let feedbackSendCalls = 0;
let feedbackSendActorId: string | undefined;
let feedbackListCalls = 0;

const alunoId = "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const coordenadorId = "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assistenteId = "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const designacaoAlunoId = "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const formularioId = "frm_11111111-1111-4111-8111-111111111111";
const anexoId = "ane_22222222-2222-4222-8222-222222222222";

const solicitacoes: Pick<
  SolicitacaoService,
  | "criar"
  | "listar"
  | "obter"
  | "listarHistorico"
  | "alterarStatus"
  | "classificar"
> = {
  async criar(usuarioId, input) {
    solicitacaoCreateCalls += 1;
    solicitacaoCreateActorId = usuarioId;
    solicitacaoCreateMotivo = input.motivo;
    return {
      id: "sol_11111111-1111-4111-8111-111111111111",
      formularioId: "frm_22222222-2222-4222-8222-222222222222",
      status: "ABERTA",
      criadoEm: "2026-11-23T12:00:00.000Z",
    };
  },
  async listar(ator) {
    solicitacaoListCalls += 1;
    solicitacaoRequestedBy = ator.id;
    return [];
  },
  async obter(solicitacaoId, ator) {
    solicitacaoRequestedId = solicitacaoId;
    solicitacaoRequestedBy = ator.id;
    return {
      id: solicitacaoId,
      alunoId,
      alunoNome: "Aluno de teste",
      matricula: "PAEE-017",
      categoriaFuncional: "AUTISMO",
      motivo: "Apoio nas atividades",
      status: "ABERTA" as const,
      criadoEm: "2026-11-23T12:00:00.000Z",
      atualizadoEm: "2026-11-23T12:00:00.000Z",
      formularioId: "frm_22222222-2222-4222-8222-222222222222",
      documentosEditaveis: true,
      deficiencia: null,
    };
  },
  async listarHistorico(aluno) {
    historicoRequestedAlunoId = aluno;
    return [];
  },
  async alterarStatus(solicitacaoId, status) {
    statusUpdateRequestedId = solicitacaoId;
    statusUpdateRequestedTo = status;
    return {
      id: solicitacaoId,
      status,
      atualizadoEm: "2026-11-23T12:30:00.000Z",
    };
  },
  async classificar(solicitacaoId, input, ator) {
    solicitacaoClassificationCalls += 1;
    solicitacaoClassificationId = solicitacaoId;
    solicitacaoClassificationActorId = ator.id;
    return {
      id: solicitacaoId,
      deficiencia: input.deficiencia,
      categoriaDeficiencia: input.categoria_deficiencia,
    };
  },
};

const designacoes: DesignacaoServicePort = {
  async criar(ator, input) {
    designacaoCreateCalls += 1;
    designacaoCreateActorId = ator.id;
    designacaoCreateAlunoId = input.alunoId;
    designacaoCreateAssistenteId = input.assistenteId;
    return {
      id: "des_11111111-1111-4111-8111-111111111111",
      alunoId: input.alunoId,
      assistenteId: input.assistenteId,
      dataInicio: input.dataInicio,
      dataFim: input.dataFim ?? null,
      encerradaEm: null,
      ativa: true,
      criadoEm: "2026-11-23T12:00:00.000Z",
    };
  },
  async listar() {
    designacaoListCalls += 1;
    return [];
  },
  async encerrar(ator, designacaoId) {
    designacaoEndCalls += 1;
    designacaoEndActorId = ator.id;
    designacaoEndRequestedId = designacaoId;
    return {
      id: designacaoId,
      alunoId: designacaoAlunoId,
      alunoNome: "Aluno de teste",
      matricula: "PAEE-017",
      assistenteId,
      assistenteNome: "Assistente de teste",
      dataInicio: "2026-01-01",
      dataFim: null,
      encerradaEm: "2026-11-25T13:30:00.000Z",
      ativa: false,
      criadoEm: "2026-01-01T13:30:00.000Z",
    };
  },
  async listarAlunos() {
    studentListCalls += 1;
    return [{
      id: designacaoAlunoId,
      matricula: "PAEE-017",
      nome: "Aluno de teste",
      categoriaFuncional: "AUTISMO",
      ativo: true,
    }];
  },
  async listarAlunosDesignados(ator) {
    assignedStudentsCalls += 1;
    assignedStudentsActorId = ator.id;
    return [];
  },
};

const formularios: FormularioServicePort = {
  async listar() {
    formularioListCalls += 1;
    return [
      {
        id: formularioId,
        solicitacaoId: "sol_22222222-2222-4222-8222-222222222222",
        status: "EM_PREENCHIMENTO",
        criadoEm: "2026-11-23T12:00:00.000Z",
        atualizadoEm: "2026-11-23T12:00:00.000Z",
      },
    ];
  },
  async obter(id, ator) {
    formularioReadCalls += 1;
    formularioReadActorId = ator.id;
    return {
      id,
      solicitacaoId: "sol_22222222-2222-4222-8222-222222222222",
      status: "EM_PREENCHIMENTO",
      criadoEm: "2026-11-23T12:00:00.000Z",
      atualizadoEm: "2026-11-23T12:00:00.000Z",
      secoes: [
        {
          nome: "socializacao",
          conteudo: { nota: 4, comentario: "Texto de avaliação." },
          atualizadoPor: coordenadorId,
          atualizadoEm: "2026-11-23T12:00:00.000Z",
        },
      ],
      assinaturas: [],
      anexo: null,
    };
  },
  async listarSecoes(id, ator) {
    formularioSectionsCalls += 1;
    formularioSectionsRequestedId = id;
    formularioSectionsActorId = ator.id;
    return [
      {
        nome: "socializacao",
        conteudo: { nota: 4, comentario: "Texto de avaliação." },
        atualizadoPor: ator.id,
        atualizadoEm: "2026-11-23T12:15:00.000Z",
      },
    ];
  },
  async salvarSecao(id, nome, conteudo, ator) {
    formularioSaveCalls += 1;
    formularioSaveActorId = ator.id;
    formularioSaveSection = nome;
    const section = secaoFormularioSchema.parse({ nome, conteudo });
    return {
      ...section,
      atualizadoPor: ator.id,
      atualizadoEm: "2026-11-23T12:30:00.000Z",
    };
  },
  async assinar(id, ator) {
    if (ator.perfil !== "COORDENADOR") {
      throw new Error("Perfil não assinante não deveria chegar ao serviço.");
    }

    return {
      id: "asi_11111111-1111-4111-8111-111111111111",
      formularioId: id,
      usuarioId: ator.id,
      papel: ator.perfil,
      assinadoEm: "2026-11-23T12:40:00.000Z",
    };
  },
};

const anexos: AnexoServicePort = {
  async upload(_formularioId, actor, file) {
    anexoUploadCalls += 1;
    anexoUploadActorId = actor.id;
    assert.equal(file.mimetype, "application/pdf");
    return {
      id: anexoId,
      nomeOriginal: file.originalname,
      contentType: "application/pdf",
      tamanhoBytes: String(file.buffer.length),
      enviadoEm: "2026-11-23T12:50:00.000Z",
    };
  },
  async download(_formularioId, _attachmentId, actor) {
    anexoDownloadCalls += 1;
    anexoDownloadActorId = actor.id;
    return {
      file: Buffer.from("%PDF-1.7\nsynthetic"),
      filename: "laudo.pdf",
      contentType: "application/pdf",
    };
  },
};

const relatorioFixture: Relatorio = {
  id: "rel_11111111-1111-4111-8111-111111111111",
  alunoId: designacaoAlunoId,
  assistenteAutorId: assistenteId,
  designacaoId: "des_11111111-1111-4111-8111-111111111111",
  categoriaIdSnapshot: "10",
  categoriaFuncional: "AUTISMO",
  dataRelatorio: "2026-11-23",
  materia: "Matemática",
  titulo: "Relatório mensal",
  tipo: "Acompanhamento",
  descricao: "Acompanhamento do período.",
  observacao: "",
  camposEspecificos: {},
  situacao: "Em andamento",
  statusEnvio: "RASCUNHO",
  enviadoEm: null,
  coordenadorRevisorId: null,
  coordenadorRevisouEm: null,
  parecerCoordenacao: null,
  assistenteAssinouEm: null,
  criadoEm: "2026-11-23T12:00:00.000Z",
  avaliacoes: [
    {
      aspectoCodigo: "integracao_ambiente",
      aspectoNome: "Integração ao ambiente",
      nota: 4,
      comentario: "",
    },
    {
      aspectoCodigo: "socializacao",
      aspectoNome: "Socialização",
      nota: 5,
      comentario: "Progresso.",
    },
  ],
};

const relatorios: RelatorioServicePort = {
  async criar(ator) {
    relatorioCreateCalls += 1;
    relatorioCreateActorId = ator.id;
    return relatorioFixture;
  },
  async listar(ator, query) {
    relatorioListCalls += 1;
    relatorioListActorId = ator.id;
    relatorioListQuery = query;
    return { items: [], nextCursor: null };
  },
  async atualizar() {
    return relatorioFixture;
  },
  async enviar() {
    return { ...relatorioFixture, statusEnvio: "ENVIADO_COORDENACAO", enviadoEm: "2026-11-25T13:30:00.000Z" };
  },
  async revisar() {
    return {
      ...relatorioFixture,
      statusEnvio: "AGUARDANDO_ASSINATURA_ASSISTENTE",
      coordenadorRevisorId: coordenadorId,
      coordenadorRevisouEm: "2026-11-25T13:30:00.000Z",
    };
  },
  async finalizar() {
    return {
      ...relatorioFixture,
      statusEnvio: "FINALIZADO",
      coordenadorRevisorId: coordenadorId,
      coordenadorRevisouEm: "2026-11-25T13:30:00.000Z",
      assistenteAssinouEm: "2026-11-25T13:40:00.000Z",
    };
  },
};

const estatisticas: EstatisticaServicePort = {
  async consultarGeral(ator, filtros) {
    estatisticaGeralCalls += 1;
    estatisticaGeralActorId = ator.id;
    estatisticaGeralMateria =
      typeof filtros === "object" && filtros !== null
        ? Reflect.get(filtros, "materia")
        : undefined;
    return {
      materias: ["Matemática"],
      estatisticasMensais: [
        {
          mes: "2026-11",
          quantidadeRelatorios: 1,
          media: 4.5,
          mediasAspectos: { integracao_ambiente: 4, socializacao: 5 },
        },
      ],
    };
  },
  async consultarAluno(ator, requestedAlunoId, _filtros) {
    estatisticaAlunoCalls += 1;
    estatisticaAlunoActorId = ator.id;
    estatisticaAlunoId = requestedAlunoId;
    return {
      aluno: {
        id: designacaoAlunoId,
        matricula: "PAEE-017",
        nome: "Aluno de teste",
        categoriaFuncional: "AUTISMO",
      },
      materias: ["Matemática"],
      aspectos: [
        { codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
      ],
      estatisticasMensais: [],
    };
  },
};

const feedbackFixture: Feedback = {
  id: "fee_11111111-1111-4111-8111-111111111111",
  usuarioId: alunoId,
  nomeSnapshot: "Aluno de teste",
  emailSnapshot: "aluno@exemplo.edu.br",
  assunto: "Usabilidade do sistema",
  avaliacao: 5,
  comentario: "O fluxo ficou fácil de acompanhar.",
  criadoEm: "2026-11-23T12:00:00.000Z",
};

const feedbackAdminFixture: FeedbackAdministrativo = {
  id: feedbackFixture.id,
  nomeSnapshot: feedbackFixture.nomeSnapshot,
  emailSnapshot: feedbackFixture.emailSnapshot,
  assunto: feedbackFixture.assunto,
  avaliacao: feedbackFixture.avaliacao,
  comentario: feedbackFixture.comentario,
  criadoEm: feedbackFixture.criadoEm,
};

const feedbacks: FeedbackServicePort = {
  async enviar(ator) {
    feedbackSendCalls += 1;
    feedbackSendActorId = ator.id;
    return { ...feedbackFixture, usuarioId: ator.id };
  },
  async listar(_ator, _query) {
    feedbackListCalls += 1;
    return { items: [feedbackAdminFixture], nextCursor: null };
  },
};

before(async () => {
  const database = {
    async query() {
      if (!databaseAvailable) {
        throw new Error("Conexão de teste indisponível.");
      }
    },
  };
  const auth = {
    async login() {
      throw new Error("Login não esperado neste teste.");
    },
    async authenticateToken(token: string) {
      if (token === "aluno-token") {
        return {
          id: alunoId,
          perfil: "ALUNO" as const,
          trocaSenhaObrigatoria: passwordChangeRequired,
        };
      }
      if (token === "coordenador-token") {
        return {
          id: coordenadorId,
          perfil: "COORDENADOR" as const,
          trocaSenhaObrigatoria: false,
        };
      }
      if (token === "assistente-token") {
        return {
          id: assistenteId,
          perfil: "ASSISTENTE" as const,
          trocaSenhaObrigatoria: false,
        };
      }
      if (token === "professor-token") {
        return {
          id: assistenteId,
          perfil: "PROFESSOR" as const,
          trocaSenhaObrigatoria: false,
        };
      }
      throw new Error("Token de teste não esperado.");
    },
  };
  const users = {
    async getMe(id: string) {
      meRequestedId = id;
      return {
        id,
        email: "usuario@exemplo.edu.br",
        nome: "Usuário de teste",
        perfil: id === coordenadorId ? "COORDENADOR" as const : "ALUNO" as const,
        ativo: true,
      };
    },
    async getProfile() {
      throw new Error("Consulta de perfil não esperada neste teste.");
    },
    async listUsers() {
      listUsersCalls += 1;
      return [];
    },
    async createUser() {
      throw new Error("Criação de usuário não esperada neste teste.");
    },
    async updateUser() {
      throw new Error("Atualização de usuário não esperada neste teste.");
    },
    async setUserActive() {
      throw new Error("Alteração de estado não esperada neste teste.");
    },
    async changeInitialPassword() {
      passwordChangeRequired = false;
    },
  };
  server = createApp({
    database,
    auth,
    users,
    solicitacoes,
    anexosSolicitacao: {
      async listar() { throw new Error("Listagem de documentos não esperada neste teste."); },
      async enviar() { throw new Error("Envio de documentos não esperado neste teste."); },
      async baixar() {
        solicitacaoAttachmentDownloadCalls += 1;
        return {
          file: Buffer.from("%PDF-1.7\nsynthetic"),
          filename: "laudo.pdf",
          contentType: "application/pdf" as const,
        };
      },
      async remover() { throw new Error("Remoção de documento não esperada neste teste."); },
    },
    designacoes,
    formularios,
    anexos,
    relatorios,
    relatorioArquivos: {
      async upload() { throw new Error("Upload de PDF de relatório não esperado neste teste."); },
      async metadata() { return null; },
      async download() { throw new Error("Download de PDF de relatório não esperado neste teste."); },
      async studentHistory() { return []; },
    },
    estatisticas,
    feedbacks,
  }).listen(0);
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
});

test("GET /health retorna o estado do servidor", async () => {
  const response = await fetch(`${baseUrl}/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("GET /health/ready retorna pronto quando o banco responde", async () => {
  const response = await fetch(`${baseUrl}/health/ready`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready" });
});

test("rotas de usuários e perfil exigem autenticação", async () => {
  for (const path of ["/api/v1/usuarios/me", "/api/v1/perfil/me"]) {
    const response = await fetch(`${baseUrl}${path}`);
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(response.headers.get("www-authenticate"), "Bearer");
    assert.equal(body.erro.codigo, "AUTENTICACAO_NECESSARIA");
  }
});

test("GET /usuarios/me usa a identidade autenticada, não um ID da query", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/usuarios/me?userId=${coordenadorId}`,
    { headers: { Authorization: "Bearer aluno-token" } },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.id, alunoId);
  assert.equal(meRequestedId, alunoId);
});

test("relatórios distinguem o envio do assistente da consulta da coordenação", async () => {
  const anonymous = await fetch(`${baseUrl}/api/v1/relatorios`);
  assert.equal(anonymous.status, 401);

  const coordinatorList = await fetch(`${baseUrl}/api/v1/relatorios`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(coordinatorList.status, 200);
  assert.deepEqual(await coordinatorList.json(), { items: [], next_cursor: null });
  assert.equal(relatorioListCalls, 1);
  assert.equal(relatorioListActorId, coordenadorId);

  const listed = await fetch(`${baseUrl}/api/v1/relatorios?assistente_id=${alunoId}&limit=2`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(listed.status, 200);
  assert.deepEqual(await listed.json(), { items: [], next_cursor: null });
  assert.equal(relatorioListCalls, 2);
  assert.equal(relatorioListActorId, assistenteId);
  assert.equal(Reflect.get(relatorioListQuery as object, "limit"), "2");

  const created = await fetch(`${baseUrl}/api/v1/relatorios`, {
    method: "POST",
    headers: {
      Authorization: "Bearer assistente-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ aluno_id: designacaoAlunoId }),
  });
  assert.equal(created.status, 201);
  const result = await created.json();
  assert.equal(result.id, relatorioFixture.id);
  assert.equal(result.assistente_autor_id, assistenteId);
  assert.equal(result.categoria_funcional, "AUTISMO");
  assert.equal("data_inicio" in result, false);
  assert.equal("data_fim" in result, false);
  assert.deepEqual(result.avaliacoes, {
    integracao_ambiente: { nota: 4, comentario: "" },
    socializacao: { nota: 5, comentario: "Progresso." },
  });
  assert.equal("categoriaIdSnapshot" in result, false);
  assert.equal("campos_especificos" in result, false);
  assert.equal(relatorioCreateCalls, 1);
  assert.equal(relatorioCreateActorId, assistenteId);

  const updated = await fetch(
    `${baseUrl}/api/v1/relatorios/${relatorioFixture.id}`,
    {
      method: "PUT",
      headers: {
        Authorization: "Bearer assistente-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        aluno_id: designacaoAlunoId,
        data_relatorio: "2026-11-23",
        materia: "Matemática",
        titulo: "Relatório mensal",
        tipo: "Acompanhamento",
        descricao: "Acompanhamento do período.",
        situacao: "Em andamento",
        avaliacoes: {
          integracao_ambiente: { nota: 4 },
          socializacao: { nota: 5, comentario: "Progresso." },
        },
      }),
    },
  );
  assert.equal(updated.status, 200);

  const submitted = await fetch(
    `${baseUrl}/api/v1/relatorios/${relatorioFixture.id}/enviar`,
    {
      method: "POST",
      headers: { Authorization: "Bearer assistente-token" },
    },
  );
  assert.equal(submitted.status, 200);
  const submittedBody = await submitted.json();
  assert.equal(submittedBody.status_envio, "ENVIADO_COORDENACAO");
  assert.equal(submittedBody.enviado_em, "2026-11-25T13:30:00.000Z");

  const forbiddenReview = await fetch(
    `${baseUrl}/api/v1/relatorios/${relatorioFixture.id}/revisao`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer assistente-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ decisao: "ASSINAR" }),
    },
  );
  assert.equal(forbiddenReview.status, 403);

  const reviewed = await fetch(
    `${baseUrl}/api/v1/relatorios/${relatorioFixture.id}/revisao`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer coordenador-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ decisao: "ASSINAR" }),
    },
  );
  assert.equal(reviewed.status, 200);
  assert.equal(
    (await reviewed.json()).status_envio,
    "AGUARDANDO_ASSINATURA_ASSISTENTE",
  );

  const forbiddenFinalize = await fetch(
    `${baseUrl}/api/v1/relatorios/${relatorioFixture.id}/finalizar`,
    {
      method: "POST",
      headers: { Authorization: "Bearer coordenador-token" },
    },
  );
  assert.equal(forbiddenFinalize.status, 403);

  const finalized = await fetch(
    `${baseUrl}/api/v1/relatorios/${relatorioFixture.id}/finalizar`,
    {
      method: "POST",
      headers: { Authorization: "Bearer assistente-token" },
    },
  );
  assert.equal(finalized.status, 200);
  assert.equal((await finalized.json()).status_envio, "FINALIZADO");
});

test("estatísticas exigem coordenação e encaminham filtros e IDs públicos", async () => {
  const anonymous = await fetch(
    `${baseUrl}/api/v1/relatorios/estatisticas`,
  );
  assert.equal(anonymous.status, 401);

  const forbidden = await fetch(
    `${baseUrl}/api/v1/relatorios/estatisticas`,
    { headers: { Authorization: "Bearer assistente-token" } },
  );
  assert.equal(forbidden.status, 403);
  assert.equal(estatisticaGeralCalls, 0);

  const general = await fetch(
    `${baseUrl}/api/v1/relatorios/estatisticas?materia=Matem%C3%A1tica`,
    { headers: { Authorization: "Bearer coordenador-token" } },
  );
  assert.equal(general.status, 200);
  assert.deepEqual(await general.json(), {
    materias: ["Matemática"],
    estatisticas_mensais: [
      {
        mes: "2026-11",
        quantidade_relatorios: 1,
        media: 4.5,
        medias_aspectos: { integracao_ambiente: 4, socializacao: 5 },
      },
    ],
  });
  assert.equal(estatisticaGeralCalls, 1);
  assert.equal(estatisticaGeralActorId, coordenadorId);
  assert.equal(estatisticaGeralMateria, "Matemática");

  const student = await fetch(
    `${baseUrl}/api/v1/alunos/${designacaoAlunoId}/estatisticas`,
    { headers: { Authorization: "Bearer coordenador-token" } },
  );
  assert.equal(student.status, 200);
  assert.deepEqual(await student.json(), {
    aluno: {
      id: designacaoAlunoId,
      matricula: "PAEE-017",
      nome: "Aluno de teste",
      categoria_funcional: "AUTISMO",
    },
    materias: ["Matemática"],
    aspectos: [
      { codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
    ],
    estatisticas_mensais: [],
  });
  assert.equal(estatisticaAlunoCalls, 1);
  assert.equal(estatisticaAlunoActorId, coordenadorId);
  assert.equal(estatisticaAlunoId, designacaoAlunoId);
});

test("feedback deriva autoria da sessão e restringe leitura à coordenação", async () => {
  const anonymousSubmission = await fetch(`${baseUrl}/api/v1/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "O fluxo ficou fácil de acompanhar.",
    }),
  });
  assert.equal(anonymousSubmission.status, 401);

  const coordinatorSubmission = await fetch(`${baseUrl}/api/v1/feedback`, {
    method: "POST",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "O fluxo ficou fácil de acompanhar.",
    }),
  });
  assert.equal(coordinatorSubmission.status, 403);

  for (const token of ["assistente-token", "professor-token"]) {
    const submission = await fetch(`${baseUrl}/api/v1/feedback`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assunto: "Usabilidade do sistema",
        avaliacao: 5,
        comentario: "O fluxo ficou fácil de acompanhar.",
      }),
    });
    assert.equal(submission.status, 403);
  }
  assert.equal(feedbackSendCalls, 0);

  const submitted = await fetch(`${baseUrl}/api/v1/feedback`, {
    method: "POST",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "O fluxo ficou fácil de acompanhar.",
    }),
  });
  assert.equal(submitted.status, 201);
  assert.deepEqual(await submitted.json(), {
    id: feedbackFixture.id,
    assunto: "Usabilidade do sistema",
    avaliacao: 5,
    criado_em: "2026-11-23T12:00:00.000Z",
  });
  assert.equal(feedbackSendCalls, 1);
  assert.equal(feedbackSendActorId, alunoId);

  const forbiddenList = await fetch(`${baseUrl}/api/v1/feedback`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(forbiddenList.status, 403);
  assert.equal(feedbackListCalls, 0);

  const listed = await fetch(`${baseUrl}/api/v1/feedback`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(listed.status, 200);
  assert.deepEqual(await listed.json(), {
    items: [{
      id: feedbackFixture.id,
      nome_snapshot: "Aluno de teste",
      email_snapshot: "aluno@exemplo.edu.br",
      assunto: "Usabilidade do sistema",
      avaliacao: 5,
      comentario: "O fluxo ficou fácil de acompanhar.",
      criado_em: "2026-11-23T12:00:00.000Z",
    }],
    next_cursor: null,
  });
  assert.equal(feedbackListCalls, 1);
});

test("rotas administrativas exigem o perfil de coordenador", async () => {
  const forbidden = await fetch(`${baseUrl}/api/v1/usuarios`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  const forbiddenBody = await forbidden.json();

  assert.equal(forbidden.status, 403);
  assert.equal(forbiddenBody.erro.codigo, "PERMISSAO_NEGADA");
  assert.equal(listUsersCalls, 0);

  const allowed = await fetch(`${baseUrl}/api/v1/usuarios`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), []);
  assert.equal(listUsersCalls, 1);
});

test("POST /solicitacoes deriva a identidade do token e valida o motivo", async () => {
  const forbidden = await fetch(`${baseUrl}/api/v1/solicitacoes`, {
    method: "POST",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ motivo: "Apoio nas atividades" }),
  });
  assert.equal(forbidden.status, 403);
  assert.equal(solicitacaoCreateCalls, 0);

  const invalid = await fetch(`${baseUrl}/api/v1/solicitacoes`, {
    method: "POST",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ motivo: "abc" }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(solicitacaoCreateCalls, 0);

  const forged = await fetch(`${baseUrl}/api/v1/solicitacoes`, {
    method: "POST",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      motivo: "Apoio nas atividades",
      aluno_id: coordenadorId,
    }),
  });
  assert.equal(forged.status, 400);
  assert.equal(solicitacaoCreateCalls, 0);

  const created = await fetch(`${baseUrl}/api/v1/solicitacoes`, {
    method: "POST",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ motivo: "  Apoio nas atividades  " }),
  });
  const body = await created.json();

  assert.equal(created.status, 201);
  assert.deepEqual(body, {
    id: "sol_11111111-1111-4111-8111-111111111111",
    tipo: "SOLICITACAO_PAEE",
    formulario_id: "frm_22222222-2222-4222-8222-222222222222",
    status: "ABERTA",
    criado_em: "2026-11-23T12:00:00.000Z",
  });
  assert.equal(solicitacaoCreateCalls, 1);
  assert.equal(solicitacaoCreateActorId, alunoId);
  assert.equal(solicitacaoCreateMotivo, "Apoio nas atividades");
});

test("GET /solicitacoes restringe perfis e encaminha a identidade autenticada", async () => {
  const forbidden = await fetch(`${baseUrl}/api/v1/solicitacoes`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(forbidden.status, 403);
  assert.equal(solicitacaoListCalls, 0);

  const allowed = await fetch(`${baseUrl}/api/v1/solicitacoes`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), []);
  assert.equal(solicitacaoListCalls, 1);
  assert.equal(solicitacaoRequestedBy, alunoId);
});

test("GET /solicitacoes/:id retorna dados relacionados e mantém escopo por perfil", async () => {
  const forbidden = await fetch(
    `${baseUrl}/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111`,
    { headers: { Authorization: "Bearer assistente-token" } },
  );
  assert.equal(forbidden.status, 403);

  const response = await fetch(
    `${baseUrl}/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111`,
    { headers: { Authorization: "Bearer aluno-token" } },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.id, "sol_11111111-1111-4111-8111-111111111111");
  assert.equal(body.formulario_id, "frm_22222222-2222-4222-8222-222222222222");
  assert.equal(body.categoria_funcional, "AUTISMO");
  assert.equal(
    solicitacaoRequestedId,
    "sol_11111111-1111-4111-8111-111111111111",
  );
  assert.equal(solicitacaoRequestedBy, alunoId);
});

test("histórico é restrito à coordenação", async () => {
  const denied = await fetch(
    `${baseUrl}/api/v1/alunos/alu_11111111-1111-4111-8111-111111111111/historico`,
    { headers: { Authorization: "Bearer aluno-token" } },
  );
  assert.equal(denied.status, 403);

  const response = await fetch(
    `${baseUrl}/api/v1/alunos/alu_11111111-1111-4111-8111-111111111111/historico`,
    { headers: { Authorization: "Bearer coordenador-token" } },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), []);
  assert.equal(
    historicoRequestedAlunoId,
    "alu_11111111-1111-4111-8111-111111111111",
  );
});

test("PATCH /solicitacoes/:id/status valida acesso e destino", async () => {
  const path = "/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111/status";
  const denied = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "EM_ANALISE" }),
  });
  assert.equal(denied.status, 403);

  const invalid = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "DESCONHECIDO" }),
  });
  assert.equal(invalid.status, 400);

  const response = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "EM_ANALISE" }),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "EM_ANALISE");
  assert.equal(statusUpdateRequestedId, "sol_11111111-1111-4111-8111-111111111111");
  assert.equal(statusUpdateRequestedTo, "EM_ANALISE");
});

test("PATCH /solicitacoes/:id/classificacao exige coordenação e valida o conteúdo", async () => {
  const path =
    "/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111/classificacao";
  const payload = {
    deficiencia: "Transtorno do espectro autista - nível 1",
    categoria_deficiencia: "AUTISMO",
  };
  const forbidden = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  assert.equal(forbidden.status, 403);
  assert.equal(solicitacaoClassificationCalls, 0);

  const invalid = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      deficiencia: "Deficiência registrada",
      categoria_deficiencia: "OUTRA",
    }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(solicitacaoClassificationCalls, 0);

  const response = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    id: "sol_11111111-1111-4111-8111-111111111111",
    deficiencia: payload.deficiencia,
    categoria_deficiencia: payload.categoria_deficiencia,
  });
  assert.equal(solicitacaoClassificationCalls, 1);
  assert.equal(
    solicitacaoClassificationId,
    "sol_11111111-1111-4111-8111-111111111111",
  );
  assert.equal(solicitacaoClassificationActorId, coordenadorId);
});

test("coordenação consegue abrir o PDF anexado à solicitação", async () => {
  const path =
    `/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111/anexos/${anexoId}`;
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.match(
    response.headers.get("content-disposition") ?? "",
    /^inline;.*laudo\.pdf/,
  );
  assert.equal(solicitacaoAttachmentDownloadCalls, 1);
});

test("POST /designacoes exige coordenação e deriva a autoria da sessão", async () => {
  const path = "/api/v1/designacoes";
  const payload = {
    aluno_id: designacaoAlunoId,
    assistente_id: assistenteId,
    data_inicio: "2026-02-01",
    data_fim: null,
  };
  const forbidden = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer aluno-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  assert.equal(forbidden.status, 403);
  assert.equal(designacaoCreateCalls, 0);

  const invalid = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...payload, data_fim: "2026-01-31" }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(designacaoCreateCalls, 0);

  const forged = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...payload, criado_por: alunoId }),
  });
  assert.equal(forged.status, 400);
  assert.equal(designacaoCreateCalls, 0);

  const created = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const body = await created.json();

  assert.equal(created.status, 201);
  assert.deepEqual(body, {
    id: "des_11111111-1111-4111-8111-111111111111",
    aluno_id: designacaoAlunoId,
    assistente_id: assistenteId,
    data_inicio: "2026-02-01",
    data_fim: null,
    encerrada_em: null,
    ativa: true,
    criado_em: "2026-11-23T12:00:00.000Z",
  });
  assert.equal(designacaoCreateCalls, 1);
  assert.equal(designacaoCreateActorId, coordenadorId);
  assert.equal(designacaoCreateAlunoId, designacaoAlunoId);
  assert.equal(designacaoCreateAssistenteId, assistenteId);
});

test("PATCH /designacoes/:id/encerrar exige coordenação e mantém o histórico", async () => {
  const path = "/api/v1/designacoes/des_11111111-1111-4111-8111-111111111111/encerrar";
  const forbidden = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(forbidden.status, 403);
  assert.equal(designacaoEndCalls, 0);

  const ended = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(ended.status, 200);
  const body = await ended.json();
  assert.equal(body.ativa, false);
  assert.equal(body.encerrada_em, "2026-11-25T13:30:00.000Z");
  assert.equal(designacaoEndActorId, coordenadorId);
  assert.equal(
    designacaoEndRequestedId,
    "des_11111111-1111-4111-8111-111111111111",
  );
});

test("GET /designacoes é administrativo e alunos-designados usa o assistente autenticado", async () => {
  const deniedList = await fetch(`${baseUrl}/api/v1/designacoes`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(deniedList.status, 403);
  assert.equal(designacaoListCalls, 0);

  const list = await fetch(`${baseUrl}/api/v1/designacoes`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), []);
  assert.equal(designacaoListCalls, 1);

  const deniedStudents = await fetch(`${baseUrl}/api/v1/alunos`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(deniedStudents.status, 403);
  assert.equal(studentListCalls, 0);

  const students = await fetch(`${baseUrl}/api/v1/alunos`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(students.status, 200);
  assert.deepEqual(await students.json(), [{
    id: designacaoAlunoId,
    matricula: "PAEE-017",
    nome: "Aluno de teste",
    categoria_funcional: "AUTISMO",
    ativo: true,
  }]);
  assert.equal(studentListCalls, 1);

  const deniedAssignedStudents = await fetch(
    `${baseUrl}/api/v1/alunos-designados`,
    { headers: { Authorization: "Bearer coordenador-token" } },
  );
  assert.equal(deniedAssignedStudents.status, 403);
  assert.equal(assignedStudentsCalls, 0);

  const assignedStudents = await fetch(
    `${baseUrl}/api/v1/alunos-designados?assistente_id=${alunoId}`,
    { headers: { Authorization: "Bearer assistente-token" } },
  );
  assert.equal(assignedStudents.status, 200);
  assert.deepEqual(await assignedStudents.json(), []);
  assert.equal(assignedStudentsCalls, 1);
  assert.equal(assignedStudentsActorId, assistenteId);
});

test("GET /formularios/:id protege o acesso e não expõe metadados internos", async () => {
  const deniedList = await fetch(`${baseUrl}/api/v1/formularios`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(deniedList.status, 403);
  assert.equal(formularioListCalls, 0);

  const assistantList = await fetch(`${baseUrl}/api/v1/formularios`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(assistantList.status, 403);
  assert.equal(formularioListCalls, 0);

  const list = await fetch(`${baseUrl}/api/v1/formularios`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), [
    {
      id: formularioId,
      solicitacao_id: "sol_22222222-2222-4222-8222-222222222222",
      status: "EM_PREENCHIMENTO",
      criado_em: "2026-11-23T12:00:00.000Z",
      atualizado_em: "2026-11-23T12:00:00.000Z",
    },
  ]);
  assert.equal(formularioListCalls, 1);

  const path = `/api/v1/formularios/${formularioId}`;
  const anonymous = await fetch(`${baseUrl}${path}`);
  assert.equal(anonymous.status, 401);

  const forbidden = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(forbidden.status, 403);
  assert.equal(formularioReadCalls, 0);

  const assistantResponse = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(assistantResponse.status, 403);
  assert.equal(formularioReadCalls, 0);

  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.id, formularioId);
  assert.equal(body.secoes[0].nome, "socializacao");
  assert.deepEqual(body.secoes[0].conteudo, {
    nota: 4,
    comentario: "Texto de avaliação.",
  });
  assert.equal("assistente_autor_id" in body, false);
  assert.equal("storage_path" in body, false);
  assert.equal(formularioReadActorId, coordenadorId);

  const sectionsPath = `${path}/secoes`;
  const sectionsDenied = await fetch(`${baseUrl}${sectionsPath}`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(sectionsDenied.status, 403);
  assert.equal(formularioSectionsCalls, 0);

  const assistantSections = await fetch(`${baseUrl}${sectionsPath}`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(assistantSections.status, 403);
  assert.equal(formularioSectionsCalls, 0);

  const sections = await fetch(`${baseUrl}${sectionsPath}`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(sections.status, 200);
  assert.deepEqual(await sections.json(), [
    {
      nome: "socializacao",
      conteudo: { nota: 4, comentario: "Texto de avaliação." },
      atualizado_em: "2026-11-23T12:15:00.000Z",
    },
  ]);
  assert.equal(formularioSectionsCalls, 1);
  assert.equal(formularioSectionsRequestedId, formularioId);
  assert.equal(formularioSectionsActorId, coordenadorId);
});

test("assinatura da coordenação deriva a identidade da sessão e defere a solicitação", async () => {
  const signaturePath = `/api/v1/formularios/${formularioId}/assinaturas`;
  const forbiddenSignature = await fetch(`${baseUrl}${signaturePath}`, {
    method: "POST",
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(forbiddenSignature.status, 403);

  const forgedSignature = await fetch(`${baseUrl}${signaturePath}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer assistente-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ usuario_id: alunoId, papel: "COORDENADOR" }),
  });
  assert.equal(forgedSignature.status, 403);

  const signature = await fetch(`${baseUrl}${signaturePath}`, {
    method: "POST",
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(signature.status, 201);
  assert.deepEqual(await signature.json(), {
    id: "asi_11111111-1111-4111-8111-111111111111",
    papel: "COORDENADOR",
    assinado_em: "2026-11-23T12:40:00.000Z",
  });

  const assistantSignature = await fetch(`${baseUrl}${signaturePath}`, {
    method: "POST",
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(assistantSignature.status, 403);

  const obsoleteApproval = await fetch(
    `${baseUrl}/api/v1/formularios/${formularioId}/aprovacao`,
    {
      method: "POST",
      headers: { Authorization: "Bearer coordenador-token" },
    },
  );
  assert.equal(obsoleteApproval.status, 404);
});

test("upload e download de anexo impõem perfil, limite e cabeçalhos privados", async () => {
  const uploadPath = `/api/v1/formularios/${formularioId}/anexos`;
  const deniedUpload = await fetch(`${baseUrl}${uploadPath}`, {
    method: "POST",
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(deniedUpload.status, 403);
  assert.equal(anexoUploadCalls, 0);

  const assistantUpload = await fetch(`${baseUrl}${uploadPath}`, {
    method: "POST",
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(assistantUpload.status, 403);
  assert.equal(anexoUploadCalls, 0);

  const missingFile = await fetch(`${baseUrl}${uploadPath}`, {
    method: "POST",
    headers: { Authorization: "Bearer coordenador-token" },
    body: new FormData(),
  });
  assert.equal(missingFile.status, 400);

  const invalidMultipart = new FormData();
  invalidMultipart.append("nome", "arquivo");
  const invalid = await fetch(`${baseUrl}${uploadPath}`, {
    method: "POST",
    headers: { Authorization: "Bearer coordenador-token" },
    body: invalidMultipart,
  });
  assert.equal(invalid.status, 400);

  const oversized = new FormData();
  oversized.append(
    "arquivo",
    new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], {
      type: "application/pdf",
    }),
    "grande.pdf",
  );
  const tooLarge = await fetch(`${baseUrl}${uploadPath}`, {
    method: "POST",
    headers: { Authorization: "Bearer coordenador-token" },
    body: oversized,
  });
  assert.equal(tooLarge.status, 413);
  assert.equal(anexoUploadCalls, 0);

  const uploadForm = new FormData();
  uploadForm.append(
    "arquivo",
    new Blob([Buffer.from("%PDF-1.7\nsynthetic")], {
      type: "application/pdf",
    }),
    "laudo.pdf",
  );
  const uploaded = await fetch(`${baseUrl}${uploadPath}`, {
    method: "POST",
    headers: { Authorization: "Bearer coordenador-token" },
    body: uploadForm,
  });
  assert.equal(uploaded.status, 201);
  assert.deepEqual(await uploaded.json(), {
    id: anexoId,
    nome: "laudo.pdf",
    content_type: "application/pdf",
    tamanho_bytes: 18,
    enviado_em: "2026-11-23T12:50:00.000Z",
  });
  assert.equal(anexoUploadCalls, 1);
  assert.equal(anexoUploadActorId, coordenadorId);

  const downloadPath = `${uploadPath}/${anexoId}`;
  const deniedDownload = await fetch(`${baseUrl}${downloadPath}`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(deniedDownload.status, 403);
  assert.equal(anexoDownloadCalls, 0);

  const assistantDownload = await fetch(`${baseUrl}${downloadPath}`, {
    headers: { Authorization: "Bearer assistente-token" },
  });
  assert.equal(assistantDownload.status, 403);
  assert.equal(anexoDownloadCalls, 0);

  const downloaded = await fetch(`${baseUrl}${downloadPath}`, {
    headers: { Authorization: "Bearer coordenador-token" },
  });
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("content-type"), "application/pdf");
  assert.equal(downloaded.headers.get("cache-control"), "private, no-store");
  assert.equal(downloaded.headers.get("x-content-type-options"), "nosniff");
  assert.match(downloaded.headers.get("content-disposition") ?? "", /laudo\.pdf/);
  assert.deepEqual(
    Buffer.from(await downloaded.arrayBuffer()),
    Buffer.from("%PDF-1.7\nsynthetic"),
  );
  assert.equal(anexoDownloadCalls, 1);
  assert.equal(anexoDownloadActorId, coordenadorId);
});

test("PUT /formularios/:id/secoes/:secao valida o corpo e usa o ator autenticado", async () => {
  const path = `/api/v1/formularios/${formularioId}/secoes/socializacao`;
  const assistantForbidden = await fetch(`${baseUrl}${path}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer assistente-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ conteudo: { nota: 3, comentario: "" } }),
  });
  assert.equal(assistantForbidden.status, 403);
  assert.equal(formularioSaveCalls, 0);

  const invalid = await fetch(`${baseUrl}${path}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      conteudo: { nota: 3, comentario: "" },
      atualizado_por: alunoId,
    }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(formularioSaveCalls, 0);

  const response = await fetch(`${baseUrl}${path}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer coordenador-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ conteudo: { nota: 3, comentario: "" } }),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.nome, "socializacao");
  assert.deepEqual(body.conteudo, { nota: 3, comentario: "" });
  assert.equal(formularioSaveActorId, coordenadorId);
  assert.equal(formularioSaveSection, "socializacao");
  assert.equal(formularioSaveCalls, 1);
});

test("senha inicial restringe a sessão até a troca ser concluída", async () => {
  passwordChangeRequired = true;

  const blocked = await fetch(`${baseUrl}/api/v1/usuarios/me`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(blocked.status, 403);
  assert.equal(
    (await blocked.json()).erro.codigo,
    "TROCA_SENHA_OBRIGATORIA",
  );

  const changed = await fetch(
    `${baseUrl}/api/v1/usuarios/me/trocar-senha-inicial`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer aluno-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        senha_atual: "senha-temporaria",
        nova_senha: "senha-nova-segura-123",
      }),
    },
  );
  assert.equal(changed.status, 200);
  assert.equal(
    (await changed.json()).troca_senha_obrigatoria,
    false,
  );

  const allowed = await fetch(`${baseUrl}/api/v1/usuarios/me`, {
    headers: { Authorization: "Bearer aluno-token" },
  });
  assert.equal(allowed.status, 200);
  assert.equal(passwordChangeRequired, false);
});

test("GET /health/ready retorna indisponível quando o banco falha", async () => {
  databaseAvailable = false;

  try {
    const response = await fetch(`${baseUrl}/health/ready`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.erro.codigo, "BANCO_INDISPONIVEL");
  } finally {
    databaseAvailable = true;
  }
});

test("rota desconhecida usa o formato comum de erro", async () => {
  const response = await fetch(`${baseUrl}/nao-existe`);
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.erro.codigo, "ROTA_NAO_ENCONTRADA");
});

test("JSON malformado retorna erro de cliente sem detalhes internos", async () => {
  const response = await fetch(`${baseUrl}/api/v1/recurso-de-teste`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.erro.codigo, "JSON_INVALIDO");
  assert.equal("stack" in body, false);
});