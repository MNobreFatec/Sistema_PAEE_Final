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
import { FormularioRepository } from "../../src/repositories/formulario.repository.js";
import { SolicitacaoRepository } from "../../src/repositories/solicitacao.repository.js";
import { UsuarioRepository } from "../../src/repositories/usuario.repository.js";
import { AnexoService } from "../../src/services/anexo.service.js";
import { AssinaturaService } from "../../src/services/assinatura.service.js";
import { AuthService } from "../../src/services/auth.service.js";
import { DesignacaoService } from "../../src/services/designacao.service.js";
import { FormularioService } from "../../src/services/formulario.service.js";
import { SolicitacaoService } from "../../src/services/solicitacao.service.js";
import { UsuarioService } from "../../src/services/usuario.service.js";
import type { PrivateObjectStorage } from "../../src/storage/privateObjectStorage.js";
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
  usuario: { perfil: string };
}

interface SolicitationResponse {
  id: string;
  formulario_id: string;
  status: string;
}

interface UploadResponse {
  id: string;
  nome: string;
  content_type: string;
  tamanho_bytes: number;
}

interface PutBarrier {
  started: Promise<void>;
  release(): void;
}

class IntegrationPrivateStorage implements PrivateObjectStorage {
  readonly objects = new Map<string, Buffer>();
  readonly uploadedPaths = new Set<string>();
  private nextBarrier:
    | {
        signalStarted(): void;
        started: Promise<void>;
        wait: Promise<void>;
        release(): void;
      }
    | undefined;

  constructor(private readonly delegate?: PrivateObjectStorage) {}

  delayNextPut(): PutBarrier {
    let signalStarted!: () => void;
    let release!: () => void;
    let waitForRelease!: () => void;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    const wait = new Promise<void>((resolve) => {
      waitForRelease = resolve;
    });
    release = waitForRelease;
    this.nextBarrier = { signalStarted, started, wait, release };
    return { started, release };
  }

  async put(objectPath: string, content: Buffer): Promise<void> {
    const barrier = this.nextBarrier;
    this.nextBarrier = undefined;
    if (barrier) {
      barrier.signalStarted();
      await barrier.wait;
    }
    if (this.delegate) {
      await this.delegate.put(objectPath, content, {
        contentType: "application/pdf",
      });
    } else {
      this.objects.set(objectPath, Buffer.from(content));
    }
    this.uploadedPaths.add(objectPath);
  }

  async remove(objectPath: string): Promise<void> {
    if (this.delegate) {
      await this.delegate.remove(objectPath);
    } else {
      this.objects.delete(objectPath);
    }
    this.uploadedPaths.delete(objectPath);
  }

  async get(objectPath: string): Promise<Buffer> {
    if (this.delegate) {
      return this.delegate.get(objectPath);
    }
    const content = this.objects.get(objectPath);
    if (!content) {
      throw new Error("Objeto sintético de integração não encontrado.");
    }
    return Buffer.from(content);
  }
}

const enabled = process.env.RUN_DATABASE_INTEGRATION_TESTS === "1";
const storageBucket = "paee-documentos";
const storageConfigured =
  Boolean(process.env.SUPABASE_URL) &&
  Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

test(
  "bucket de anexos no Supabase tem política privada e limites aprovados",
  { skip: !enabled || !storageConfigured },
  async () => {
    const env = loadEnv();
    assert.ok(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
    const response = await fetch(
      `${env.SUPABASE_URL}/storage/v1/bucket/${encodeURIComponent(storageBucket)}`,
      {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      },
    );
    assert.equal(response.ok, true);
    const bucket = (await response.json()) as {
      id?: string;
      public?: boolean;
      file_size_limit?: number | null;
      allowed_mime_types?: string[] | null;
    };
    assert.equal(bucket.id, storageBucket);
    assert.equal(bucket.public, false);
    assert.ok(
      typeof bucket.file_size_limit === "number" &&
        bucket.file_size_limit <= 10 * 1024 * 1024,
    );
    assert.ok(bucket.allowed_mime_types?.includes("application/pdf"));
  },
);

test(
  "fluxo HTTP de formulário, assinatura, anexo e concorrência preserva estado e escopo",
  { skip: !enabled },
  async () => {
    const env = loadEnv();
    const pool = createDatabasePool({
      connectionString: env.DATABASE_URL,
    });
    const marker = randomUUID();
    const emailPrefix = `paee-form-e2e-${marker}`;
    const requestReason = `Teste de formulário ${marker}`;
    const enrollment = `FORM-E2E-${marker}`;
    const userIds: string[] = [];
    const studentUserIds: string[] = [];
    const studentIds: string[] = [];
    const auditTargets: string[] = [];
    const storageDelegate =
      env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
        ? new SupabasePrivateObjectStorage({
            url: env.SUPABASE_URL,
            serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
            bucket: storageBucket,
          })
        : undefined;
    const storage = new IntegrationPrivateStorage(storageDelegate);
    let server: Server | undefined;
    let cleanupError: unknown;

    try {
      const password = randomBytes(32).toString("hex");
      const passwordHash = await bcrypt.hash(password, 4);
      const seed = await pool.connect();
      let coordinator: FixtureUser;
      let assistant: FixtureUser;
      let otherAssistant: FixtureUser;
      let student: FixtureStudent;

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
          return { id: row.id, publicId: `usr_${row.public_id}` };
        }

        coordinator = await createUser("COORDENADOR", "coordenacao");
        assistant = await createUser("ASSISTENTE", "assistente");
        otherAssistant = await createUser("ASSISTENTE", "outro-assistente");
        student = await (async (): Promise<FixtureStudent> => {
          const user = await createUser("ALUNO", "aluno");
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
            [user.id, enrollment],
          );
          const row = result.rows[0];
          if (!row) {
            throw new Error("Perfil relacionado do aluno não foi criado.");
          }
          studentIds.push(row.id);
          return { ...user, alunoId: `alu_${row.public_id}` };
        })();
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
      const app = createApp({
        database: pool,
        auth: new AuthService(userRepository, env),
        users: new UsuarioService(userRepository),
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
          storageBucket,
        ),
        relatorios: {
          async criar() {
            throw new Error("Criação de relatório não esperada neste teste.");
          },
          async listar() {
            return { items: [], nextCursor: null };
          },
        },
        estatisticas: {
          async consultarGeral() {
            throw new Error(
              "Consulta de estatísticas não esperada neste teste.",
            );
          },
          async consultarAluno() {
            throw new Error(
              "Consulta de estatísticas não esperada neste teste.",
            );
          },
        },
        feedbacks: {
          async enviar() {
            throw new Error("Envio de feedback não esperado neste teste.");
          },
          async listar() {
            throw new Error("Consulta de feedback não esperada neste teste.");
          },
        },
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
      const otherAssistantToken = await login(
        "outro-assistente",
        "ASSISTENTE",
      );
      const studentToken = await login("aluno", "ALUNO");

      const solicitationResponse = await fetch(
        `${baseUrl}/api/v1/solicitacoes`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({ motivo: requestReason }),
        },
      );
      assert.equal(solicitationResponse.status, 201);
      const solicitation =
        (await solicitationResponse.json()) as SolicitationResponse;
      assert.match(solicitation.formulario_id, /^frm_/);
      assert.equal(solicitation.status, "ABERTA");
      auditTargets.push(solicitation.id, solicitation.formulario_id);

      for (const status of ["EM_ANALISE", "EM_PREENCHIMENTO"]) {
        const changed = await fetch(
          `${baseUrl}/api/v1/solicitacoes/${solicitation.id}/status`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${coordinatorToken}`,
            },
            body: JSON.stringify({ status }),
          },
        );
        assert.equal(changed.status, 200);
      }

      const todayResult = await pool.query<{ today: string }>(
        "SELECT CURRENT_DATE::text AS today",
      );
      const today = todayResult.rows[0]?.today;
      assert.ok(today);
      const designation = await fetch(`${baseUrl}/api/v1/designacoes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${coordinatorToken}`,
        },
        body: JSON.stringify({
          aluno_id: student.alunoId,
          assistente_id: assistant.publicId,
          data_inicio: today,
        }),
      });
      assert.equal(designation.status, 201);

      const formPath = `${baseUrl}/api/v1/formularios/${solicitation.formulario_id}`;
      const authorizedRead = await fetch(formPath, {
        headers: { Authorization: `Bearer ${assistantToken}` },
      });
      assert.equal(authorizedRead.status, 200);
      const formBeforeEdit = await authorizedRead.json();
      assert.deepEqual(Object.keys(formBeforeEdit).sort(), [
        "anexo",
        "assinaturas",
        "id",
        "secoes",
        "solicitacao_id",
        "status",
      ]);
      assert.equal(formBeforeEdit.status, "RASCUNHO");

      const outOfScope = await fetch(formPath, {
        headers: { Authorization: `Bearer ${otherAssistantToken}` },
      });
      assert.equal(outOfScope.status, 404);

      const invalidSection = await fetch(
        `${formPath}/secoes/socializacao`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${assistantToken}`,
          },
          body: JSON.stringify({
            conteudo: { nota: 6, comentario: "Nota fora do limite." },
          }),
        },
      );
      assert.equal(invalidSection.status, 400);

      const sectionPath = `${formPath}/secoes/socializacao`;
      const savedSection = await fetch(sectionPath, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${assistantToken}`,
        },
        body: JSON.stringify({
          conteudo: { nota: 4, comentario: "Conteúdo sintético de integração." },
        }),
      });
      assert.equal(savedSection.status, 200);

      const sectionRow = await pool.query<{
        atualizado_por: string;
        nota: number;
      }>(
        `SELECT secao.atualizado_por::text AS atualizado_por,
                (secao.conteudo ->> 'nota')::int AS nota
         FROM public.formulario_secoes AS secao
         JOIN public.formularios AS formulario
           ON formulario.id_formulario = secao.id_formulario
         WHERE formulario.public_id = $1::uuid
           AND secao.nome_secao = 'socializacao'`,
        [solicitation.formulario_id.slice("frm_".length)],
      );
      assert.equal(sectionRow.rows.length, 1);
      assert.equal(sectionRow.rows[0]?.atualizado_por, assistant.id);
      assert.equal(sectionRow.rows[0]?.nota, 4);

      const pdf = Buffer.from("%PDF-1.7\nsynthetic integration file");
      async function uploadPdf(filename: string): Promise<Response> {
        const body = new FormData();
        body.append(
          "arquivo",
          new Blob([Uint8Array.from(pdf)], { type: "application/pdf" }),
          filename,
        );
        return fetch(`${formPath}/anexos`, {
          method: "POST",
          headers: { Authorization: `Bearer ${assistantToken}` },
          body,
        });
      }

      const firstUpload = await uploadPdf("integration.pdf");
      assert.equal(firstUpload.status, 201);
      const uploaded = (await firstUpload.json()) as UploadResponse;
      assert.equal(uploaded.nome, "integration.pdf");
      assert.equal(uploaded.content_type, "application/pdf");
      assert.equal(uploaded.tamanho_bytes, pdf.length);
      assert.equal(storage.uploadedPaths.size, 1);

      const download = await fetch(
        `${formPath}/anexos/${uploaded.id}`,
        { headers: { Authorization: `Bearer ${assistantToken}` } },
      );
      assert.equal(download.status, 200);
      assert.equal(download.headers.get("content-type"), "application/pdf");
      assert.equal(download.headers.get("cache-control"), "private, no-store");
      assert.equal(
        Buffer.from(await download.arrayBuffer()).compare(pdf),
        0,
      );

      const barrier = storage.delayNextPut();
      const concurrentUpload = uploadPdf("replacement.pdf");
      await barrier.started;
      const coordinatorSignature = await fetch(
        `${formPath}/assinaturas`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${coordinatorToken}`,
          },
          body: "{}",
        },
      );
      assert.equal(coordinatorSignature.status, 201);
      barrier.release();

      const blockedUpload = await concurrentUpload;
      assert.equal(blockedUpload.status, 409);
      assert.equal(storage.uploadedPaths.size, 1);

      const blockedEdit = await fetch(sectionPath, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${assistantToken}`,
        },
        body: JSON.stringify({
          conteudo: { nota: 2, comentario: "Não deve substituir a seção." },
        }),
      });
      assert.equal(blockedEdit.status, 409);

      const assistantSignature = await fetch(
        `${formPath}/assinaturas`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${assistantToken}`,
          },
          body: "{}",
        },
      );
      assert.equal(assistantSignature.status, 201);

      const approval = await fetch(`${formPath}/aprovacao`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${coordinatorToken}`,
        },
        body: "{}",
      });
      assert.equal(approval.status, 200);
      const approvedForm = await approval.json();
      assert.equal(approvedForm.status, "APROVADO");
      assert.equal(approvedForm.assinaturas.length, 2);

      const persisted = await pool.query<{
        formulario_status: string;
        solicitacao_status: string;
        assinatura_count: number;
        anexo_count: number;
        anexo_path: string;
      }>(
        `SELECT
           formulario.status AS formulario_status,
           solicitacao.status AS solicitacao_status,
           (SELECT COUNT(*)::int
            FROM public.assinaturas_formulario AS assinatura
            WHERE assinatura.id_formulario = formulario.id_formulario) AS assinatura_count,
           (SELECT COUNT(*)::int
            FROM public.anexos_formulario AS anexo
            WHERE anexo.id_formulario = formulario.id_formulario) AS anexo_count,
           (SELECT storage_path
            FROM public.anexos_formulario AS anexo
            WHERE anexo.id_formulario = formulario.id_formulario) AS anexo_path
         FROM public.formularios AS formulario
         JOIN public.solicitacoes AS solicitacao
           ON solicitacao.id_solicitacao = formulario.id_solicitacao
         WHERE formulario.public_id = $1::uuid`,
        [solicitation.formulario_id.slice("frm_".length)],
      );
      assert.deepEqual(persisted.rows[0], {
        formulario_status: "APROVADO",
        solicitacao_status: "APROVADA",
        assinatura_count: 2,
        anexo_count: 1,
        anexo_path: [...storage.uploadedPaths][0],
      });
    } finally {
      for (const objectPath of storage.uploadedPaths) {
        try {
          await storage.remove(objectPath);
        } catch (error) {
          cleanupError ??= error;
        }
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
            `DELETE FROM public.auditoria
             WHERE ator_id_usuario = ANY($1::bigint[])
                OR alvo_id = ANY($2::text[])`,
            [userIds, auditTargets],
          );
          await cleanup.query(
            `DELETE FROM public.formularios AS formulario
             USING public.solicitacoes AS solicitacao
             WHERE formulario.id_solicitacao = solicitacao.id_solicitacao
               AND solicitacao.motivo = $1`,
            [requestReason],
          );
          await cleanup.query(
            "DELETE FROM public.solicitacoes WHERE motivo = $1",
            [requestReason],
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

          const leftovers = await pool.query<{
            users: number;
            students: number;
            solicitations: number;
            forms: number;
            designations: number;
          }>(
            `SELECT
               (SELECT COUNT(*)::int FROM public.usuarios
                WHERE email LIKE $1) AS users,
               (SELECT COUNT(*)::int FROM public.alunos
                WHERE matricula = $2) AS students,
               (SELECT COUNT(*)::int FROM public.solicitacoes
                WHERE motivo = $3) AS solicitations,
               (SELECT COUNT(*)::int
                FROM public.formularios AS formulario
                JOIN public.solicitacoes AS solicitacao
                  ON solicitacao.id_solicitacao = formulario.id_solicitacao
                WHERE solicitacao.motivo = $3) AS forms,
               (SELECT COUNT(*)::int FROM public.designacoes
                WHERE id_aluno = ANY($4::bigint[])) AS designations`,
            [
              `${emailPrefix}-%@example.invalid`,
              enrollment,
              requestReason,
              studentIds,
            ],
          );
          assert.deepEqual(leftovers.rows[0], {
            users: 0,
            students: 0,
            solicitations: 0,
            forms: 0,
            designations: 0,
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
