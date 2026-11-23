import type { QueryResultRow } from "pg";
import {
  PERFIS_PAEE,
  type PerfilPaee,
  type PerfilUsuario,
  type UsuarioAuthRecord,
  type UsuarioAuthState,
  type UsuarioAdministrativo,
  type UsuarioEdicao,
  type UsuarioNovo,
  type UsuarioPublico,
} from "../models/Usuario.js";
import { ApiError } from "../errors/ApiError.js";

interface UsuarioAuthRow extends QueryResultRow {
  id: string;
  email: string;
  nome: string;
  perfil: string;
  ativo: boolean;
  senha_hash: string;
  troca_senha_obrigatoria: boolean;
}

interface UsuarioPublicRow extends QueryResultRow {
  id: string;
  email: string;
  nome: string;
  perfil: string;
  ativo: boolean;
}

interface UsuarioAuthStateRow extends UsuarioPublicRow {
  troca_senha_obrigatoria: boolean;
}

interface UsuarioAdminRow extends QueryResultRow {
  id: string;
  email: string;
  nome: string;
  perfil: string;
  ativo: boolean;
  telefone: string | null;
  matricula: string | null;
  curso: string | null;
  periodo: string | null;
  categoria_deficiencia: string | null;
}

interface UsuarioTargetRow extends QueryResultRow {
  id: string;
  perfil: string;
  ativo: boolean;
}

interface AtorRow extends QueryResultRow {
  id: string;
  perfil: string;
  ativo: boolean;
}

interface PerfilAlunoRow extends QueryResultRow {
  perfil: string;
  nome: string;
  matricula: string | null;
  curso: string | null;
  periodo: string | null;
  categoria_deficiencia: string | null;
}

export interface UsuarioQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface UsuarioQueryClient extends UsuarioQueryExecutor {
  release(): void;
}

export interface UsuarioDatabasePool extends UsuarioQueryExecutor {
  connect(): Promise<UsuarioQueryClient>;
}

const usuarioPublicIdPrefix = "usr_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isPerfilPaee(value: string): value is PerfilPaee {
  return PERFIS_PAEE.some((perfil) => perfil === value);
}

function parsePerfil(value: string): PerfilPaee {
  if (!isPerfilPaee(value)) {
    throw new Error("Código de perfil desconhecido no banco de dados.");
  }

  return value;
}

function formatUsuarioPublicId(uuid: string): string {
  return `${usuarioPublicIdPrefix}${uuid.toLowerCase()}`;
}

function parseUsuarioPublicId(id: string): string | null {
  if (!id.startsWith(usuarioPublicIdPrefix)) {
    return null;
  }

  const uuid = id.slice(usuarioPublicIdPrefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

function mapUsuarioAdministrativo(
  row: UsuarioAdminRow,
): UsuarioAdministrativo {
  const user: UsuarioAdministrativo = {
    id: formatUsuarioPublicId(row.id),
    email: row.email,
    nome: row.nome,
    perfil: parsePerfil(row.perfil),
    ativo: row.ativo,
  };

  if (row.telefone !== null) {
    user.telefone = row.telefone;
  }
  if (row.matricula !== null) {
    user.matricula = row.matricula;
  }
  if (row.curso !== null) {
    user.curso = row.curso;
  }
  if (row.periodo !== null) {
    user.periodo = row.periodo;
  }
  if (row.categoria_deficiencia !== null) {
    user.categoria_deficiencia = row.categoria_deficiencia;
  }

  return user;
}

async function findAdminByUuid(
  database: UsuarioQueryExecutor,
  publicId: string,
): Promise<UsuarioAdministrativo | null> {
  const result = await database.query<UsuarioAdminRow>(
    `SELECT
       u.public_id::text AS id,
       u.email,
       u.nome,
       tu.codigo AS perfil,
       u.ativo,
       u.tel_num AS telefone,
       a.matricula,
       a.curso,
       a.periodo,
       c.codigo AS categoria_deficiencia
     FROM public.usuarios AS u
     JOIN public.tipos_usuario AS tu
       ON tu.id_tipo_usuario = u.id_tipo_usuario
     LEFT JOIN public.alunos AS a
       ON a.id_usuario = u.id_usuario
     LEFT JOIN public.categorias_deficiencia AS c
       ON c.id_categoria = a.id_categoria
     WHERE u.public_id = $1::uuid`,
    [publicId],
  );
  const row = result.rows[0];
  return row ? mapUsuarioAdministrativo(row) : null;
}

async function findActor(
  database: UsuarioQueryExecutor,
  actorId: string,
): Promise<AtorRow> {
  const publicId = parseUsuarioPublicId(actorId);
  if (!publicId) {
    throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
  }

  const result = await database.query<AtorRow>(
    `SELECT
       u.id_usuario::text AS id,
       tu.codigo AS perfil,
       u.ativo
     FROM public.usuarios AS u
     JOIN public.tipos_usuario AS tu
       ON tu.id_tipo_usuario = u.id_tipo_usuario
     WHERE u.public_id = $1::uuid`,
    [publicId],
  );
  const actor = result.rows[0];

  if (!actor || !actor.ativo) {
    throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
  }
  if (parsePerfil(actor.perfil) !== "COORDENADOR") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }

  return actor;
}

function isPostgresError(
  error: unknown,
): error is Error & { code: string; constraint?: string } {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
  );
}

function rethrowMappedWriteError(error: unknown): never {
  if (isPostgresError(error) && error.code === "23505") {
    if (error.constraint === "uq_usuarios_email_normalizado") {
      throw new ApiError(409, "EMAIL_DUPLICADO", "E-mail já cadastrado.");
    }
    if (error.constraint === "alunos_matricula_key") {
      throw new ApiError(
        409,
        "MATRICULA_DUPLICADA",
        "Matrícula já cadastrada.",
      );
    }
  }

  if (
    isPostgresError(error) &&
    error.code === "23503" &&
    [
      "solicitacoes_id_aluno_fkey",
      "designacoes_id_aluno_fkey",
      "relatorios_id_aluno_fkey",
    ].includes(error.constraint ?? "")
  ) {
    throw new ApiError(
      409,
      "PERFIL_COM_DADOS_VINCULADOS",
      "Não é possível alterar o perfil enquanto houver registros vinculados.",
    );
  }

  throw error;
}

export class UsuarioRepository {
  constructor(private readonly pool: UsuarioDatabasePool) {}

  async findAuthRecordByEmail(
    email: string,
  ): Promise<UsuarioAuthRecord | null> {
    const result = await this.pool.query<UsuarioAuthRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo,
         u.senha_hash,
         u.troca_senha_obrigatoria
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE lower(u.email) = lower($1)
       LIMIT 1`,
      [email],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: formatUsuarioPublicId(row.id),
      email: row.email,
      nome: row.nome,
      perfil: parsePerfil(row.perfil),
      ativo: row.ativo,
      senhaHash: row.senha_hash,
      trocaSenhaObrigatoria: row.troca_senha_obrigatoria,
    };
  }

  async findAuthRecordById(id: string): Promise<UsuarioAuthRecord | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    const result = await this.pool.query<UsuarioAuthRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo,
         u.senha_hash,
         u.troca_senha_obrigatoria
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid`,
      [publicId],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: formatUsuarioPublicId(row.id),
      email: row.email,
      nome: row.nome,
      perfil: parsePerfil(row.perfil),
      ativo: row.ativo,
      senhaHash: row.senha_hash,
      trocaSenhaObrigatoria: row.troca_senha_obrigatoria,
    };
  }

  async findAuthStateById(id: string): Promise<UsuarioAuthState | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    const result = await this.pool.query<UsuarioAuthStateRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo,
         u.troca_senha_obrigatoria
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid`,
      [publicId],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: formatUsuarioPublicId(row.id),
      email: row.email,
      nome: row.nome,
      perfil: parsePerfil(row.perfil),
      ativo: row.ativo,
      trocaSenhaObrigatoria: row.troca_senha_obrigatoria,
    };
  }

  async findPublicById(id: string): Promise<UsuarioPublico | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    const result = await this.pool.query<UsuarioPublicRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid`,
      [publicId],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: formatUsuarioPublicId(row.id),
      email: row.email,
      nome: row.nome,
      perfil: parsePerfil(row.perfil),
      ativo: row.ativo,
    };
  }

  async findProfileById(id: string): Promise<PerfilUsuario | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    const result = await this.pool.query<PerfilAlunoRow>(
      `SELECT
         tu.codigo AS perfil,
         u.nome,
         a.matricula,
         a.curso,
         a.periodo,
         c.codigo AS categoria_deficiencia
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       LEFT JOIN public.alunos AS a
         ON a.id_usuario = u.id_usuario
       LEFT JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = a.id_categoria
       WHERE u.public_id = $1::uuid`,
      [publicId],
    );
    const row = result.rows[0];

    if (
      !row ||
      parsePerfil(row.perfil) !== "ALUNO" ||
      row.matricula === null ||
      row.categoria_deficiencia === null
    ) {
      return null;
    }

    return {
      perfil: "ALUNO",
      dados: {
        matricula: row.matricula,
        nome: row.nome,
        curso: row.curso,
        periodo: row.periodo,
        categoria_deficiencia: row.categoria_deficiencia,
      },
    };
  }

  async listUsers(): Promise<UsuarioAdministrativo[]> {
    const result = await this.pool.query<UsuarioAdminRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo,
         u.tel_num AS telefone,
         a.matricula,
         a.curso,
         a.periodo,
         c.codigo AS categoria_deficiencia
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       LEFT JOIN public.alunos AS a
         ON a.id_usuario = u.id_usuario
       LEFT JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = a.id_categoria
       ORDER BY u.public_id`,
    );

    return result.rows.map(mapUsuarioAdministrativo);
  }

  async createUser(
    input: UsuarioNovo,
    createdById: string,
  ): Promise<UsuarioAdministrativo> {
    try {
      return await this.withTransaction(async (client) => {
        await this.lockCoordinatorType(client);
        const actor = await findActor(client, createdById);

        const inserted = await client.query<
          { id: string; public_id: string } & QueryResultRow
        >(
          `INSERT INTO public.usuarios (
             id_tipo_usuario,
             email,
             senha_hash,
             nome,
             tel_num,
             criado_por,
             troca_senha_obrigatoria
           )
           SELECT
             tipo.id_tipo_usuario,
             $1,
             $2,
             $3,
             $4,
             $5,
             TRUE
           FROM public.tipos_usuario AS tipo
           WHERE tipo.codigo = $6
           RETURNING
             id_usuario::text AS id,
             public_id::text AS public_id`,
          [
            input.email,
            input.senhaHash,
            input.nome,
            input.telefone ?? null,
            actor.id,
            input.perfil,
          ],
        );
        const insertedUser = inserted.rows[0];
        if (!insertedUser) {
          throw new ApiError(
            500,
            "CONFIGURACAO_INVALIDA",
            "O perfil solicitado não está configurado.",
          );
        }

        if (input.perfil === "ALUNO") {
          const student = await client.query<{ id: string } & QueryResultRow>(
            `INSERT INTO public.alunos (
               id_usuario,
               matricula,
               id_categoria,
               curso,
               periodo
             )
             SELECT $1, $2, categoria.id_categoria, $4, $5
             FROM public.categorias_deficiencia AS categoria
             WHERE categoria.codigo = $3
             RETURNING id_aluno::text AS id`,
            [
              insertedUser.id,
              input.matricula,
              input.categoria_deficiencia,
              input.curso ?? null,
              input.periodo ?? null,
            ],
          );
          if (!student.rows[0]) {
            throw new ApiError(
              500,
              "CONFIGURACAO_INVALIDA",
              "A categoria de aluno solicitada não está configurada.",
            );
          }
        }

        await this.recordAudit(
          client,
          actor,
          "CRIAR_USUARIO",
          formatUsuarioPublicId(insertedUser.public_id),
          { perfil: input.perfil },
        );

        const created = await findAdminByUuid(client, insertedUser.public_id);
        if (!created) {
          throw new Error("Não foi possível consultar a conta recém-criada.");
        }
        return created;
      });
    } catch (error) {
      rethrowMappedWriteError(error);
    }
  }

  async updateUser(
    id: string,
    input: UsuarioEdicao,
    actorId: string,
  ): Promise<UsuarioAdministrativo | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    try {
      return await this.withTransaction(async (client) => {
        await this.lockCoordinatorType(client);
        const actor = await findActor(client, actorId);
        const targetResult = await client.query<UsuarioTargetRow>(
          `SELECT
             u.id_usuario::text AS id,
             tu.codigo AS perfil,
             u.ativo
           FROM public.usuarios AS u
           JOIN public.tipos_usuario AS tu
             ON tu.id_tipo_usuario = u.id_tipo_usuario
           WHERE u.public_id = $1::uuid
           FOR UPDATE OF u`,
          [publicId],
        );
        const target = targetResult.rows[0];
        if (!target) {
          return null;
        }

        const currentProfile = parsePerfil(target.perfil);
        const nextProfile = input.perfil ?? currentProfile;
        const hasStudentFields =
          input.matricula !== undefined ||
          input.categoria_deficiencia !== undefined ||
          input.curso !== undefined ||
          input.periodo !== undefined;

        if (nextProfile !== "ALUNO" && hasStudentFields) {
          throw new ApiError(
            400,
            "CAMPOS_INVALIDOS",
            "Dados acadêmicos só podem ser alterados para o perfil ALUNO.",
          );
        }
        if (
          currentProfile === "COORDENADOR" &&
          nextProfile !== "COORDENADOR" &&
          target.ativo
        ) {
          await this.ensureAnotherActiveCoordinator(client, target.id);
        }
        if (currentProfile === "ALUNO" && nextProfile !== "ALUNO") {
          const deleted = await client.query<QueryResultRow & { id: string }>(
            `DELETE FROM public.alunos
             WHERE id_usuario = $1
             RETURNING id_aluno::text AS id`,
            [target.id],
          );
          if (!deleted.rows[0]) {
            throw new ApiError(
              404,
              "PERFIL_NAO_ENCONTRADO",
              "Perfil de aluno não encontrado.",
            );
          }
        }
        if (currentProfile !== "ALUNO" && nextProfile === "ALUNO") {
          if (
            input.matricula === undefined ||
            input.categoria_deficiencia === undefined
          ) {
            throw new ApiError(
              400,
              "DADOS_DE_ALUNO_OBRIGATORIOS",
              "Informe matrícula e categoria para alterar o perfil para ALUNO.",
            );
          }
        }

        const assignments: string[] = [];
        const values: unknown[] = [];
        const addAssignment = (column: string, value: unknown) => {
          values.push(value);
          assignments.push(`${column} = $${values.length + 1}`);
        };

        if (input.nome !== undefined) {
          addAssignment("nome", input.nome);
        }
        if (input.email !== undefined) {
          addAssignment("email", input.email);
        }
        if (input.telefone !== undefined) {
          addAssignment("tel_num", input.telefone);
        }
        if (input.senhaHash !== undefined) {
          addAssignment("senha_hash", input.senhaHash);
          assignments.push("troca_senha_obrigatoria = TRUE");
        }
        if (input.perfil !== undefined) {
          values.push(input.perfil);
          assignments.push(
            `id_tipo_usuario = (
               SELECT id_tipo_usuario FROM public.tipos_usuario
               WHERE codigo = $${values.length + 1}
             )`,
          );
        }

        if (assignments.length > 0) {
          values.push(target.id);
          await client.query(
            `UPDATE public.usuarios
             SET ${assignments.join(", ")}, atualizado_em = NOW()
             WHERE id_usuario = $${values.length}`,
            values,
          );
        }

        if (nextProfile === "ALUNO") {
          if (currentProfile === "ALUNO") {
            await this.updateStudentProfile(client, target.id, input);
          } else {
            await this.insertStudentProfile(client, target.id, input);
          }
        }

        const changedFields = Object.keys(input).filter(
          (field) => field !== "senhaHash",
        );
        await this.recordAudit(
          client,
          actor,
          "ATUALIZAR_USUARIO",
          id,
          { campos: changedFields },
        );

        return findAdminByUuid(client, publicId);
      });
    } catch (error) {
      rethrowMappedWriteError(error);
    }
  }

  async changeInitialPassword(
    id: string,
    currentHash: string,
    newHash: string,
  ): Promise<void> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      throw new ApiError(
        401,
        "TOKEN_INVALIDO",
        "Token inválido ou expirado.",
      );
    }

    await this.withTransaction(async (client) => {
      const targetResult = await client.query<
        QueryResultRow & {
          id: string;
          perfil: string;
          ativo: boolean;
          senha_hash: string;
          troca_senha_obrigatoria: boolean;
        }
      >(
        `SELECT
           u.id_usuario::text AS id,
           tu.codigo AS perfil,
           u.ativo,
           u.senha_hash,
           u.troca_senha_obrigatoria
         FROM public.usuarios AS u
         JOIN public.tipos_usuario AS tu
           ON tu.id_tipo_usuario = u.id_tipo_usuario
         WHERE u.public_id = $1::uuid
         FOR UPDATE OF u`,
        [publicId],
      );
      const target = targetResult.rows[0];
      if (!target || !target.ativo) {
        throw new ApiError(
          401,
          "TOKEN_INVALIDO",
          "Token inválido ou expirado.",
        );
      }
      if (!target.troca_senha_obrigatoria) {
        throw new ApiError(
          409,
          "TROCA_SENHA_NAO_NECESSARIA",
          "A conta não exige troca da senha inicial.",
        );
      }
      if (target.senha_hash !== currentHash) {
        throw new ApiError(
          409,
          "CONTA_ATUALIZADA",
          "A senha da conta foi alterada. Faça login novamente.",
        );
      }

      const updated = await client.query<QueryResultRow & { id: string }>(
        `UPDATE public.usuarios
         SET senha_hash = $1,
             troca_senha_obrigatoria = FALSE,
             atualizado_em = NOW()
         WHERE id_usuario = $2
           AND senha_hash = $3
           AND troca_senha_obrigatoria = TRUE
         RETURNING id_usuario::text AS id`,
        [newHash, target.id, currentHash],
      );
      if (!updated.rows[0]) {
        throw new ApiError(
          409,
          "CONTA_ATUALIZADA",
          "A senha da conta foi alterada. Faça login novamente.",
        );
      }

      await this.recordAudit(
        client,
        {
          id: target.id,
          perfil: parsePerfil(target.perfil),
          ativo: target.ativo,
        },
        "ALTERAR_SENHA_INICIAL",
        id,
        {},
      );
    });
  }

  async setUserActive(
    id: string,
    active: boolean,
    actorId: string,
  ): Promise<UsuarioAdministrativo | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    try {
      return await this.withTransaction(async (client) => {
        await this.lockCoordinatorType(client);
        const actor = await findActor(client, actorId);
        const targetResult = await client.query<UsuarioTargetRow>(
          `SELECT
             u.id_usuario::text AS id,
             tu.codigo AS perfil,
             u.ativo
           FROM public.usuarios AS u
           JOIN public.tipos_usuario AS tu
             ON tu.id_tipo_usuario = u.id_tipo_usuario
           WHERE u.public_id = $1::uuid
           FOR UPDATE OF u`,
          [publicId],
        );
        const target = targetResult.rows[0];
        if (!target) {
          return null;
        }

        const profile = parsePerfil(target.perfil);
        if (
          !active &&
          profile === "COORDENADOR" &&
          target.ativo
        ) {
          await this.ensureAnotherActiveCoordinator(client, target.id);
        }

        if (target.ativo === active) {
          return findAdminByUuid(client, publicId);
        }

        await client.query(
          `UPDATE public.usuarios
           SET ativo = $1, atualizado_em = NOW()
           WHERE id_usuario = $2`,
          [active, target.id],
        );
        await this.recordAudit(
          client,
          actor,
          active ? "REATIVAR_USUARIO" : "DESATIVAR_USUARIO",
          id,
          {},
        );

        return findAdminByUuid(client, publicId);
      });
    } catch (error) {
      rethrowMappedWriteError(error);
    }
  }

  private async withTransaction<T>(
    operation: (client: UsuarioQueryClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "A transação do usuário falhou e não pôde ser revertida.",
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private async lockCoordinatorType(
    client: UsuarioQueryClient,
  ): Promise<void> {
    const result = await client.query<QueryResultRow & { id: string }>(
      `SELECT id_tipo_usuario::text AS id
       FROM public.tipos_usuario
       WHERE codigo = 'COORDENADOR'
       FOR UPDATE`,
    );
    if (!result.rows[0]) {
      throw new ApiError(
        500,
        "CONFIGURACAO_INVALIDA",
        "O perfil de coordenação não está configurado.",
      );
    }
  }

  private async ensureAnotherActiveCoordinator(
    client: UsuarioQueryClient,
    targetId: string,
  ): Promise<void> {
    const result = await client.query<
      QueryResultRow & { has_other_active: boolean }
    >(
      `SELECT EXISTS (
         SELECT 1
         FROM public.usuarios AS u
         JOIN public.tipos_usuario AS tipo
           ON tipo.id_tipo_usuario = u.id_tipo_usuario
         WHERE tipo.codigo = 'COORDENADOR'
           AND u.ativo = TRUE
           AND u.id_usuario <> $1
       ) AS has_other_active`,
      [targetId],
    );
    if (result.rows[0]?.has_other_active !== true) {
      throw new ApiError(
        409,
        "ULTIMO_COORDENADOR_ATIVO",
        "Não é permitido remover o último coordenador ativo.",
      );
    }
  }

  private async insertStudentProfile(
    client: UsuarioQueryClient,
    userId: string,
    input: UsuarioEdicao,
  ): Promise<void> {
    if (
      input.matricula === undefined ||
      input.categoria_deficiencia === undefined
    ) {
      throw new ApiError(
        400,
        "DADOS_DE_ALUNO_OBRIGATORIOS",
        "Informe matrícula e categoria para criar o perfil de aluno.",
      );
    }

    const result = await client.query<QueryResultRow & { id: string }>(
      `INSERT INTO public.alunos (
         id_usuario,
         matricula,
         id_categoria,
         curso,
         periodo
       )
       SELECT $1, $2, categoria.id_categoria, $4, $5
       FROM public.categorias_deficiencia AS categoria
       WHERE categoria.codigo = $3
       RETURNING id_aluno::text AS id`,
      [
        userId,
        input.matricula,
        input.categoria_deficiencia,
        input.curso ?? null,
        input.periodo ?? null,
      ],
    );
    if (!result.rows[0]) {
      throw new ApiError(
        500,
        "CONFIGURACAO_INVALIDA",
        "A categoria de aluno solicitada não está configurada.",
      );
    }
  }

  private async updateStudentProfile(
    client: UsuarioQueryClient,
    userId: string,
    input: UsuarioEdicao,
  ): Promise<void> {
    const assignments: string[] = [];
    const values: unknown[] = [userId];
    const addAssignment = (column: string, value: unknown) => {
      values.push(value);
      assignments.push(`${column} = $${values.length}`);
    };

    if (input.matricula !== undefined) {
      addAssignment("matricula", input.matricula);
    }
    if (input.curso !== undefined) {
      addAssignment("curso", input.curso);
    }
    if (input.periodo !== undefined) {
      addAssignment("periodo", input.periodo);
    }
    if (input.categoria_deficiencia !== undefined) {
      values.push(input.categoria_deficiencia);
      assignments.push(
        `id_categoria = (
           SELECT id_categoria FROM public.categorias_deficiencia
           WHERE codigo = $${values.length}
         )`,
      );
    }

    if (assignments.length === 0) {
      return;
    }

    const result = await client.query<QueryResultRow & { id: string }>(
      `UPDATE public.alunos
       SET ${assignments.join(", ")}
       WHERE id_usuario = $1
       RETURNING id_aluno::text AS id`,
      values,
    );
    if (!result.rows[0]) {
      throw new ApiError(
        404,
        "PERFIL_NAO_ENCONTRADO",
        "Perfil de aluno não encontrado.",
      );
    }
  }

  private async recordAudit(
    client: UsuarioQueryClient,
    actor: AtorRow,
    action: string,
    targetId: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    await client.query(
      `INSERT INTO public.auditoria (
         ator_id_usuario,
         ator_papel_snapshot,
         acao,
         entidade,
         alvo_id,
         detalhes
       )
       VALUES ($1, $2, $3, 'usuario', $4, $5::jsonb)`,
      [actor.id, actor.perfil, action, targetId, JSON.stringify(details)],
    );
  }
}
