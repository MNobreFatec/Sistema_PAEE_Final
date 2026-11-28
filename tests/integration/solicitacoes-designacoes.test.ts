import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import test from "node:test";
import bcrypt from "bcrypt";
import { createApp } from "../../src/app.js";
import { loadEnv } from "../../src/config/env.js";
import { createDatabasePool } from "../../src/database/pool.js";
import { DesignacaoRepository } from "../../src/repositories/designacao.repository.js";
import { RelatorioRepository } from "../../src/repositories/relatorio.repository.js";
import { EstatisticaRepository } from "../../src/repositories/estatistica.repository.js";
import { FeedbackRepository } from "../../src/repositories/feedback.repository.js";
import { AnexoRepository } from "../../src/repositories/anexo.repository.js";
import { AnexoSolicitacaoRepository } from "../../src/repositories/anexo-solicitacao.repository.js";
import { AssinaturaRepository } from "../../src/repositories/assinatura.repository.js";
import { FormularioRepository } from "../../src/repositories/formulario.repository.js";
import { SolicitacaoRepository } from "../../src/repositories/solicitacao.repository.js";
import { UsuarioRepository } from "../../src/repositories/usuario.repository.js";
import { AuthService } from "../../src/services/auth.service.js";
import { AnexoService } from "../../src/services/anexo.service.js";
import { DesignacaoService } from "../../src/services/designacao.service.js";
import { AssinaturaService } from "../../src/services/assinatura.service.js";
import { FormularioService } from "../../src/services/formulario.service.js";
import { SolicitacaoService } from "../../src/services/solicitacao.service.js";
import { SolicitacaoAnexoService } from "../../src/services/solicitacao-anexo.service.js";
import { RelatorioService } from "../../src/services/relatorio.service.js";
import { EstatisticaService } from "../../src/services/estatistica.service.js";
import { FeedbackService } from "../../src/services/feedback.service.js";
import { UsuarioService } from "../../src/services/usuario.service.js";
import { SupabasePrivateObjectStorage } from "../../src/storage/supabasePrivateObjectStorage.js";

interface FixtureUser {
  id: string;
  publicId: string;
}

interface FixtureStudent extends FixtureUser {
  alunoId: string;
}

interface LoginResponse {
  access_token: string;
  usuario: {
    perfil: string;
  };
}

interface SolicitationResponse {
  id: string;
  tipo: "SOLICITACAO_PAEE";
  formulario_id: string;
  status: string;
}

interface DesignationResponse {
  id: string;
  aluno_id: string;
  assistente_id: string;
  data_inicio: string;
  data_fim: string | null;
}

interface ReportResponse {
  id: string;
  aluno_id: string;
  assistente_autor_id: string;
  categoria_funcional: string;
  data_relatorio: string;
  avaliacoes: Record<string, { nota: number; comentario: string }>;
}

interface ReportPageResponse {
  items: ReportResponse[];
  next_cursor: string | null;
}

const enabled = process.env.RUN_DATABASE_INTEGRATION_TESTS === "1";

function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

test(
  "fluxos HTTP de solicitação e designação persistem com escopo e concorrência",
  { skip: !enabled },
  async () => {
    const env = loadEnv();
    const pool = createDatabasePool({
      connectionString: env.DATABASE_URL,
    });
    const marker = randomUUID();
    const emailPrefix = `paee-e2e-${marker}`;
    const requestReason = `Teste de integração ${marker}`;
    const feedbackComment = `Feedback sintético ${marker}`;
    const enrollmentPrefix = `E2E-${marker}`;
    const userIds: string[] = [];
    const studentUserIds: string[] = [];
    const studentIds: string[] = [];
    let server: Server | undefined;
    let cleanupStorage: SupabasePrivateObjectStorage | undefined;
    let cleanupError: unknown;

    try {
      const password = randomBytes(32).toString("hex");
      const passwordHash = await bcrypt.hash(password, 4);
      const seed = await pool.connect();
      let coordinator: FixtureUser;
      let assistantOne: FixtureUser;
      let assistantTwo: FixtureUser;
      let studentOne: FixtureStudent;
      let studentTwo: FixtureStudent;

      try {
        await seed.query("BEGIN");

        async function createUser(
          profile: string,
          label: string,
        ): Promise<FixtureUser> {
          const result = await seed.query<{
            id: string;
            public_id: string;
          }>(
            `INSERT INTO public.usuarios
               (id_tipo_usuario, email, senha_hash, nome, ativo, troca_senha_obrigatoria)
             SELECT id_tipo_usuario, $1, $2, $3, TRUE, FALSE
             FROM public.tipos_usuario
             WHERE codigo = $4
             RETURNING id_usuario::text AS id, public_id::text AS public_id`,
            [
              `${emailPrefix}-${label}@example.invalid`,
              passwordHash,
              `Usuário sintético ${label}`,
              profile,
            ],
          );
          const row = result.rows[0];
          if (!row) {
            throw new Error(`Perfil de teste não criado: ${profile}.`);
          }

          userIds.push(row.id);
          return {
            id: row.id,
            publicId: `usr_${row.public_id}`,
          };
        }

        async function createStudent(
          label: string,
          matricula: string,
        ): Promise<FixtureStudent> {
          const user = await createUser("ALUNO", label);
          studentUserIds.push(user.id);
          const result = await seed.query<{
            id: string;
            public_id: string;
          }>(
            `INSERT INTO public.alunos
               (id_usuario, matricula, id_categoria, curso, periodo)
             SELECT $1, $2, id_categoria, 'Curso de teste', 'Integração'
             FROM public.categorias_deficiencia
             WHERE codigo = 'AUTISMO' AND ativo = TRUE
             RETURNING id_aluno::text AS id, public_id::text AS public_id`,
            [user.id, matricula],
          );
          const row = result.rows[0];
          if (!row) {
            throw new Error("Perfil relacionado do aluno não foi criado.");
          }

          studentIds.push(row.id);
          return {
            ...user,
            alunoId: `alu_${row.public_id}`,
          };
        }

        coordinator = await createUser("COORDENADOR", "coordenacao");
        assistantOne = await createUser("ASSISTENTE", "assistente-1");
        assistantTwo = await createUser("ASSISTENTE", "assistente-2");
        studentOne = await createStudent(
          "aluno-1",
          `${enrollmentPrefix}-1`,
        );
        studentTwo = await createStudent(
          "aluno-2",
          `${enrollmentPrefix}-2`,
        );
        await seed.query("COMMIT");
      } catch (error) {
        await seed.query("ROLLBACK");
        userIds.length = 0;
        studentUserIds.length = 0;
        studentIds.length = 0;
        throw error;
      } finally {
        seed.release();
      }

      const userRepository = new UsuarioRepository(pool);
      const formularios = new FormularioService(
        new FormularioRepository(pool),
        new AssinaturaService(new AssinaturaRepository(pool)),
      );
      const solicitacoes = new SolicitacaoService(
        new SolicitacaoRepository(pool),
      );
      const storage = new SupabasePrivateObjectStorage({
        url: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
        bucket: env.SUPABASE_STORAGE_BUCKET,
      });
      cleanupStorage = storage;
      const app = createApp({
        database: pool,
        auth: new AuthService(userRepository, env),
        users: new UsuarioService(userRepository),
        solicitacoes,
        anexosSolicitacao: new SolicitacaoAnexoService(
          storage,
          new AnexoSolicitacaoRepository(pool),
          solicitacoes,
          env.SUPABASE_STORAGE_BUCKET,
        ),
        designacoes: new DesignacaoService(
          new DesignacaoRepository(pool),
        ),
        formularios,
        anexos: new AnexoService(
          storage,
          new AnexoRepository(pool),
          formularios,
          env.SUPABASE_STORAGE_BUCKET,
        ),
        relatorios: new RelatorioService(new RelatorioRepository(pool)),
        relatorioArquivos: {
          async upload() { throw new Error("PDF de relatório não usado neste teste."); },
          async metadata() { return null; },
          async download() { throw new Error("PDF de relatório não usado neste teste."); },
          async studentHistory() { return []; },
        },
        estatisticas: new EstatisticaService(
          new EstatisticaRepository(pool),
        ),
        feedbacks: new FeedbackService(new FeedbackRepository(pool)),
      });
      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const baseUrl = `http://127.0.0.1:${address.port}`;

      const readiness = await fetch(`${baseUrl}/health/ready`);
      assert.equal(readiness.status, 200);

      const anonymous = await fetch(
        `${baseUrl}/api/v1/solicitacoes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ motivo: requestReason }),
        },
      );
      assert.equal(anonymous.status, 401);

      async function login(
        label: string,
        expectedProfile: string,
      ): Promise<string> {
        const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: `${emailPrefix}-${label}@example.invalid`,
            senha: password,
          }),
        });
        const body = (await response.json()) as LoginResponse;
        assert.equal(response.status, 200);
        assert.equal(body.usuario.perfil, expectedProfile);
        return body.access_token;
      }

      const coordinatorToken = await login("coordenacao", "COORDENADOR");
      const assistantOneToken = await login("assistente-1", "ASSISTENTE");
      const assistantTwoToken = await login("assistente-2", "ASSISTENTE");
      const studentOneToken = await login("aluno-1", "ALUNO");
      const studentTwoToken = await login("aluno-2", "ALUNO");

      const studentListResponse = await fetch(
        `${baseUrl}/api/v1/alunos`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(studentListResponse.status, 200);
      const listedStudents = (await studentListResponse.json()) as Array<{
        id: string;
        matricula: string;
        nome: string;
        categoria_funcional: string;
        ativo: boolean;
      }>;
      assert.deepEqual(
        listedStudents.find((student) => student.id === studentOne.alunoId),
        {
          id: studentOne.alunoId,
          matricula: `${enrollmentPrefix}-1`,
          nome: "Usuário sintético aluno-1",
          categoria_funcional: "AUTISMO",
          ativo: true,
        },
      );
      const deniedStudentList = await fetch(
        `${baseUrl}/api/v1/alunos`,
        { headers: { Authorization: `Bearer ${assistantOneToken}` } },
      );
      assert.equal(deniedStudentList.status, 403);

      const feedbackSubmission = await fetch(
        `${baseUrl}/api/v1/feedback`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${studentOneToken}`,
          },
          body: JSON.stringify({
            assunto: "Usabilidade do sistema",
            avaliacao: 5,
            comentario: feedbackComment,
          }),
        },
      );
      assert.equal(feedbackSubmission.status, 201);
      const createdFeedback = await feedbackSubmission.json();
      assert.match(createdFeedback.id, /^fee_/);
      assert.deepEqual(Object.keys(createdFeedback).sort(), [
        "assunto",
        "avaliacao",
        "criado_em",
        "id",
      ]);

      const persistedFeedback = await pool.query<{
        nome_snapshot: string;
        email_snapshot: string;
        comentario: string;
      }>(
        `SELECT nome_snapshot, email_snapshot, comentario
         FROM public.feedbacks
         WHERE public_id = $1::uuid`,
        [createdFeedback.id.slice("fee_".length)],
      );
      assert.deepEqual(persistedFeedback.rows[0], {
        nome_snapshot: "Usuário sintético aluno-1",
        email_snapshot: `${emailPrefix}-aluno-1@example.invalid`,
        comentario: feedbackComment,
      });

      const solicitationResponse = await fetch(
        `${baseUrl}/api/v1/solicitacoes`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${studentOneToken}`,
          },
          body: JSON.stringify({ motivo: requestReason }),
        },
      );
      assert.equal(solicitationResponse.status, 201);
      const solicitation =
        (await solicitationResponse.json()) as SolicitationResponse;
      assert.match(solicitation.id, /^sol_/);
      assert.match(solicitation.formulario_id, /^frm_/);
      assert.equal(solicitation.status, "ABERTA");

      const solicitationDetail = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}`,
        { headers: { Authorization: `Bearer ${studentOneToken}` } },
      );
      assert.equal(solicitationDetail.status, 200);
      assert.equal(
        (await solicitationDetail.json()).formulario_id,
        solicitation.formulario_id,
      );

      const hiddenSolicitation = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}`,
        { headers: { Authorization: `Bearer ${studentTwoToken}` } },
      );
      assert.equal(hiddenSolicitation.status, 404);

      const studentOneList = await fetch(
        `${baseUrl}/api/v1/solicitacoes`,
        { headers: { Authorization: `Bearer ${studentOneToken}` } },
      );
      assert.equal(studentOneList.status, 200);
      assert.equal((await studentOneList.json()).length, 1);

      const studentTwoList = await fetch(
        `${baseUrl}/api/v1/solicitacoes`,
        { headers: { Authorization: `Bearer ${studentTwoToken}` } },
      );
      assert.equal(studentTwoList.status, 200);
      assert.equal((await studentTwoList.json()).length, 0);

      const createDocumentForm = () => {
        const form = new FormData();
        form.append(
          "arquivos",
          new Blob([Buffer.from("%PDF-1.7\nsynthetic")], {
            type: "application/pdf",
          }),
          "comprovante.pdf",
        );
        return form;
      };
      const uploadSolicitationDocuments = (token: string) =>
        fetch(
          `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/anexos`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: createDocumentForm(),
          },
        );

      const uploadedDocuments = await uploadSolicitationDocuments(
        studentOneToken,
      );
      assert.equal(uploadedDocuments.status, 201);
      const firstAttachments = (await uploadedDocuments.json()) as Array<{
        id: string;
        nome: string;
        tamanho_bytes: number;
      }>;
      assert.equal(firstAttachments.length, 1);
      assert.equal(firstAttachments[0]?.nome, "comprovante.pdf");

      const coordinatorDocuments = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/anexos`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(coordinatorDocuments.status, 200);
      assert.deepEqual(await coordinatorDocuments.json(), firstAttachments);

      const downloadedDocument = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/anexos/${firstAttachments[0]?.id}`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(downloadedDocument.status, 200);
      assert.equal(
        downloadedDocument.headers.get("content-type"),
        "application/pdf",
      );
      assert.equal(
        Buffer.from(await downloadedDocument.arrayBuffer()).toString(),
        "%PDF-1.7\nsynthetic",
      );

      const hiddenDocuments = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/anexos`,
        { headers: { Authorization: `Bearer ${studentTwoToken}` } },
      );
      assert.equal(hiddenDocuments.status, 404);

      const enterReview = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${coordinatorToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "EM_ANALISE" }),
        },
      );
      assert.equal(enterReview.status, 200);
      const secondUpload = await uploadSolicitationDocuments(studentOneToken);
      assert.equal(secondUpload.status, 201);
      const secondAttachments = (await secondUpload.json()) as Array<{
        id: string;
      }>;
      assert.equal(secondAttachments.length, 1);

      const startFormFill = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${coordinatorToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "EM_PREENCHIMENTO" }),
        },
      );
      assert.equal(startFormFill.status, 200);
      const blockedUpload = await uploadSolicitationDocuments(studentOneToken);
      assert.equal(blockedUpload.status, 409);
      const blockedDelete = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/anexos/${firstAttachments[0]?.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${studentOneToken}` },
        },
      );
      assert.equal(blockedDelete.status, 409);

      const reopenCollection = await fetch(
        `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${coordinatorToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "EM_ANALISE" }),
        },
      );
      assert.equal(reopenCollection.status, 409);
      const uploadAfterReopen = await uploadSolicitationDocuments(
        studentOneToken,
      );
      assert.equal(uploadAfterReopen.status, 409);
      for (const attachment of firstAttachments) {
        const deleted = await fetch(
          `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/anexos/${attachment.id}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${studentOneToken}` },
          },
        );
        assert.equal(deleted.status, 409);
      }

      const persistedSolicitation = await pool.query<{
        criado_por: string;
        status: string;
        formulario_status: string;
      }>(
        `SELECT s.criado_por::text AS criado_por,
                s.status,
                f.status AS formulario_status
         FROM public.solicitacoes AS s
         JOIN public.formularios AS f
           ON f.id_solicitacao = s.id_solicitacao
         WHERE s.public_id = $1::uuid`,
        [solicitation.id.slice("sol_".length)],
      );
      assert.equal(persistedSolicitation.rows.length, 1);
      assert.equal(
        persistedSolicitation.rows[0]?.status,
        "EM_PREENCHIMENTO",
      );
      const collectionLock = await pool.query<{ locked: boolean }>(
        `SELECT documentacao_encerrada_em IS NOT NULL AS locked
         FROM public.solicitacoes
         WHERE public_id = $1::uuid`,
        [solicitation.id.slice("sol_".length)],
      );
      assert.equal(collectionLock.rows[0]?.locked, true);
      assert.equal(
        persistedSolicitation.rows[0]?.formulario_status,
        "EM_PREENCHIMENTO",
      );
      assert.equal(
        persistedSolicitation.rows[0]?.criado_por,
        studentUserIds[0],
      );

      const deniedDesignation = await fetch(
        `${baseUrl}/api/v1/designacoes`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${studentOneToken}`,
          },
          body: JSON.stringify({
            aluno_id: studentOne.alunoId,
            assistente_id: assistantOne.publicId,
            data_inicio: "2026-01-01",
          }),
        },
      );
      assert.equal(deniedDesignation.status, 403);

      const todayResult = await pool.query<{ today: string }>(
        "SELECT CURRENT_DATE::text AS today",
      );
      const today = todayResult.rows[0]?.today;
      assert.ok(today);
      const overlapStart = addDays(today, 2);
      const overlapEnd = addDays(today, 4);

      async function createDesignation(
        assistant: FixtureUser,
        start: string,
        end: string,
      ): Promise<Response> {
        return fetch(`${baseUrl}/api/v1/designacoes`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${coordinatorToken}`,
          },
          body: JSON.stringify({
            aluno_id: studentOne.alunoId,
            assistente_id: assistant.publicId,
            data_inicio: start,
            data_fim: end,
          }),
        });
      }

      const concurrentResponses = await Promise.all([
        createDesignation(assistantOne, today, overlapEnd),
        createDesignation(
          assistantTwo,
          overlapEnd,
          addDays(overlapEnd, 2),
        ),
      ]);
      const concurrentResults = await Promise.all(
        concurrentResponses.map(async (response) => ({
          status: response.status,
          body: (await response.json()) as
            | DesignationResponse
            | { erro: { codigo: string } },
        })),
      );
      assert.equal(
        concurrentResults.filter((result) => result.status === 201).length,
        1,
      );
      assert.equal(
        concurrentResults.filter((result) => result.status === 409).length,
        1,
      );
      const createdDesignation = concurrentResults.find(
        (result) => result.status === 201,
      )?.body as DesignationResponse | undefined;
      const conflict = concurrentResults.find(
        (result) => result.status === 409,
      )?.body as { erro: { codigo: string } } | undefined;
      assert.ok(createdDesignation);
      assert.equal(conflict?.erro.codigo, "DESIGNACAO_CONFLITANTE");
      assert.equal(createdDesignation.aluno_id, studentOne.alunoId);

      const administrativeList = await fetch(
        `${baseUrl}/api/v1/designacoes`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(administrativeList.status, 200);
      const listedDesignations =
        (await administrativeList.json()) as DesignationResponse[];
      const studentDesignations = listedDesignations.filter(
        (item) => item.aluno_id === studentOne.alunoId,
      );
      assert.equal(studentDesignations.length, 1);
      assert.equal(studentDesignations[0]?.id, createdDesignation.id);

      const winnerAssistant =
        createdDesignation.assistente_id === assistantOne.publicId
          ? assistantOne
          : assistantTwo;
      const winnerToken =
        winnerAssistant.publicId === assistantOne.publicId
          ? assistantOneToken
          : assistantTwoToken;
      const loserToken =
        winnerAssistant.publicId === assistantOne.publicId
          ? assistantTwoToken
          : assistantOneToken;

      const assignedStudents = await fetch(
        `${baseUrl}/api/v1/alunos-designados`,
        { headers: { Authorization: `Bearer ${winnerToken}` } },
      );
      assert.equal(assignedStudents.status, 200);
      const assignedItems =
        (await assignedStudents.json()) as Array<{ id: string }>;
      assert.equal(assignedItems.length, 1);
      assert.equal(assignedItems[0]?.id, studentOne.alunoId);

      const forgedScope = await fetch(
        `${baseUrl}/api/v1/alunos-designados?assistente_id=${encodeURIComponent(winnerAssistant.publicId)}`,
        { headers: { Authorization: `Bearer ${loserToken}` } },
      );
      assert.equal(forgedScope.status, 200);
      assert.equal((await forgedScope.json()).length, 0);

      const reportBody = {
        aluno_id: studentOne.alunoId,
        data_relatorio: today,
        data_inicio: today,
        data_fim: today,
        materia: `Integração ${marker}`,
        titulo: "Relatório de teste",
        tipo: "Acompanhamento",
        descricao: "Relatório sintético da integração.",
        avaliacoes: {
          integracao_ambiente: { nota: 4 },
          socializacao: { nota: 5, comentario: "Progresso." },
        },
      };
      const unassignedReport = await fetch(
        `${baseUrl}/api/v1/relatorios`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${loserToken}`,
          },
          body: JSON.stringify(reportBody),
        },
      );
      assert.equal(unassignedReport.status, 404);

      const createdReportResponse = await fetch(
        `${baseUrl}/api/v1/relatorios`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${winnerToken}`,
          },
          body: JSON.stringify(reportBody),
        },
      );
      assert.equal(createdReportResponse.status, 201);
      const createdReport =
        (await createdReportResponse.json()) as ReportResponse;
      assert.match(createdReport.id, /^rel_/);
      assert.equal(createdReport.aluno_id, studentOne.alunoId);
      assert.equal(
        createdReport.assistente_autor_id,
        winnerAssistant.publicId,
      );
      assert.equal(createdReport.categoria_funcional, "AUTISMO");
      assert.equal("categoria_id_snapshot" in createdReport, false);
      assert.equal("campos_especificos" in createdReport, false);
      assert.deepEqual(createdReport.avaliacoes, {
        integracao_ambiente: { nota: 4, comentario: "" },
        socializacao: { nota: 5, comentario: "Progresso." },
      });

      const winnerReports = await fetch(
        `${baseUrl}/api/v1/relatorios`,
        { headers: { Authorization: `Bearer ${winnerToken}` } },
      );
      assert.equal(winnerReports.status, 200);
      const winnerReportPage =
        (await winnerReports.json()) as ReportPageResponse;
      assert.equal(winnerReportPage.items.length, 1);
      assert.equal(winnerReportPage.items[0]?.id, createdReport.id);

      const loserReports = await fetch(
        `${baseUrl}/api/v1/relatorios`,
        { headers: { Authorization: `Bearer ${loserToken}` } },
      );
      assert.equal(loserReports.status, 200);
      assert.deepEqual(await loserReports.json(), {
        items: [],
        next_cursor: null,
      });

      const reportWithoutEvaluations = await pool.query(
        `INSERT INTO public.relatorios
           (id_aluno, id_assistente_autor, id_categoria_snapshot,
            data_relatorio, data_inicio, data_fim, materia, titulo, tipo,
            descricao)
         SELECT
           aluno.id_aluno,
           $1::bigint,
           aluno.id_categoria,
           $2::date,
           $2::date,
           $2::date,
           $3,
           'Relatório legado sem avaliações',
           'Acompanhamento',
           'Registro sintético para validar a regra de estatísticas.'
         FROM public.alunos AS aluno
         WHERE aluno.public_id = $4::uuid`,
        [
          assistantOne.id,
          today,
          reportBody.materia,
          studentOne.alunoId.slice("alu_".length),
        ],
      );
      assert.equal(reportWithoutEvaluations.rowCount, 1);

      const forbiddenStatistics = await fetch(
        `${baseUrl}/api/v1/relatorios/estatisticas`,
        { headers: { Authorization: `Bearer ${winnerToken}` } },
      );
      assert.equal(forbiddenStatistics.status, 403);

      const statisticsResponse = await fetch(
        `${baseUrl}/api/v1/relatorios/estatisticas?materia=${encodeURIComponent(reportBody.materia.toLowerCase())}`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(statisticsResponse.status, 200);
      const statistics = await statisticsResponse.json();
      assert.ok(statistics.materias.includes(reportBody.materia));
      assert.deepEqual(statistics.estatisticas_mensais, [
        {
          mes: today.slice(0, 7),
          quantidade_relatorios: 2,
          media: 4.5,
          medias_aspectos: {
            integracao_ambiente: 4,
            socializacao: 5,
          },
        },
      ]);

      const studentStatisticsResponse = await fetch(
        `${baseUrl}/api/v1/alunos/${studentOne.alunoId}/estatisticas?materia=${encodeURIComponent(reportBody.materia)}`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(studentStatisticsResponse.status, 200);
      const studentStatistics = await studentStatisticsResponse.json();
      assert.deepEqual(studentStatistics.aluno, {
        id: studentOne.alunoId,
        matricula: `${enrollmentPrefix}-1`,
        nome: "Usuário sintético aluno-1",
        categoria_funcional: "AUTISMO",
      });
      assert.deepEqual(studentStatistics.aspectos, [
        { codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
        { codigo: "socializacao", nome: "Socialização" },
      ]);
      assert.deepEqual(studentStatistics.estatisticas_mensais, [
        {
          mes: today.slice(0, 7),
          quantidade_relatorios: 2,
          media: 4.5,
          medias_aspectos: {
            integracao_ambiente: 4,
            socializacao: 5,
          },
        },
      ]);

      const mismatchedAspects = await fetch(
        `${baseUrl}/api/v1/relatorios`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${winnerToken}`,
          },
          body: JSON.stringify({
            ...reportBody,
            avaliacoes: {
              adaptacao_ambiente: { nota: 4 },
              ferramentas_auxilio: { nota: 5 },
            },
          }),
        },
      );
      assert.equal(mismatchedAspects.status, 400);

      const persistedDesignation = await pool.query<{
        criado_por: string;
        data_inicio: string;
        data_fim: string;
      }>(
        `SELECT d.criado_por::text AS criado_por,
                d.data_inicio::text AS data_inicio,
                d.data_fim::text AS data_fim
         FROM public.designacoes AS d
         WHERE d.id_aluno = $1`,
        [studentIds[0]],
      );
      assert.equal(persistedDesignation.rows.length, 1);
      assert.equal(
        persistedDesignation.rows[0]?.criado_por,
        userIds[0],
      );
      assert.equal(
        persistedDesignation.rows[0]?.data_inicio,
        createdDesignation.data_inicio,
      );
      assert.equal(
        persistedDesignation.rows[0]?.data_fim,
        createdDesignation.data_fim,
      );
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server?.close((error) => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          });
        });
      }

      if (userIds.length > 0) {
        const cleanup = await pool.connect();
        try {
          const attachmentPaths = await pool.query<{ storage_path: string }>(
            `SELECT anexo.storage_path
             FROM public.anexos_solicitacao AS anexo
             JOIN public.solicitacoes AS s
               ON s.id_solicitacao = anexo.id_solicitacao
             WHERE s.motivo = $1`,
            [requestReason],
          );
          await cleanup.query("BEGIN");
          await cleanup.query(
            `DELETE FROM public.formularios AS f
             USING public.solicitacoes AS s
             WHERE f.id_solicitacao = s.id_solicitacao
               AND s.motivo = $1`,
            [requestReason],
          );
          await cleanup.query(
            "DELETE FROM public.solicitacoes WHERE motivo = $1",
            [requestReason],
          );
          await cleanup.query(
            `DELETE FROM public.relatorios
             WHERE id_aluno = ANY($1::bigint[])
                OR id_assistente_autor = ANY($2::bigint[])`,
            [studentIds, userIds],
          );
          await cleanup.query(
            "DELETE FROM public.feedbacks WHERE id_usuario = ANY($1::bigint[])",
            [userIds],
          );
          await cleanup.query(
            `DELETE FROM public.designacoes
             WHERE id_aluno = ANY($1::bigint[])
                OR id_assistente = ANY($2::bigint[])
                OR criado_por = ANY($2::bigint[])`,
            [studentIds, userIds],
          );
          await cleanup.query(
            "DELETE FROM public.alunos WHERE id_usuario = ANY($1::bigint[])",
            [studentUserIds],
          );
          await cleanup.query(
            "DELETE FROM public.usuarios WHERE id_usuario = ANY($1::bigint[])",
            [userIds],
          );
          await cleanup.query("COMMIT");
          if (cleanupStorage) {
            for (const attachment of attachmentPaths.rows) {
              await cleanupStorage.remove(attachment.storage_path);
            }
          }

          const leftovers = await pool.query<{
            users: number;
            students: number;
            solicitations: number;
            solicitationAttachments: number;
            designations: number;
            reports: number;
            feedbacks: number;
          }>(
            `SELECT
               (SELECT COUNT(*)::int FROM public.usuarios
                WHERE email LIKE $1) AS users,
               (SELECT COUNT(*)::int FROM public.alunos
                WHERE matricula LIKE $2) AS students,
               (SELECT COUNT(*)::int FROM public.solicitacoes
                WHERE motivo = $3) AS solicitations,
               (SELECT COUNT(*)::int FROM public.anexos_solicitacao AS anexo
                JOIN public.solicitacoes AS s
                  ON s.id_solicitacao = anexo.id_solicitacao
                WHERE s.motivo = $3) AS "solicitationAttachments",
               (SELECT COUNT(*)::int FROM public.designacoes d
                WHERE d.id_aluno = ANY($4::bigint[])) AS designations,
               (SELECT COUNT(*)::int FROM public.relatorios r
                WHERE r.id_aluno = ANY($4::bigint[])
                   OR r.id_assistente_autor = ANY($5::bigint[])) AS reports,
               (SELECT COUNT(*)::int FROM public.feedbacks
                WHERE id_usuario = ANY($5::bigint[])) AS feedbacks`,
            [
              `${emailPrefix}-%@example.invalid`,
              `${enrollmentPrefix}-%`,
              requestReason,
              studentIds,
              userIds,
            ],
          );
          assert.deepEqual(leftovers.rows[0], {
            users: 0,
            students: 0,
            solicitations: 0,
            solicitationAttachments: 0,
            designations: 0,
            reports: 0,
            feedbacks: 0,
          });
        } catch (error) {
          try {
            await cleanup.query("ROLLBACK");
          } catch {
            console.error("Falha ao reverter a limpeza das fixtures.");
          }
          cleanupError = error;
        } finally {
          cleanup.release();
        }
      }

      await pool.end();
      if (cleanupError) {
        throw cleanupError;
      }
    }
  },
);
