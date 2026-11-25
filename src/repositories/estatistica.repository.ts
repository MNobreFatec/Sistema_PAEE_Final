import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type {
  AspectoEstatisticaRelatorio,
  EstatisticaMensalRelatorio,
  EstatisticaRelatorio,
  EstatisticaRelatorioAluno,
} from "../models/EstatisticaRelatorio.js";

export interface EstatisticaQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface EstatisticaStore {
  listGeneral(materia?: string): Promise<EstatisticaRelatorio>;
  listForStudent(
    alunoId: string,
    materia?: string,
  ): Promise<EstatisticaRelatorioAluno>;
}

interface MateriaRow extends QueryResultRow {
  materia: string;
}

interface EstatisticaMensalRow extends QueryResultRow {
  mes: string;
  quantidade_relatorios: number;
  media: string | number;
  medias_aspectos: unknown;
}

interface AlunoRow extends QueryResultRow {
  id: string;
  public_id: string;
  matricula: string;
  nome: string;
  categoria_funcional: string;
}

interface AspectoRow extends QueryResultRow {
  codigo: string;
  nome: string;
}

const alunoPrefix = "alu_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseAlunoPublicId(id: string): string | null {
  if (!id.startsWith(alunoPrefix)) {
    return null;
  }

  const uuid = id.slice(alunoPrefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

function isUnknownRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNumber(value: unknown, field: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Valor numérico inválido para ${field} no banco de dados.`);
  }

  return parsed;
}

function mapAspectAverages(value: unknown): Record<string, number> {
  if (!isUnknownRecord(value)) {
    throw new Error("Médias por aspecto inválidas no banco de dados.");
  }

  return Object.fromEntries(
    Object.entries(value).map(([codigo, media]) => [
      codigo,
      parseNumber(media, `média do aspecto ${codigo}`),
    ]),
  );
}

function mapMonthlyStatistics(
  rows: EstatisticaMensalRow[],
): EstatisticaMensalRelatorio[] {
  return rows.map((row) => ({
    mes: row.mes,
    quantidadeRelatorios: row.quantidade_relatorios,
    media: parseNumber(row.media, "média mensal"),
    mediasAspectos: mapAspectAverages(row.medias_aspectos),
  }));
}

export class EstatisticaRepository implements EstatisticaStore {
  constructor(private readonly pool: EstatisticaQueryExecutor) {}

  async listGeneral(materia?: string): Promise<EstatisticaRelatorio> {
    const [materias, estatisticasMensais] = await Promise.all([
      this.listSubjects(null),
      this.listMonthlyStatistics(null, materia),
    ]);

    return { materias, estatisticasMensais };
  }

  async listForStudent(
    alunoId: string,
    materia?: string,
  ): Promise<EstatisticaRelatorioAluno> {
    const uuid = parseAlunoPublicId(alunoId);
    if (!uuid) {
      throw this.studentNotFound();
    }

    const studentResult = await this.pool.query<AlunoRow>(
      `SELECT
         aluno.id_aluno::text AS id,
         aluno.public_id::text AS public_id,
         aluno.matricula,
         usuario.nome,
         categoria.codigo AS categoria_funcional
       FROM public.alunos AS aluno
       JOIN public.usuarios AS usuario
         ON usuario.id_usuario = aluno.id_usuario
       JOIN public.tipos_usuario AS tipo
         ON tipo.id_tipo_usuario = usuario.id_tipo_usuario
       JOIN public.categorias_deficiencia AS categoria
         ON categoria.id_categoria = aluno.id_categoria
       WHERE aluno.public_id = $1::uuid
         AND usuario.ativo = TRUE
         AND tipo.codigo = 'ALUNO'`,
      [uuid],
    );
    const student = studentResult.rows[0];
    if (!student) {
      throw this.studentNotFound();
    }

    const [materias, estatisticasMensais, aspectos] = await Promise.all([
      this.listSubjects(student.id),
      this.listMonthlyStatistics(student.id, materia),
      this.listStudentAspects(student.id),
    ]);

    return {
      aluno: {
        id: `${alunoPrefix}${student.public_id.toLowerCase()}`,
        matricula: student.matricula,
        nome: student.nome,
        categoriaFuncional: student.categoria_funcional,
      },
      materias,
      aspectos,
      estatisticasMensais,
    };
  }

  private async listSubjects(alunoId: string | null): Promise<string[]> {
    const result = await this.pool.query<MateriaRow>(
      `SELECT materias.materia
       FROM (
         SELECT DISTINCT
           relatorio.materia,
           lower(relatorio.materia) AS materia_ordenacao
         FROM public.relatorios AS relatorio
         WHERE ($1::bigint IS NULL OR relatorio.id_aluno = $1::bigint)
       ) AS materias
       ORDER BY materias.materia_ordenacao, materias.materia`,
      [alunoId],
    );

    return result.rows.map((row) => row.materia);
  }

  private async listMonthlyStatistics(
    alunoId: string | null,
    materia?: string,
  ): Promise<EstatisticaMensalRelatorio[]> {
    const result = await this.pool.query<EstatisticaMensalRow>(
      `WITH filtered_reports AS (
         SELECT
           relatorio.id_relatorio,
           relatorio.id_categoria_snapshot,
           relatorio.data_relatorio,
           relatorio.materia
         FROM public.relatorios AS relatorio
         WHERE ($1::bigint IS NULL OR relatorio.id_aluno = $1::bigint)
           AND ($2::text IS NULL OR lower(relatorio.materia) = lower($2::text))
       ),
       valid_scores AS (
         SELECT
           filtered.id_relatorio,
           filtered.data_relatorio,
           aspecto.codigo,
           avaliacao.nota
         FROM filtered_reports AS filtered
         JOIN public.avaliacoes_relatorio AS avaliacao
           ON avaliacao.id_relatorio = filtered.id_relatorio
         JOIN public.aspectos_avaliacao AS aspecto
           ON aspecto.id_aspecto = avaliacao.id_aspecto
          AND aspecto.id_categoria = filtered.id_categoria_snapshot
       ),
       monthly_reports AS (
         SELECT
           date_trunc('month', data_relatorio)::date AS mes_inicio,
           COUNT(*)::integer AS quantidade_relatorios
         FROM filtered_reports
         GROUP BY date_trunc('month', data_relatorio)::date
       ),
       monthly_totals AS (
         SELECT
           date_trunc('month', data_relatorio)::date AS mes_inicio,
           ROUND(AVG(nota)::numeric, 2) AS media
         FROM valid_scores
         GROUP BY date_trunc('month', data_relatorio)::date
       ),
       monthly_aspect_averages AS (
         SELECT
           date_trunc('month', data_relatorio)::date AS mes_inicio,
           codigo,
           ROUND(AVG(nota)::numeric, 2) AS media
         FROM valid_scores
         GROUP BY date_trunc('month', data_relatorio)::date, codigo
       ),
       monthly_aspects AS (
         SELECT
           mes_inicio,
           jsonb_object_agg(codigo, media) AS medias_aspectos
         FROM monthly_aspect_averages
         GROUP BY mes_inicio
       )
       SELECT
         to_char(totals.mes_inicio, 'YYYY-MM') AS mes,
         reports.quantidade_relatorios,
         totals.media::text AS media,
         aspects.medias_aspectos
       FROM monthly_totals AS totals
       JOIN monthly_reports AS reports USING (mes_inicio)
       JOIN monthly_aspects AS aspects USING (mes_inicio)
       ORDER BY totals.mes_inicio`,
      [alunoId, materia ?? null],
    );

    return mapMonthlyStatistics(result.rows);
  }

  private async listStudentAspects(
    alunoId: string,
  ): Promise<AspectoEstatisticaRelatorio[]> {
    const result = await this.pool.query<AspectoRow>(
      `SELECT DISTINCT ON (aspecto.codigo)
         aspecto.codigo,
         COALESCE(avaliacao.nome_aspecto_snapshot, aspecto.nome) AS nome
       FROM public.relatorios AS relatorio
       JOIN public.avaliacoes_relatorio AS avaliacao
         ON avaliacao.id_relatorio = relatorio.id_relatorio
       JOIN public.aspectos_avaliacao AS aspecto
         ON aspecto.id_aspecto = avaliacao.id_aspecto
        AND aspecto.id_categoria = relatorio.id_categoria_snapshot
       WHERE relatorio.id_aluno = $1::bigint
       ORDER BY
         aspecto.codigo,
         relatorio.data_relatorio DESC,
         relatorio.id_relatorio DESC`,
      [alunoId],
    );

    return result.rows.map((row) => ({
      codigo: row.codigo,
      nome: row.nome,
    }));
  }

  private studentNotFound(): ApiError {
    return new ApiError(
      404,
      "ALUNO_NAO_ENCONTRADO",
      "Aluno não encontrado.",
    );
  }
}
