import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type { AvaliacaoRelatorio } from "../models/AvaliacaoRelatorio.js";
import {
  isCategoriaDeficiencia,
} from "../models/Formulario.js";
import type { Relatorio, SituacaoRelatorio, TipoRelatorio } from "../models/Relatorio.js";
import type { CursorPage, PageRequest } from "../models/Pagination.js";
import { SITUACOES_RELATORIO, TIPOS_RELATORIO } from "../models/Relatorio.js";
import type { CriarRelatorioInput } from "../schemas/relatorio.schema.js";
import { dateOnlySchema } from "../schemas/date.schema.js";
import { decodePageCursor, encodePageCursor } from "../utils/pageCursor.js";

export interface RelatorioQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface RelatorioQueryClient extends RelatorioQueryExecutor {
  release(): void;
}

export interface RelatorioDatabasePool extends RelatorioQueryExecutor {
  connect(): Promise<RelatorioQueryClient>;
}

export interface RelatorioStore {
  create(
    actorId: string,
    input: CriarRelatorioInput,
  ): Promise<Relatorio>;
  listForAssistant(
    assistantId: string,
    pagination: PageRequest,
  ): Promise<CursorPage<Relatorio>>;
}

interface IdRow extends QueryResultRow {
  id: string;
}

interface StudentContextRow extends QueryResultRow {
  aluno_id: string;
  categoria_id: string;
  categoria_codigo: string;
}

interface AssignmentRow extends QueryResultRow {
  id: string;
}

interface AspectRow extends QueryResultRow {
  id: string;
  codigo: string;
  nome: string;
}

interface ReportIdRow extends QueryResultRow {
  id: string;
  public_id: string;
  data_relatorio: string;
}

interface ReportRow extends QueryResultRow {
  id_relatorio_interno: string;
  relatorio_public_id: string;
  aluno_public_id: string;
  assistente_public_id: string;
  designacao_public_id: string | null;
  categoria_id_snapshot: string;
  categoria_codigo_snapshot: string;
  data_relatorio: string;
  data_inicio: string;
  data_fim: string;
  materia: string;
  titulo: string;
  tipo: string;
  descricao: string;
  observacao: string;
  campos_especificos: unknown;
  situacao: string;
  criado_em: Date;
}

interface EvaluationRow extends QueryResultRow {
  relatorio_id_interno: string;
  aspecto_codigo: string;
  aspecto_nome: string;
  nota: number;
  comentario: string;
}

interface ActiveAspect {
  id: string;
  codigo: string;
  nome: string;
}

const userPrefix = "usr_";
const studentPrefix = "alu_";
const reportPrefix = "rel_";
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

function isTipoRelatorio(value: string): value is TipoRelatorio {
  return TIPOS_RELATORIO.some((tipo) => tipo === value);
}

function isSituacaoRelatorio(value: string): value is SituacaoRelatorio {
  return SITUACOES_RELATORIO.some((situacao) => situacao === value);
}

function isNotaRelatorio(value: number): value is AvaliacaoRelatorio["nota"] {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
}

function isUnknownRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapReport(
  row: ReportRow,
  evaluations: AvaliacaoRelatorio[],
): Relatorio {
  if (!isCategoriaDeficiencia(row.categoria_codigo_snapshot)) {
    throw new Error("Categoria snapshot desconhecida no banco de dados.");
  }
  if (!isTipoRelatorio(row.tipo)) {
    throw new Error("Tipo de relatório desconhecido no banco de dados.");
  }
  if (!isSituacaoRelatorio(row.situacao)) {
    throw new Error("Situação de relatório desconhecida no banco de dados.");
  }
  if (!isUnknownRecord(row.campos_especificos)) {
    throw new Error("Campos específicos inválidos no banco de dados.");
  }

  return {
    id: formatPublicId(reportPrefix, row.relatorio_public_id),
    alunoId: formatPublicId(studentPrefix, row.aluno_public_id),
    assistenteAutorId: formatPublicId(userPrefix, row.assistente_public_id),
    designacaoId: row.designacao_public_id
      ? formatPublicId(designationPrefix, row.designacao_public_id)
      : null,
    categoriaIdSnapshot: row.categoria_id_snapshot,
    categoriaFuncional: row.categoria_codigo_snapshot,
    dataRelatorio: row.data_relatorio,
    dataInicio: row.data_inicio,
    dataFim: row.data_fim,
    materia: row.materia,
    titulo: row.titulo,
    tipo: row.tipo,
    descricao: row.descricao,
    observacao: row.observacao,
    camposEspecificos: row.campos_especificos,
    situacao: row.situacao,
    criadoEm: row.criado_em.toISOString(),
    avaliacoes: evaluations,
  };
}

export class RelatorioRepository implements RelatorioStore {
  constructor(private readonly pool: RelatorioDatabasePool) {}

  async create(
    actorId: string,
    input: CriarRelatorioInput,
  ): Promise<Relatorio> {
    const actorUuid = parsePublicId(actorId, userPrefix);
    const studentUuid = parsePublicId(input.aluno_id, studentPrefix);
    if (!actorUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }
    if (!studentUuid) {
      throw new ApiError(
        404,
        "ALUNO_NAO_ENCONTRADO",
        "Aluno não encontrado.",
      );
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const actorResult = await client.query<IdRow>(
        `SELECT u.id_usuario::text AS id
         FROM public.usuarios AS u
         JOIN public.tipos_usuario AS t
           ON t.id_tipo_usuario = u.id_tipo_usuario
         WHERE u.public_id = $1::uuid
           AND u.ativo = TRUE
           AND t.codigo = 'ASSISTENTE'
         FOR SHARE OF u`,
        [actorUuid],
      );
      const actor = actorResult.rows[0];
      if (!actor) {
        throw new ApiError(
          403,
          "PERMISSAO_NEGADA",
          "Acesso não permitido.",
        );
      }

      const studentResult = await client.query<StudentContextRow>(
        `SELECT
           a.id_aluno::text AS aluno_id,
           a.id_categoria::text AS categoria_id,
           c.codigo AS categoria_codigo
         FROM public.alunos AS a
         JOIN public.usuarios AS u
           ON u.id_usuario = a.id_usuario
         JOIN public.tipos_usuario AS t
           ON t.id_tipo_usuario = u.id_tipo_usuario
         JOIN public.categorias_deficiencia AS c
           ON c.id_categoria = a.id_categoria
         WHERE a.public_id = $1::uuid
           AND u.ativo = TRUE
           AND t.codigo = 'ALUNO'
           AND c.ativo = TRUE
         FOR UPDATE OF a, u`,
        [studentUuid],
      );
      const student = studentResult.rows[0];
      if (!student || !isCategoriaDeficiencia(student.categoria_codigo)) {
        throw new ApiError(
          404,
          "ALUNO_NAO_ENCONTRADO",
          "Aluno não encontrado.",
        );
      }

      const assignments = await client.query<AssignmentRow>(
        `SELECT d.id_designacao::text AS id
         FROM public.designacoes AS d
         WHERE d.id_aluno = $1
           AND d.id_assistente = $2
           AND d.data_inicio <= CURRENT_DATE
           AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
         FOR SHARE OF d`,
        [student.aluno_id, actor.id],
      );
      if (assignments.rows.length === 0) {
        throw new ApiError(
          404,
          "ALUNO_NAO_ENCONTRADO",
          "Aluno não encontrado.",
        );
      }
      if (assignments.rows.length !== 1) {
        throw new ApiError(
          409,
          "DESIGNACAO_AMBIGUA",
          "O aluno possui mais de uma designação ativa para este assistente.",
        );
      }

      const aspectResult = await client.query<AspectRow>(
        `SELECT
           aspecto.id_aspecto::text AS id,
           aspecto.codigo,
           aspecto.nome
         FROM public.aspectos_avaliacao AS aspecto
         WHERE aspecto.id_categoria = $1
           AND aspecto.ativo = TRUE
         ORDER BY aspecto.codigo
         FOR SHARE OF aspecto`,
        [student.categoria_id],
      );
      const aspects: ActiveAspect[] = aspectResult.rows;
      if (aspects.length === 0) {
        throw new ApiError(
          409,
          "CATEGORIA_SEM_ASPECTOS",
          "A categoria do aluno não possui aspectos de avaliação ativos.",
        );
      }

      const evaluationsByCode = input.avaliacoes;
      const receivedCodes = Object.keys(evaluationsByCode);
      const expectedCodes = new Set(aspects.map((aspect) => aspect.codigo));
      if (
        receivedCodes.length !== expectedCodes.size ||
        [...expectedCodes].some((code) => !Object.hasOwn(evaluationsByCode, code))
      ) {
        throw new ApiError(
          400,
          "ASPECTOS_INVALIDOS",
          "Informe exatamente os aspectos ativos da categoria do aluno.",
        );
      }

      const reportResult = await client.query<ReportIdRow>(
        `INSERT INTO public.relatorios
           (id_aluno, id_assistente_autor, id_designacao,
            id_categoria_snapshot, data_relatorio, data_inicio, data_fim,
            materia, titulo, tipo, descricao, observacao, situacao)
         VALUES
           ($1, $2, $3, $4, $5::date, $6::date, $7::date,
            $8, $9, $10, $11, $12, $13)
         RETURNING id_relatorio::text AS id`,
        [
          student.aluno_id,
          actor.id,
          assignments.rows[0]?.id,
          student.categoria_id,
          input.data_relatorio,
          input.data_inicio,
          input.data_fim,
          input.materia,
          input.titulo,
          input.tipo,
          input.descricao,
          input.observacao,
          input.situacao,
        ],
      );
      const reportId = reportResult.rows[0]?.id;
      if (!reportId) {
        throw new Error("INSERT de relatório não retornou o registro criado.");
      }

      const aspectsByCode = new Map(
        aspects.map((aspect) => [aspect.codigo, aspect]),
      );
      const evaluationValues: unknown[] = [];
      for (const [code, evaluation] of Object.entries(evaluationsByCode)) {
        const aspect = aspectsByCode.get(code);
        if (!aspect) {
          throw new ApiError(
            400,
            "ASPECTOS_INVALIDOS",
            "Informe exatamente os aspectos ativos da categoria do aluno.",
          );
        }
        evaluationValues.push(
          reportId,
          aspect.id,
          aspect.nome,
          evaluation.nota,
          evaluation.comentario,
        );
      }

      const evaluationPlaceholders = Object.keys(evaluationsByCode)
        .map((_, index) => {
          const offset = index * 5;
          return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5})`;
        })
        .join(", ");
      await client.query(
        `INSERT INTO public.avaliacoes_relatorio
           (id_relatorio, id_aspecto, nome_aspecto_snapshot, nota, comentario)
         VALUES ${evaluationPlaceholders}`,
        evaluationValues,
      );

      const [created] = await this.loadReports(client, [reportId]);
      if (!created) {
        throw new Error("Não foi possível carregar o relatório criado.");
      }

      await client.query("COMMIT");
      return created;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a transação de criação de relatório.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async listForAssistant(
    assistantId: string,
    pagination: PageRequest,
  ): Promise<CursorPage<Relatorio>> {
    const assistantUuid = parsePublicId(assistantId, userPrefix);
    if (!assistantUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }

    const cursor = decodePageCursor(
      pagination.cursor,
      (value) => dateOnlySchema.safeParse(value).success,
    );
    const result = await this.pool.query<ReportIdRow>(
      `SELECT
         relatorio.id_relatorio::text AS id,
         relatorio.public_id::text AS public_id,
         relatorio.data_relatorio::text AS data_relatorio
       FROM public.relatorios AS relatorio
       JOIN public.usuarios AS assistente
         ON assistente.id_usuario = relatorio.id_assistente_autor
       JOIN public.tipos_usuario AS tipo
         ON tipo.id_tipo_usuario = assistente.id_tipo_usuario
       WHERE assistente.public_id = $1::uuid
         AND assistente.ativo = TRUE
         AND tipo.codigo = 'ASSISTENTE'
         AND (
           $2::date IS NULL
           OR (relatorio.data_relatorio, relatorio.public_id)
             < ($2::date, $3::uuid)
         )
       ORDER BY relatorio.data_relatorio DESC, relatorio.public_id DESC
       LIMIT $4::int`,
      [
        assistantUuid,
        cursor?.sortValue ?? null,
        cursor?.publicId ?? null,
        pagination.limit + 1,
      ],
    );

    const hasNextPage = result.rows.length > pagination.limit;
    const pageRows = result.rows.slice(0, pagination.limit);
    const items = await this.loadReports(
      this.pool,
      pageRows.map((row) => row.id),
    );
    const lastRow = pageRows.at(-1);

    return {
      items,
      nextCursor: hasNextPage && lastRow
        ? encodePageCursor({
            sortValue: lastRow.data_relatorio,
            publicId: lastRow.public_id,
          })
        : null,
    };
  }

  private async loadReports(
    executor: RelatorioQueryExecutor,
    internalIds: string[],
  ): Promise<Relatorio[]> {
    if (internalIds.length === 0) {
      return [];
    }

    const reportResult = await executor.query<ReportRow>(
      `SELECT
         relatorio.id_relatorio::text AS id_relatorio_interno,
         relatorio.public_id::text AS relatorio_public_id,
         aluno.public_id::text AS aluno_public_id,
         assistente.public_id::text AS assistente_public_id,
         designacao.public_id::text AS designacao_public_id,
         relatorio.id_categoria_snapshot::text AS categoria_id_snapshot,
         categoria.codigo AS categoria_codigo_snapshot,
         relatorio.data_relatorio::text AS data_relatorio,
         relatorio.data_inicio::text AS data_inicio,
         relatorio.data_fim::text AS data_fim,
         relatorio.materia,
         relatorio.titulo,
         relatorio.tipo,
         relatorio.descricao,
         relatorio.observacao,
         relatorio.campos_especificos,
         relatorio.situacao,
         relatorio.criado_em
       FROM public.relatorios AS relatorio
       JOIN public.alunos AS aluno
         ON aluno.id_aluno = relatorio.id_aluno
       JOIN public.usuarios AS assistente
         ON assistente.id_usuario = relatorio.id_assistente_autor
       JOIN public.categorias_deficiencia AS categoria
         ON categoria.id_categoria = relatorio.id_categoria_snapshot
       LEFT JOIN public.designacoes AS designacao
         ON designacao.id_designacao = relatorio.id_designacao
       WHERE relatorio.id_relatorio = ANY($1::bigint[])
       ORDER BY array_position($1::bigint[], relatorio.id_relatorio)`,
      [internalIds],
    );

    const evaluationResult = await executor.query<EvaluationRow>(
      `SELECT
         avaliacao.id_relatorio::text AS relatorio_id_interno,
         aspecto.codigo AS aspecto_codigo,
         COALESCE(avaliacao.nome_aspecto_snapshot, aspecto.nome) AS aspecto_nome,
         avaliacao.nota,
         avaliacao.comentario
       FROM public.avaliacoes_relatorio AS avaliacao
       JOIN public.aspectos_avaliacao AS aspecto
         ON aspecto.id_aspecto = avaliacao.id_aspecto
       WHERE avaliacao.id_relatorio = ANY($1::bigint[])
       ORDER BY avaliacao.id_relatorio, aspecto.codigo`,
      [internalIds],
    );

    const evaluationsByReport = new Map<string, AvaliacaoRelatorio[]>();
    for (const row of evaluationResult.rows) {
      if (!isNotaRelatorio(row.nota)) {
        throw new Error("Nota de avaliação inválida no banco de dados.");
      }
      const evaluation: AvaliacaoRelatorio = {
        aspectoCodigo: row.aspecto_codigo,
        aspectoNome: row.aspecto_nome,
        nota: row.nota,
        comentario: row.comentario,
      };
      const reportEvaluations =
        evaluationsByReport.get(row.relatorio_id_interno) ?? [];
      reportEvaluations.push(evaluation);
      evaluationsByReport.set(row.relatorio_id_interno, reportEvaluations);
    }

    return reportResult.rows.map((row) =>
      mapReport(
        row,
        evaluationsByReport.get(row.id_relatorio_interno) ?? [],
      ),
    );
  }
}
