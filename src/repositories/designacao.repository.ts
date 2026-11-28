import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type {
  AlunoAdministrativo,
  AlunoDesignado,
  CriarDesignacaoInput,
  DesignacaoCriada,
  DesignacaoListaItem,
} from "../models/Designacao.js";

export interface DesignacaoQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface DesignacaoQueryClient extends DesignacaoQueryExecutor {
  release(): void;
}

export interface DesignacaoDatabasePool extends DesignacaoQueryExecutor {
  connect(): Promise<DesignacaoQueryClient>;
}

export interface DesignacaoStore {
  create(
    actorId: string,
    input: CriarDesignacaoInput,
  ): Promise<DesignacaoCriada>;
  listAll(): Promise<DesignacaoListaItem[]>;
  end(actorId: string, designationId: string): Promise<DesignacaoListaItem>;
  listStudents(): Promise<AlunoAdministrativo[]>;
  listActiveStudentsForAssistant(
    assistantId: string,
  ): Promise<AlunoDesignado[]>;
}

interface IdRow extends QueryResultRow {
  id: string;
}

interface DesignacaoCriadaRow extends QueryResultRow {
  public_id: string;
  data_inicio: string;
  data_fim: string | null;
  encerrada_em: Date | null;
  ativa: boolean;
  criado_em: Date;
}

interface DesignacaoListaRow extends QueryResultRow {
  designacao_public_id: string;
  aluno_public_id: string;
  aluno_nome: string;
  matricula: string;
  assistente_public_id: string;
  assistente_nome: string;
  data_inicio: string;
  data_fim: string | null;
  encerrada_em: Date | null;
  ativa: boolean;
  criado_em: Date;
}

interface AlunoDesignadoRow extends QueryResultRow {
  aluno_public_id: string;
  matricula: string;
  aluno_nome: string;
  categoria_funcional: string;
}

interface AlunoAdministrativoRow extends QueryResultRow {
  aluno_public_id: string;
  matricula: string;
  aluno_nome: string;
  categoria_funcional: string;
  ativo: boolean;
}

const userPrefix = "usr_";
const studentPrefix = "alu_";
const designationPrefix = "des_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parsePublicId(id: string, prefix: string): string | null {
  if (!id.startsWith(prefix)) {
    return null;
  }

  const uuid = id.slice(prefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

function formatPublicId(prefix: string, uuid: string): string {
  return `${prefix}${uuid.toLowerCase()}`;
}

function mapDesignation(row: DesignacaoListaRow): DesignacaoListaItem {
  return {
    id: formatPublicId(designationPrefix, row.designacao_public_id),
    alunoId: formatPublicId(studentPrefix, row.aluno_public_id),
    alunoNome: row.aluno_nome,
    matricula: row.matricula,
    assistenteId: formatPublicId(userPrefix, row.assistente_public_id),
    assistenteNome: row.assistente_nome,
    dataInicio: row.data_inicio,
    dataFim: row.data_fim,
    encerradaEm: row.encerrada_em?.toISOString() ?? null,
    ativa: row.ativa,
    criadoEm: row.criado_em.toISOString(),
  };
}

export class DesignacaoRepository implements DesignacaoStore {
  constructor(private readonly pool: DesignacaoDatabasePool) {}

  async create(
    actorId: string,
    input: CriarDesignacaoInput,
  ): Promise<DesignacaoCriada> {
    const actorUuid = parsePublicId(actorId, userPrefix);
    const studentUuid = parsePublicId(input.alunoId, studentPrefix);
    const assistantUuid = parsePublicId(input.assistenteId, userPrefix);
    if (!actorUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const actor = await client.query<IdRow>(
        `SELECT u.id_usuario::text AS id
         FROM public.usuarios AS u
         JOIN public.tipos_usuario AS t
           ON t.id_tipo_usuario = u.id_tipo_usuario
         WHERE u.public_id = $1::uuid
           AND u.ativo = TRUE
           AND t.codigo = 'COORDENADOR'
         FOR SHARE OF u`,
        [actorUuid],
      );
      if (!actor.rows[0]) {
        throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
      }

      if (!studentUuid) {
        throw new ApiError(
          404,
          "ALUNO_NAO_ENCONTRADO",
          "Aluno não encontrado.",
        );
      }
      const student = await client.query<IdRow>(
        `SELECT a.id_aluno::text AS id
         FROM public.alunos AS a
         JOIN public.usuarios AS u ON u.id_usuario = a.id_usuario
         JOIN public.tipos_usuario AS t
           ON t.id_tipo_usuario = u.id_tipo_usuario
         WHERE a.public_id = $1::uuid
           AND u.ativo = TRUE
           AND t.codigo = 'ALUNO'
         FOR UPDATE OF a, u`,
        [studentUuid],
      );
      if (!student.rows[0]) {
        throw new ApiError(
          404,
          "ALUNO_NAO_ENCONTRADO",
          "Aluno não encontrado.",
        );
      }

      if (!assistantUuid) {
        throw new ApiError(
          404,
          "ASSISTENTE_NAO_ENCONTRADO",
          "Assistente não encontrado.",
        );
      }
      const assistant = await client.query<IdRow>(
        `SELECT u.id_usuario::text AS id
         FROM public.usuarios AS u
         JOIN public.tipos_usuario AS t
           ON t.id_tipo_usuario = u.id_tipo_usuario
         WHERE u.public_id = $1::uuid
           AND u.ativo = TRUE
           AND t.codigo = 'ASSISTENTE'
         FOR UPDATE OF u`,
        [assistantUuid],
      );
      if (!assistant.rows[0]) {
        throw new ApiError(
          404,
          "ASSISTENTE_NAO_ENCONTRADO",
          "Assistente não encontrado.",
        );
      }

      const studentId = student.rows[0].id;
      const overlap = await client.query(
        `SELECT 1
         FROM public.designacoes
         WHERE id_aluno = $1
           AND encerrada_em IS NULL
           AND ($2::date IS NULL OR data_inicio <= $2::date)
           AND (data_fim IS NULL OR data_fim >= $3::date)
         LIMIT 1`,
        [studentId, input.dataFim ?? null, input.dataInicio],
      );
      if (overlap.rows.length > 0) {
        throw new ApiError(
          409,
          "DESIGNACAO_CONFLITANTE",
          "Já existe uma designação conflitante para este aluno.",
        );
      }

      const created = await client.query<DesignacaoCriadaRow>(
        `INSERT INTO public.designacoes
           (id_aluno, id_assistente, criado_por, data_inicio, data_fim)
         VALUES ($1, $2, $3, $4::date, $5::date)
         RETURNING
           public_id::text AS public_id,
           data_inicio::text AS data_inicio,
           data_fim::text AS data_fim,
           encerrada_em,
           (encerrada_em IS NULL
             AND data_inicio <= CURRENT_DATE
             AND (data_fim IS NULL OR data_fim >= CURRENT_DATE)) AS ativa,
           criado_em`,
        [
          studentId,
          assistant.rows[0].id,
          actor.rows[0].id,
          input.dataInicio,
          input.dataFim ?? null,
        ],
      );
      const row = created.rows[0];
      if (!row) {
        throw new Error("INSERT de designação não retornou o registro criado.");
      }

      await client.query("COMMIT");
      return {
        id: formatPublicId(designationPrefix, row.public_id),
        alunoId: formatPublicId(studentPrefix, studentUuid),
        assistenteId: formatPublicId(userPrefix, assistantUuid),
        dataInicio: row.data_inicio,
        dataFim: row.data_fim,
        encerradaEm: row.encerrada_em?.toISOString() ?? null,
        ativa: row.ativa,
        criadoEm: row.criado_em.toISOString(),
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a transação de criação de designação.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async listAll(): Promise<DesignacaoListaItem[]> {
    const result = await this.pool.query<DesignacaoListaRow>(
      `SELECT
         d.public_id::text AS designacao_public_id,
         a.public_id::text AS aluno_public_id,
         ua.nome AS aluno_nome,
         a.matricula,
         u.public_id::text AS assistente_public_id,
         u.nome AS assistente_nome,
         d.data_inicio::text AS data_inicio,
         d.data_fim::text AS data_fim,
         d.encerrada_em,
         (d.encerrada_em IS NULL
           AND d.data_inicio <= CURRENT_DATE
           AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)) AS ativa,
         d.criado_em
       FROM public.designacoes AS d
       JOIN public.alunos AS a ON a.id_aluno = d.id_aluno
       JOIN public.usuarios AS ua ON ua.id_usuario = a.id_usuario
       JOIN public.usuarios AS u ON u.id_usuario = d.id_assistente
       ORDER BY d.criado_em DESC, d.id_designacao DESC`,
    );

    return result.rows.map(mapDesignation);
  }

  async end(
    actorId: string,
    designationId: string,
  ): Promise<DesignacaoListaItem> {
    const actorUuid = parsePublicId(actorId, userPrefix);
    const designationUuid = parsePublicId(designationId, designationPrefix);
    if (!actorUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }
    if (!designationUuid) {
      throw new ApiError(
        404,
        "DESIGNACAO_NAO_ENCONTRADA",
        "Designação não encontrada.",
      );
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const actor = await client.query<IdRow>(
        `SELECT u.id_usuario::text AS id
         FROM public.usuarios AS u
         JOIN public.tipos_usuario AS t
           ON t.id_tipo_usuario = u.id_tipo_usuario
         WHERE u.public_id = $1::uuid
           AND u.ativo = TRUE
           AND t.codigo = 'COORDENADOR'
         FOR SHARE OF u`,
        [actorUuid],
      );
      if (!actor.rows[0]) {
        throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
      }

      const target = await client.query<IdRow>(
        `SELECT d.id_designacao::text AS id
         FROM public.designacoes AS d
         WHERE d.public_id = $1::uuid
           AND d.encerrada_em IS NULL
           AND d.data_inicio <= CURRENT_DATE
           AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
         FOR UPDATE OF d`,
        [designationUuid],
      );
      const targetId = target.rows[0]?.id;
      if (!targetId) {
        throw new ApiError(
          409,
          "DESIGNACAO_INATIVA",
          "A designação não está ativa ou já foi encerrada.",
        );
      }

      await client.query(
        "UPDATE public.designacoes SET encerrada_em = NOW() WHERE id_designacao = $1",
        [targetId],
      );
      await client.query(
        `INSERT INTO public.auditoria (
           ator_id_usuario,
           ator_papel_snapshot,
           acao,
           entidade,
           alvo_id
         )
         VALUES ($1, 'COORDENADOR', 'ENCERRAR_DESIGNACAO', 'designacao', $2)`,
        [actor.rows[0].id, designationId],
      );
      const ended = await client.query<DesignacaoListaRow>(
        `SELECT
           d.public_id::text AS designacao_public_id,
           a.public_id::text AS aluno_public_id,
           aluno.nome AS aluno_nome,
           a.matricula,
           assistente.public_id::text AS assistente_public_id,
           assistente.nome AS assistente_nome,
           d.data_inicio::text AS data_inicio,
           d.data_fim::text AS data_fim,
           d.encerrada_em,
           FALSE AS ativa,
           d.criado_em
         FROM public.designacoes AS d
         JOIN public.alunos AS a ON a.id_aluno = d.id_aluno
         JOIN public.usuarios AS aluno ON aluno.id_usuario = a.id_usuario
         JOIN public.usuarios AS assistente
           ON assistente.id_usuario = d.id_assistente
         WHERE d.id_designacao = $1`,
        [targetId],
      );
      const row = ended.rows[0];
      if (!row) {
        throw new Error("Designação encerrada não foi retornada.");
      }

      await client.query("COMMIT");
      return mapDesignation(row);
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter o encerramento da designação.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async listStudents(): Promise<AlunoAdministrativo[]> {
    const result = await this.pool.query<AlunoAdministrativoRow>(
      `SELECT
         a.public_id::text AS aluno_public_id,
         a.matricula,
         u.nome AS aluno_nome,
         c.codigo AS categoria_funcional,
         u.ativo
       FROM public.alunos AS a
       JOIN public.usuarios AS u ON u.id_usuario = a.id_usuario
       JOIN public.tipos_usuario AS t
         ON t.id_tipo_usuario = u.id_tipo_usuario
       JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = a.id_categoria
       WHERE t.codigo = 'ALUNO'
       ORDER BY u.nome, a.matricula, a.public_id`,
    );

    return result.rows.map((row) => ({
      id: formatPublicId(studentPrefix, row.aluno_public_id),
      matricula: row.matricula,
      nome: row.aluno_nome,
      categoriaFuncional: row.categoria_funcional,
      ativo: row.ativo,
    }));
  }

  async listActiveStudentsForAssistant(
    assistantId: string,
  ): Promise<AlunoDesignado[]> {
    const assistantUuid = parsePublicId(assistantId, userPrefix);
    if (!assistantUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }

    const result = await this.pool.query<AlunoDesignadoRow>(
      `SELECT
         a.public_id::text AS aluno_public_id,
         a.matricula,
         aluno.nome AS aluno_nome,
         c.codigo AS categoria_funcional
       FROM public.designacoes AS d
       JOIN public.usuarios AS assistente
         ON assistente.id_usuario = d.id_assistente
       JOIN public.tipos_usuario AS ta
         ON ta.id_tipo_usuario = assistente.id_tipo_usuario
       JOIN public.alunos AS a ON a.id_aluno = d.id_aluno
       JOIN public.usuarios AS aluno ON aluno.id_usuario = a.id_usuario
       JOIN public.tipos_usuario AS tal
         ON tal.id_tipo_usuario = aluno.id_tipo_usuario
       JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = a.id_categoria
       WHERE assistente.public_id = $1::uuid
         AND assistente.ativo = TRUE
         AND ta.codigo = 'ASSISTENTE'
         AND aluno.ativo = TRUE
         AND tal.codigo = 'ALUNO'
         AND c.ativo = TRUE
         AND d.encerrada_em IS NULL
         AND d.data_inicio <= CURRENT_DATE
         AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
       ORDER BY aluno.nome, a.matricula`,
      [assistantUuid],
    );

    return result.rows.map((row) => ({
      id: formatPublicId(studentPrefix, row.aluno_public_id),
      matricula: row.matricula,
      nome: row.aluno_nome,
      categoriaFuncional: row.categoria_funcional,
    }));
  }
}
