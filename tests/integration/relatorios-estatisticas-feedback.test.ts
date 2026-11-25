import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import test from "node:test";
import bcrypt from "bcrypt";
import { createApp } from "../../src/app.js";
import { loadEnv } from "../../src/config/env.js";
import { createDatabasePool } from "../../src/database/pool.js";
import { AnexoRepository } from "../../src/repositories/anexo.repository.js";
import { AssinaturaRepository } from "../../src/repositories/assinatura.repository.js";
import { DesignacaoRepository } from "../../src/repositories/designacao.repository.js";
import { EstatisticaRepository } from "../../src/repositories/estatistica.repository.js";
import { FeedbackRepository } from "../../src/repositories/feedback.repository.js";
import { FormularioRepository } from "../../src/repositories/formulario.repository.js";
import { RelatorioRepository } from "../../src/repositories/relatorio.repository.js";
import { SolicitacaoRepository } from "../../src/repositories/solicitacao.repository.js";
import { UsuarioRepository } from "../../src/repositories/usuario.repository.js";
import { AnexoService } from "../../src/services/anexo.service.js";
import { AssinaturaService } from "../../src/services/assinatura.service.js";
import { AuthService } from "../../src/services/auth.service.js";
import { DesignacaoService } from "../../src/services/designacao.service.js";
import { EstatisticaService } from "../../src/services/estatistica.service.js";
import { FeedbackService } from "../../src/services/feedback.service.js";
import { FormularioService } from "../../src/services/formulario.service.js";
import { RelatorioService } from "../../src/services/relatorio.service.js";
import { SolicitacaoService } from "../../src/services/solicitacao.service.js";
import { UsuarioService } from "../../src/services/usuario.service.js";
import { SupabasePrivateObjectStorage } from "../../src/storage/supabasePrivateObjectStorage.js";

interface FixtureUser {
  id: string;
  publicId: string;
}

interface FixtureStudent extends FixtureUser {
  alunoId: string;
  categoryId: string;
}

interface LoginResponse {
  access_token: string;
  usuario: {
    perfil: string;
  };
}

const enabled = process.env.RUN_DATABASE_INTEGRATION_TESTS === "1";

function previousMonthDate(date: string): string {
  const firstDay = new Date(`${date.slice(0, 7)}-01T00:00:00.000Z`);
  firstDay.setUTCMonth(firstDay.getUTCMonth() - 1);
  return firstDay.toISOString().slice(0, 10);
}

test(
  "relatórios, estatísticas e feedback preservam regras e isolamento no banco",
  { skip: !enabled },
  async () => {
    const env = loadEnv();
    const pool = createDatabasePool({ connectionString: env.DATABASE_URL });
    const marker = randomUUID();
    const emailPrefix = `paee-e2e-${marker}`;
    const enrollment = `E2E-${marker}`;
    const materia = `Matemática ${marker}`;
    const htmlComment = `<b>Feedback sintético ${marker}</b>`;
    const userIds: string[] = [];
    const studentUserIds: string[] = [];
    const studentIds: string[] = [];
    let server: Server | undefined;
    let cleanupError: unknown;

    try {
      const password = randomBytes(32).toString("hex");
      const passwordHash = await bcrypt.hash(password, 4);
      const seed = await pool.connect();
      let coordinator: FixtureUser;
      let assistant: FixtureUser;
      let student: FixtureStudent;
      let designationId: string;
      const today = new Date().toISOString().slice(0, 10);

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
               (id_tipo_usuario, email, senha_hash, nome, ativo,
                troca_senha_obrigatoria)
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

        async function createStudent(): Promise<FixtureStudent> {
          const user = await createUser("ALUNO", "aluno");
          studentUserIds.push(user.id);
          const result = await seed.query<{
            id: string;
            public_id: string;
            category_id: string;
          }>(
            `INSERT INTO public.alunos
               (id_usuario, matricula, id_categoria)
             SELECT $1, $2, categoria.id_categoria
             FROM public.categorias_deficiencia AS categoria
             WHERE categoria.codigo = 'AUTISMO' AND categoria.ativo = TRUE
             RETURNING
               id_aluno::text AS id,
               public_id::text AS public_id,
               id_categoria::text AS category_id`,
            [user.id, enrollment],
          );
          const row = result.rows[0];
          if (!row) {
            throw new Error("Perfil relacionado do aluno não foi criado.");
          }

          studentIds.push(row.id);
          return {
            ...user,
            alunoId: `alu_${row.public_id}`,
            categoryId: row.category_id,
          };
        }

        coordinator = await createUser("COORDENADOR", "coordenacao");
        assistant = await createUser("ASSISTENTE", "assistente");
        student = await createStudent();
        const designation = await seed.query<{ id: string }>(
          `INSERT INTO public.designacoes
             (id_aluno, id_assistente, criado_por, data_inicio)
           SELECT $1, $2, $3, $4::date
           RETURNING id_designacao::text AS id`,
          [studentIds[0], assistant.id, coordinator.id, today],
        );
        const savedDesignation = designation.rows[0];
        if (!savedDesignation) {
          throw new Error("Designação sintética não foi criada.");
        }
        designationId = savedDesignation.id;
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

      const users = new UsuarioRepository(pool);
      const formularios = new FormularioService(
        new FormularioRepository(pool),
        new AssinaturaService(new AssinaturaRepository(pool)),
      );
      const app = createApp({
        database: pool,
        auth: new AuthService(users, env),
        users: new UsuarioService(users),
        solicitacoes: new SolicitacaoService(
          new SolicitacaoRepository(pool),
        ),
        anexosSolicitacao: {
          async listar() { throw new Error("Documentos de solicitação não usados neste teste."); },
          async enviar() { throw new Error("Documentos de solicitação não usados neste teste."); },
          async baixar() { throw new Error("Documentos de solicitação não usados neste teste."); },
          async remover() { throw new Error("Documentos de solicitação não usados neste teste."); },
        },
        designacoes: new DesignacaoService(
          new DesignacaoRepository(pool),
        ),
        formularios,
        anexos: new AnexoService(
          new SupabasePrivateObjectStorage({
            url: env.SUPABASE_URL,
            serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
            bucket: env.SUPABASE_STORAGE_BUCKET,
          }),
          new AnexoRepository(pool),
          formularios,
          env.SUPABASE_STORAGE_BUCKET,
        ),
        relatorios: new RelatorioService(new RelatorioRepository(pool)),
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
      const assistantToken = await login("assistente", "ASSISTENTE");
      const studentToken = await login("aluno", "ALUNO");

      const reportResponse = await fetch(
        `${baseUrl}/api/v1/relatorios`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${assistantToken}`,
          },
          body: JSON.stringify({
            aluno_id: student.alunoId,
            data_relatorio: today,
            data_inicio: today,
            data_fim: today,
            materia,
            titulo: "Relatório sintético",
            tipo: "Acompanhamento",
            descricao: "Registro para validação das médias.",
            avaliacoes: {
              integracao_ambiente: { nota: 5 },
              socializacao: { nota: 5 },
            },
          }),
        },
      );
      assert.equal(reportResponse.status, 201);

      async function createLegacyReport(
        reportDate: string,
        title: string,
      ): Promise<string> {
        const result = await pool.query<{ id: string }>(
          `INSERT INTO public.relatorios
             (id_aluno, id_assistente_autor, id_designacao,
              id_categoria_snapshot, data_relatorio, data_inicio, data_fim,
              materia, titulo, tipo, descricao)
           VALUES
             ($1::bigint, $2::bigint, $3::bigint, $4::bigint, $5::date,
              $5::date, $5::date, $6, $7, 'Acompanhamento', $8)
           RETURNING id_relatorio::text AS id`,
          [
            studentIds[0],
            assistant.id,
            designationId,
            student.categoryId,
            reportDate,
            materia,
            title,
            "Registro sintético para cobrir dados legados.",
          ],
        );
        const row = result.rows[0];
        if (!row) {
          throw new Error(`Relatório legado não criado: ${title}.`);
        }

        return row.id;
      }

      const partialReportId = await createLegacyReport(
        today,
        "Relatório legado parcial",
      );
      const partialEvaluation = await pool.query(
        `INSERT INTO public.avaliacoes_relatorio
           (id_relatorio, id_aspecto, nome_aspecto_snapshot, nota)
         SELECT $1::bigint, aspecto.id_aspecto, aspecto.nome, 1
         FROM public.aspectos_avaliacao AS aspecto
         JOIN public.categorias_deficiencia AS categoria
           ON categoria.id_categoria = aspecto.id_categoria
         WHERE categoria.codigo = 'AUTISMO'
           AND aspecto.codigo = 'socializacao'`,
        [partialReportId],
      );
      assert.equal(partialEvaluation.rowCount, 1);

      const emptyReportId = await createLegacyReport(
        previousMonthDate(today),
        "Relatório legado sem avaliações",
      );
      assert.ok(emptyReportId);

      const emptyCurrentMonthReportId = await createLegacyReport(
        today,
        "Relatório legado sem avaliações no mês com notas",
      );
      assert.ok(emptyCurrentMonthReportId);

      const mismatchedReportId = await createLegacyReport(
        today,
        "Relatório com aspecto incompatível",
      );
      const mismatchedEvaluation = await pool.query(
        `INSERT INTO public.avaliacoes_relatorio
           (id_relatorio, id_aspecto, nome_aspecto_snapshot, nota)
         SELECT $1::bigint, aspecto.id_aspecto, aspecto.nome, 1
         FROM public.aspectos_avaliacao AS aspecto
         JOIN public.categorias_deficiencia AS categoria
           ON categoria.id_categoria = aspecto.id_categoria
         WHERE categoria.codigo = 'SURDO'
           AND aspecto.codigo = 'adaptacao_ambiente'`,
        [mismatchedReportId],
      );
      assert.equal(mismatchedEvaluation.rowCount, 1);

      const invalidReportPage = await fetch(
        `${baseUrl}/api/v1/relatorios?limit=101`,
        { headers: { Authorization: `Bearer ${assistantToken}` } },
      );
      assert.equal(invalidReportPage.status, 400);

      const firstReportPageResponse = await fetch(
        `${baseUrl}/api/v1/relatorios?limit=1`,
        { headers: { Authorization: `Bearer ${assistantToken}` } },
      );
      assert.equal(firstReportPageResponse.status, 200);
      const firstReportPage = await firstReportPageResponse.json() as {
        items: Array<{ id: string }>;
        next_cursor: string | null;
      };
      assert.equal(firstReportPage.items.length, 1);
      assert.ok(firstReportPage.next_cursor);

      const secondReportPageResponse = await fetch(
        `${baseUrl}/api/v1/relatorios?limit=1&cursor=${encodeURIComponent(firstReportPage.next_cursor)}`,
        { headers: { Authorization: `Bearer ${assistantToken}` } },
      );
      assert.equal(secondReportPageResponse.status, 200);
      const secondReportPage = await secondReportPageResponse.json() as {
        items: Array<{ id: string }>;
        next_cursor: string | null;
      };
      assert.equal(secondReportPage.items.length, 1);
      assert.notEqual(firstReportPage.items[0]?.id, secondReportPage.items[0]?.id);

      const statisticsResponse = await fetch(
        `${baseUrl}/api/v1/relatorios/estatisticas?materia=${encodeURIComponent(materia.toLowerCase())}`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(statisticsResponse.status, 200);
      const statistics = await statisticsResponse.json();
      assert.ok(statistics.materias.includes(materia));
      assert.deepEqual(statistics.estatisticas_mensais, [
        {
          mes: today.slice(0, 7),
          quantidade_relatorios: 4,
          media: 3.67,
          medias_aspectos: {
            integracao_ambiente: 5,
            socializacao: 3,
          },
        },
      ]);

      const studentStatisticsResponse = await fetch(
        `${baseUrl}/api/v1/alunos/${student.alunoId}/estatisticas?materia=${encodeURIComponent(materia)}`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(studentStatisticsResponse.status, 200);
      const studentStatistics = await studentStatisticsResponse.json();
      assert.equal(studentStatistics.aluno.id, student.alunoId);
      assert.deepEqual(
        studentStatistics.estatisticas_mensais,
        statistics.estatisticas_mensais,
      );

      const forbiddenFeedbackList = await fetch(
        `${baseUrl}/api/v1/feedback`,
        { headers: { Authorization: `Bearer ${assistantToken}` } },
      );
      assert.equal(forbiddenFeedbackList.status, 403);

      const feedbackResponse = await fetch(
        `${baseUrl}/api/v1/feedback`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({
            assunto: "Usabilidade do sistema",
            avaliacao: 5,
            comentario: htmlComment,
          }),
        },
      );
      assert.equal(feedbackResponse.status, 201);
      const createdFeedback = await feedbackResponse.json();
      assert.match(createdFeedback.id, /^fee_/);
      assert.deepEqual(Object.keys(createdFeedback).sort(), [
        "assunto",
        "avaliacao",
        "criado_em",
        "id",
      ]);

      const feedbackPageResponse = await fetch(
        `${baseUrl}/api/v1/feedback?limit=1`,
        { headers: { Authorization: `Bearer ${coordinatorToken}` } },
      );
      assert.equal(feedbackPageResponse.status, 200);
      const feedbackPage = await feedbackPageResponse.json() as {
        items: Array<{ id: string; nome_snapshot: string }>;
        next_cursor: string | null;
      };
      assert.equal(feedbackPage.items.length, 1);
      assert.equal(typeof feedbackPage.items[0]?.id, "string");
      assert.ok(
        feedbackPage.next_cursor === null ||
          typeof feedbackPage.next_cursor === "string",
      );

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
        nome_snapshot: "Usuário sintético aluno",
        email_snapshot: `${emailPrefix}-aluno@example.invalid`,
        comentario: htmlComment,
      });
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
          await cleanup.query("BEGIN");
          await cleanup.query(
            "DELETE FROM public.feedbacks WHERE id_usuario = ANY($1::bigint[])",
            [userIds],
          );
          await cleanup.query(
            `DELETE FROM public.relatorios
             WHERE id_aluno = ANY($1::bigint[])
                OR id_assistente_autor = ANY($2::bigint[])`,
            [studentIds, userIds],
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
