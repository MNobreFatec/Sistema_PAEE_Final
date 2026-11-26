import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import bcrypt from "bcrypt";
import { chromium, type Browser, type Page } from "playwright";
import { createServer as createViteServer, type ViteDevServer } from "vite";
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
import { RelatorioArquivoService } from "../../src/services/relatorio-arquivo.service.js";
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
  "assistente preenche formulário e relatório, coordenação assina no seletor e assistente finaliza",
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
    let frontendServer: ViteDevServer | undefined;
    let browser: Browser | undefined;
    let browserPage: Page | undefined;
    let cleanupStorage: SupabasePrivateObjectStorage | undefined;
    let cleanupBucket: string | undefined;
    let reportFlowPassed = false;
    const originalPort = process.env.PORT;
    let cleanupError: unknown;

    try {
      const migrationStatus = await pool.query<{ applied: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'relatorios'
             AND column_name = 'assinatura_arquivo_path'
         ) AS applied`,
      );
      assert.equal(
        migrationStatus.rows[0]?.applied,
        true,
        "Aplique database/migrations/008_relatorio_assinatura_arquivo.sql antes do teste.",
      );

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
      const relatoriosRepository = new RelatorioRepository(pool);
      const storage = new SupabasePrivateObjectStorage({
        url: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
        bucket: env.SUPABASE_STORAGE_BUCKET,
      });
      cleanupStorage = storage;
      cleanupBucket = env.SUPABASE_STORAGE_BUCKET;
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
          storage,
          new AnexoRepository(pool),
          formularios,
          env.SUPABASE_STORAGE_BUCKET,
        ),
        relatorios: new RelatorioService(relatoriosRepository),
        relatorioArquivos: new RelatorioArquivoService(
          storage,
          relatoriosRepository,
          env.SUPABASE_STORAGE_BUCKET,
        ),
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

      const formSolicitationResponse = await fetch(
        `${baseUrl}/api/v1/solicitacoes`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({ motivo: `Formulário E2E ${marker}` }),
        },
      );
      assert.equal(formSolicitationResponse.status, 201);
      const formSolicitation = await formSolicitationResponse.json() as {
        id: string;
        formulario_id: string;
      };
      assert.match(formSolicitation.formulario_id, /^frm_[0-9a-f-]{36}$/i);
      for (const status of ["EM_ANALISE", "EM_PREENCHIMENTO"]) {
        const statusResponse = await fetch(
          `${baseUrl}/api/v1/solicitacoes/${formSolicitation.id}/status`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${coordinatorToken}`,
            },
            body: JSON.stringify({ status }),
          },
        );
        assert.equal(statusResponse.status, 200);
      }

      const saveFormSectionResponse = await fetch(
        `${baseUrl}/api/v1/formularios/${formSolicitation.formulario_id}/secoes/socializacao`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${assistantToken}`,
          },
          body: JSON.stringify({
            conteudo: {
              nota: 5,
              comentario: "Formulário de teste preenchido pelo assistente.",
            },
          }),
        },
      );
      const saveFormSectionBody = await saveFormSectionResponse.text();
      assert.equal(
        saveFormSectionResponse.status,
        200,
        `O assistente não conseguiu preencher o formulário: ${saveFormSectionBody}`,
      );
      const formReadyForCoordination = await pool.query<{
        form_status: string;
        solicitation_status: string;
        assistant_author_id: string | null;
      }>(
        `SELECT
           formulario.status AS form_status,
           solicitacao.status AS solicitation_status,
           formulario.id_assistente_autor::text AS assistant_author_id
         FROM public.formularios AS formulario
         JOIN public.solicitacoes AS solicitacao
           ON solicitacao.id_solicitacao = formulario.id_solicitacao
         WHERE formulario.public_id = $1::uuid`,
        [formSolicitation.formulario_id.slice("frm_".length)],
      );
      assert.deepEqual(formReadyForCoordination.rows[0], {
        form_status: "EM_PREENCHIMENTO",
        solicitation_status: "EM_PREENCHIMENTO",
        assistant_author_id: assistant.id,
      });

      const reportInput = {
        aluno_id: student.alunoId,
        data_relatorio: today,
        materia,
        titulo: `Relatório de fluxo ${marker}`,
        tipo: "Acompanhamento",
        descricao: "Registro sintético para validar as assinaturas.",
        avaliacoes: {
          integracao_ambiente: { nota: 5 },
          socializacao: { nota: 5 },
        },
      };
      process.env.PORT = String(address.port);
      frontendServer = await createViteServer({
        configFile: join(process.cwd(), "frontend", "vite.config.ts"),
        server: { host: "127.0.0.1", port: 0 },
      });
      await frontendServer.listen();
      const frontendAddress = frontendServer.httpServer?.address();
      assert.ok(frontendAddress && typeof frontendAddress !== "string");
      const frontendUrl = `http://127.0.0.1:${frontendAddress.port}`;
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage();
      browserPage = page;
      const browserErrors: string[] = [];
      const failedApiRequests: string[] = [];
      page.on("pageerror", (error) => browserErrors.push(error.message));
      page.on("requestfailed", (request) => {
        const failure = request.failure()?.errorText;
        if (
          request.url().includes("/api/v1/") &&
          failure !== "net::ERR_ABORTED"
        ) {
          failedApiRequests.push(
            `${request.method()} ${request.url()}: ${failure ?? "request failed"}`,
          );
        }
      });
      page.on("response", (response) => {
        if (
          response.url().includes("/api/v1/") &&
          response.status() >= 400
        ) {
          failedApiRequests.push(
            `${response.request().method()} ${response.url()}: HTTP ${response.status()}`,
          );
        }
      });
      page.on("dialog", (dialog) => dialog.accept());

      async function loginInBrowser(label: string): Promise<void> {
        const response = await page.goto(
          `${frontendUrl}/paginas/login/tela_login.html`,
        );
        if (!(await page.locator("#identifier").count())) {
          const screenshot = join(tmpdir(), `paee-report-flow-${label}-${marker}.png`);
          await page.screenshot({ path: screenshot, fullPage: true });
          throw new Error(
            `Login page did not render (${response?.status() ?? "no response"}) at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 500)}; screenshot: ${screenshot}`,
          );
        }
        await page.locator("#identifier").fill(
          `${emailPrefix}-${label}@example.invalid`,
        );
        await page.locator("#password").fill(password);
        await page.getByRole("button", { name: "Entrar no Portal" }).click();
        await page.waitForURL(/tela_inicial\.html$/);
      }

      async function selectAndVerifyForm(expectedStatus: RegExp): Promise<void> {
        const selector = page.locator("#formulario");
        await page.getByRole("button", { name: "Atualizar lista" }).click();
        await page.waitForFunction((formId) =>
          [...(document.querySelector<HTMLSelectElement>("#formulario")?.options ?? [])]
            .some((option) => option.value === formId),
        formSolicitation.formulario_id);
        assert.equal(await selector.isEnabled(), true);
        await selector.selectOption(formSolicitation.formulario_id);
        await page.waitForFunction((formId) =>
          document.querySelector("#formularioDetalhes")?.textContent?.includes(formId) ??
            false,
        formSolicitation.formulario_id);
        assert.match(
          await page.locator("#formularioDetalhes").innerText(),
          expectedStatus,
        );
      }

      async function selectAndVerifyReport(
        reportId: string,
        title: string,
        expectedStatus: RegExp,
      ): Promise<void> {
        const selector = page.locator("#relatorioSelecionado");
        await page.getByRole("button", { name: "Atualizar relatórios" }).click();
        await page.waitForFunction((id) =>
          [...(document.querySelector<HTMLSelectElement>(
            "#relatorioSelecionado",
          )?.options ?? [])].some((option) => option.value === id),
        reportId);
        assert.equal(await selector.isEnabled(), true);
        await selector.selectOption(reportId);
        await page.waitForFunction((reportTitle) =>
          document.querySelector("#relatorioAssinaturaDetalhes")
            ?.textContent?.includes(reportTitle) ?? false,
        title);
        assert.match(
          await page.locator("#relatorioAssinaturaDetalhes").innerText(),
          expectedStatus,
        );
      }

      async function uploadReportSignaturePdf(
        reportId: string,
        filename: string,
      ): Promise<void> {
        await page.locator("#arquivoRelatorioAssinatura").setInputFiles({
          name: filename,
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.7\nsynthetic signature document"),
        });
        const uploadPromise = page.waitForResponse((response) =>
          response.url().includes(`/api/v1/relatorios/${reportId}/anexo`) &&
          response.request().method() === "POST"
        );
        await page.getByRole("button", {
          name: "Enviar/substituir PDF assinado",
        }).click();
        const uploadResponse = await uploadPromise;
        const uploadBody = await uploadResponse.text();
        assert.equal(
          uploadResponse.status(),
          201,
          `O upload do PDF assinado falhou: ${uploadBody}`,
        );
        await page.waitForFunction(() => {
          const button = document.querySelector<HTMLButtonElement>(
            "#assinarRelatorioSelecionado",
          );
          return button?.disabled === false;
        });
      }

      await loginInBrowser("assistente");
      await page.goto(`${frontendUrl}/paginas/criar_relatorio.html`);
      await page.waitForFunction(() => {
        const select = document.querySelector<HTMLSelectElement>("#alunoRelatorio");
        return Boolean(select && select.options.length > 1);
      });
      await page.locator("#alunoRelatorio").selectOption(student.alunoId);
      await page.locator("#nota-socializacao-5").check();
      await page.locator("#nota-integracao_ambiente-5").check();
      await page.locator("#titulo").fill(reportInput.titulo);
      await page.locator("#materia").fill(materia);
      await page.locator("#descricao").fill(reportInput.descricao);
      await page.locator("#situacao").selectOption("Em andamento");
      await page.getByRole("button", { name: "Salvar rascunho" }).click();
      await page.waitForFunction(
        () => Boolean(document.querySelector("#relatorioForm .message")?.textContent),
        null,
        { timeout: 10_000 },
      );
      const saveMessage = await page.locator("#relatorioForm .message").innerText();
      assert.match(saveMessage, /salvo como rascunho/i, saveMessage);

      const draftRow = page
        .locator("#relatoriosResultado tbody tr")
        .filter({ hasText: reportInput.titulo });
      await draftRow.waitFor();
      const reportId = (await draftRow.locator("td").first().innerText()).trim();
      assert.match(reportId, /^rel_[0-9a-f-]{36}$/i);
      const reportPath = `${baseUrl}/api/v1/relatorios/${reportId}`;

      await draftRow
        .getByRole("button", { name: "Enviar à coordenação" })
        .click();
      await page.waitForFunction((title) => {
        const row = [...document.querySelectorAll(
          "#relatoriosResultado tbody tr",
        )].find((item) => item.textContent?.includes(title));
        return row?.textContent?.includes("Aguardando revisão da coordenação") ?? false;
      }, reportInput.titulo);

      await page.goto(`${frontendUrl}/paginas/assinaturas.html`);
      const assistantReportRow = page
        .locator("#relatoriosAssinaturaResultado tbody tr")
        .filter({ hasText: reportInput.titulo });
      await assistantReportRow.waitFor();
      assert.match(
        await assistantReportRow.innerText(),
        /Aguardando revisão da coordenação/,
      );

      await page.getByRole("button", { name: "Sair" }).click();
      await page.waitForURL(/tela_login\.html$/);
      await loginInBrowser("coordenacao");
      await page.goto(`${frontendUrl}/paginas/assinaturas.html`);
      await selectAndVerifyForm(/Em preenchimento/);
      const coordinatorFormSignaturePromise = page.waitForResponse((response) =>
        response.url().includes(
          `/api/v1/formularios/${formSolicitation.formulario_id}/assinaturas`,
        ) && response.request().method() === "POST"
      );
      await page.getByRole("button", { name: "Assinar como coordenação" }).click();
      const coordinatorFormSignature = await coordinatorFormSignaturePromise;
      const coordinatorFormSignatureBody = await coordinatorFormSignature.text();
      assert.equal(
        coordinatorFormSignature.status(),
        201,
        `A assinatura da coordenação falhou: ${coordinatorFormSignatureBody}`,
      );
      assert.equal(
        (JSON.parse(coordinatorFormSignatureBody) as { papel: string }).papel,
        "COORDENADOR",
      );
      await page.waitForFunction(() =>
        document.querySelector("#formularioDetalhes")?.textContent
          ?.includes("Aguardando assinaturas") ?? false,
      );
      assert.equal(await page.locator("#assinarFormulario").isDisabled(), true);
      const formAfterCoordinatorSignature = await pool.query<{
        form_status: string;
        solicitation_status: string;
        signatures: string[];
      }>(
        `SELECT
           formulario.status AS form_status,
           solicitacao.status AS solicitation_status,
           ARRAY(
             SELECT assinatura.papel_snapshot
             FROM public.assinaturas_formulario AS assinatura
             WHERE assinatura.id_formulario = formulario.id_formulario
             ORDER BY assinatura.assinado_em
           ) AS signatures
         FROM public.formularios AS formulario
         JOIN public.solicitacoes AS solicitacao
           ON solicitacao.id_solicitacao = formulario.id_solicitacao
         WHERE formulario.public_id = $1::uuid`,
        [formSolicitation.formulario_id.slice("frm_".length)],
      );
      assert.deepEqual(formAfterCoordinatorSignature.rows[0], {
        form_status: "AGUARDANDO_ASSINATURAS",
        solicitation_status: "AGUARDANDO_ASSINATURAS",
        signatures: ["COORDENADOR"],
      });

      const coordinatorReportRow = page
        .locator("#relatoriosAssinaturaResultado tbody tr")
        .filter({ hasText: reportInput.titulo });
      await coordinatorReportRow.waitFor();
      await selectAndVerifyReport(
        reportId,
        reportInput.titulo,
        /Aguardando revisão da coordenação/,
      );
      assert.equal(
        await page.locator("#assinarRelatorioSelecionado").isDisabled(),
        true,
        "A assinatura da coordenação deve aguardar o PDF assinado.",
      );
      await page.evaluate(() => {
        window.print = () => {
          document.body.dataset.printCalled = "true";
        };
      });
      await page.getByRole("button", { name: "Imprimir acompanhamento" }).click();
      await page.waitForFunction(() =>
        document.body.dataset.printCalled === "true",
      );
      assert.match(
        await page.locator("#relatorioImpressao").innerText(),
        new RegExp(reportInput.titulo),
      );
      await page.evaluate(() => {
        document.body.classList.remove("printing-report");
      });
      await uploadReportSignaturePdf(reportId, "coordenacao-assinada.pdf");
      const coordinatorFile = await pool.query<{
        stage: string;
        filename: string;
      }>(
        `SELECT
           assinatura_arquivo_etapa AS stage,
           assinatura_arquivo_nome AS filename
         FROM public.relatorios
         WHERE public_id = $1::uuid`,
        [reportId.slice("rel_".length)],
      );
      assert.deepEqual(coordinatorFile.rows[0], {
        stage: "ENVIADO_COORDENACAO",
        filename: "coordenacao-assinada.pdf",
      });
      const reviewResponsePromise = page.waitForResponse((response) =>
        response.url().includes(`/api/v1/relatorios/${reportId}/revisao`)
      );
      await page.getByRole("button", {
        name: "Assinar e encaminhar ao assistente",
      }).click();
      const reviewResponse = await reviewResponsePromise;
      const reviewBody = await reviewResponse.text();
      assert.equal(
        reviewResponse.status(),
        200,
        `A revisão do relatório falhou: ${reviewBody}`,
      );
      assert.equal(
        (JSON.parse(reviewBody) as { status_envio: string }).status_envio,
        "AGUARDANDO_ASSINATURA_ASSISTENTE",
        `A resposta da revisão não avançou o estado: ${reviewBody}`,
      );
      await page.waitForFunction((title) => {
        const row = [...document.querySelectorAll(
          "#relatoriosAssinaturaResultado tbody tr",
        )].find((item) => item.textContent?.includes(title));
        return !row;
      }, reportInput.titulo);

      await page.getByRole("button", { name: "Sair" }).click();
      await page.waitForURL(/tela_login\.html$/);
      await loginInBrowser("assistente");
      await page.goto(`${frontendUrl}/paginas/assinaturas.html`);
      await selectAndVerifyForm(/Aguardando assinaturas/);
      const assistantFormSignaturePromise = page.waitForResponse((response) =>
        response.url().includes(
          `/api/v1/formularios/${formSolicitation.formulario_id}/assinaturas`,
        ) && response.request().method() === "POST"
      );
      await page.getByRole("button", {
        name: "Assinar e finalizar como assistente",
      }).click();
      const assistantFormSignature = await assistantFormSignaturePromise;
      const assistantFormSignatureBody = await assistantFormSignature.text();
      assert.equal(
        assistantFormSignature.status(),
        201,
        `A assinatura final do assistente falhou: ${assistantFormSignatureBody}`,
      );
      assert.equal(
        (JSON.parse(assistantFormSignatureBody) as { papel: string }).papel,
        "ASSISTENTE",
      );
      await page.waitForFunction(() =>
        document.querySelector("#formularioDetalhes")?.textContent
          ?.includes("Aprovado") ?? false,
      );
      assert.match(
        await page.locator("#formularioDetalhes").innerText(),
        /COORDENADOR[\s\S]*ASSISTENTE/,
      );
      const approvedForm = await pool.query<{
        form_status: string;
        solicitation_status: string;
        signatures: string[];
      }>(
        `SELECT
           formulario.status AS form_status,
           solicitacao.status AS solicitation_status,
           ARRAY(
             SELECT assinatura.papel_snapshot
             FROM public.assinaturas_formulario AS assinatura
             WHERE assinatura.id_formulario = formulario.id_formulario
             ORDER BY assinatura.assinado_em
           ) AS signatures
         FROM public.formularios AS formulario
         JOIN public.solicitacoes AS solicitacao
           ON solicitacao.id_solicitacao = formulario.id_solicitacao
         WHERE formulario.public_id = $1::uuid`,
        [formSolicitation.formulario_id.slice("frm_".length)],
      );
      assert.deepEqual(approvedForm.rows[0], {
        form_status: "APROVADO",
        solicitation_status: "APROVADA",
        signatures: ["COORDENADOR", "ASSISTENTE"],
      });

      await selectAndVerifyReport(
        reportId,
        reportInput.titulo,
        /Aguardando assinatura do assistente/,
      );
      assert.equal(
        await page.locator("#assinarRelatorioSelecionado").isDisabled(),
        true,
        "A assinatura final deve exigir um PDF enviado pelo assistente.",
      );
      const coordinatorPdfPromise = page.waitForResponse((response) =>
        response.url().includes(
          `/api/v1/relatorios/${reportId}/anexo/arquivo`,
        ) && response.request().method() === "GET"
      );
      await page.getByRole("button", { name: "Baixar PDF anexado" }).click();
      const coordinatorPdfResponse = await coordinatorPdfPromise;
      assert.equal(coordinatorPdfResponse.status(), 200);
      await uploadReportSignaturePdf(reportId, "assistente-final.pdf");
      const finalizeReportResponsePromise = page.waitForResponse((response) =>
        response.url().includes(`/api/v1/relatorios/${reportId}/finalizar`) &&
        response.request().method() === "POST"
      );
      await page.getByRole("button", {
        name: "Assinar e finalizar relatório",
      }).click();
      const finalizeReportResponse = await finalizeReportResponsePromise;
      const finalizeReportBody = await finalizeReportResponse.text();
      assert.equal(
        finalizeReportResponse.status(),
        200,
        `A assinatura final do relatório falhou: ${finalizeReportBody}`,
      );
      assert.equal(
        (JSON.parse(finalizeReportBody) as { status_envio: string }).status_envio,
        "FINALIZADO",
      );

      const finalReportRow = page
        .locator("#relatoriosAssinaturaResultado tbody tr")
        .filter({ hasText: reportInput.titulo });
      await page.waitForFunction((title) => {
        const row = [...document.querySelectorAll(
          "#relatoriosAssinaturaResultado tbody tr",
        )].find((item) => item.textContent?.includes(title));
        return row?.textContent?.includes("Finalizado") ?? false;
      }, reportInput.titulo);
      assert.equal(
        await page.locator("#arquivoPdf").evaluate(
          (input: HTMLInputElement) => input.files?.length ?? 0,
        ),
        0,
      );
      const persistedReport = await pool.query<{
        status_envio: string;
        id_coordenador_revisor: string | null;
        coordenador_revisou_em: Date | null;
        assistente_assinou_em: Date | null;
        assinatura_arquivo_nome: string;
        assinatura_arquivo_etapa: string;
      }>(
        `SELECT
           status_envio,
           id_coordenador_revisor::text,
           coordenador_revisou_em,
           assistente_assinou_em,
           assinatura_arquivo_nome,
           assinatura_arquivo_etapa
         FROM public.relatorios
         WHERE public_id = $1::uuid`,
        [reportId.slice("rel_".length)],
      );
      const persisted = persistedReport.rows[0];
      assert.ok(persisted);
      assert.equal(persisted.status_envio, "FINALIZADO");
      assert.equal(persisted.id_coordenador_revisor, coordinator.id);
      assert.ok(persisted.coordenador_revisou_em);
      assert.ok(persisted.assistente_assinou_em);
      assert.equal(persisted.assinatura_arquivo_nome, "assistente-final.pdf");
      assert.equal(
        persisted.assinatura_arquivo_etapa,
        "AGUARDANDO_ASSINATURA_ASSISTENTE",
      );

      await page.goto(`${frontendUrl}/paginas/criar_relatorio.html`);
      const assistantFinalizedReport = page
        .locator("#relatoriosResultado tbody tr")
        .filter({ hasText: reportInput.titulo });
      await assistantFinalizedReport.waitFor();
      const assistantDownloadPromise = page.waitForResponse((response) =>
        response.url().includes(
          `/api/v1/relatorios/${reportId}/anexo/arquivo`,
        ) && response.request().method() === "GET"
      );
      await assistantFinalizedReport
        .getByRole("button", { name: "Baixar PDF final" })
        .click();
      const assistantDownloadResponse = await assistantDownloadPromise;
      assert.equal(assistantDownloadResponse.status(), 200);
      assert.match(
        assistantDownloadResponse.headers()["content-disposition"] || "",
        /assistente-final\.pdf/,
      );

      await page.getByRole("button", { name: "Sair" }).click();
      await page.waitForURL(/tela_login\.html$/);
      await loginInBrowser("coordenacao");
      await page.goto(`${frontendUrl}/paginas/historico.html`);
      await page.locator("#alunoHistorico").selectOption(student.alunoId);
      await page.getByRole("button", { name: "Consultar histórico" }).click();
      const historyReport = page
        .locator("#historicoResultado tbody tr")
        .filter({ hasText: reportInput.titulo });
      await historyReport.waitFor();
      assert.match(await historyReport.innerText(), /assistente-final\.pdf/);
      const historyDownloadPromise = page.waitForResponse((response) =>
        response.url().includes(
          `/api/v1/relatorios/${reportId}/anexo/arquivo`,
        ) && response.request().method() === "GET"
      );
      await historyReport.getByRole("button", { name: "Baixar PDF" }).click();
      assert.equal((await historyDownloadPromise).status(), 200);
      assert.deepEqual(browserErrors, []);
      assert.deepEqual(failedApiRequests, []);
      reportFlowPassed = true;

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

      await pool.query(
        `UPDATE public.designacoes
         SET encerrada_em = NOW()
         WHERE id_designacao = $1`,
        [designationId],
      );
      const reportsAfterRemoval = await fetch(
        `${baseUrl}/api/v1/relatorios?limit=100`,
        { headers: { Authorization: `Bearer ${assistantToken}` } },
      );
      assert.equal(reportsAfterRemoval.status, 200);
      assert.deepEqual(
        (await reportsAfterRemoval.json()).items,
        [],
      );
      const editAfterRemoval = await fetch(reportPath, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${assistantToken}`,
        },
        body: JSON.stringify(reportInput),
      });
      assert.equal(editAfterRemoval.status, 404);
    } finally {
      if (browserPage && !reportFlowPassed) {
        const screenshot = join(tmpdir(), `paee-report-flow-${marker}.png`);
        await browserPage.screenshot({ path: screenshot, fullPage: true });
        console.error(`Relatório visual do fluxo: ${screenshot}`);
      }
      if (browser) {
        await browser.close();
      }
      if (frontendServer) {
        await frontendServer.close();
      }
      if (originalPort === undefined) {
        delete process.env.PORT;
      } else {
        process.env.PORT = originalPort;
      }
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
            "DELETE FROM public.auditoria WHERE ator_id_usuario = ANY($1::bigint[])",
            [userIds],
          );
          await cleanup.query(
            "DELETE FROM public.feedbacks WHERE id_usuario = ANY($1::bigint[])",
            [userIds],
          );
          const reportFiles = await cleanup.query<{
            storage_bucket: string;
            storage_path: string;
          }>(
            `SELECT
               assinatura_arquivo_bucket AS storage_bucket,
               assinatura_arquivo_path AS storage_path
             FROM public.relatorios
             WHERE (
               id_aluno = ANY($1::bigint[])
               OR id_assistente_autor = ANY($2::bigint[])
             )
               AND assinatura_arquivo_path IS NOT NULL`,
            [studentIds, userIds],
          );
          for (const file of reportFiles.rows) {
            if (
              !cleanupStorage ||
              file.storage_bucket !== cleanupBucket
            ) {
              cleanupError ??= new Error(
                "O PDF fixture do relatório não pôde ser removido do bucket esperado.",
              );
              continue;
            }
            try {
              await cleanupStorage.remove(file.storage_path);
            } catch (error) {
              cleanupError ??= error;
            }
          }
          await cleanup.query(
            `DELETE FROM public.relatorios
             WHERE id_aluno = ANY($1::bigint[])
                OR id_assistente_autor = ANY($2::bigint[])`,
            [studentIds, userIds],
          );
          await cleanup.query(
            `DELETE FROM public.assinaturas_formulario
             WHERE id_formulario IN (
               SELECT formulario.id_formulario
               FROM public.formularios AS formulario
               JOIN public.solicitacoes AS solicitacao
                 ON solicitacao.id_solicitacao = formulario.id_solicitacao
               WHERE solicitacao.id_aluno = ANY($1::bigint[])
             )`,
            [studentIds],
          );
          await cleanup.query(
            `DELETE FROM public.anexos_formulario
             WHERE id_formulario IN (
               SELECT formulario.id_formulario
               FROM public.formularios AS formulario
               JOIN public.solicitacoes AS solicitacao
                 ON solicitacao.id_solicitacao = formulario.id_solicitacao
               WHERE solicitacao.id_aluno = ANY($1::bigint[])
             )`,
            [studentIds],
          );
          await cleanup.query(
            `DELETE FROM public.formularios
             WHERE id_solicitacao IN (
               SELECT id_solicitacao FROM public.solicitacoes
               WHERE id_aluno = ANY($1::bigint[])
             )`,
            [studentIds],
          );
          await cleanup.query(
            "DELETE FROM public.solicitacoes WHERE id_aluno = ANY($1::bigint[])",
            [studentIds],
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
