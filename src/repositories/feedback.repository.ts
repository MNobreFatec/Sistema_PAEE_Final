import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import {
  ASSUNTOS_FEEDBACK,
  type AssuntoFeedback,
  type AvaliacaoFeedback,
  type Feedback,
  type FeedbackAdministrativo,
} from "../models/Feedback.js";
import type { CursorPage, PageRequest } from "../models/Pagination.js";
import { dateOnlySchema } from "../schemas/date.schema.js";
import type { CriarFeedbackInput } from "../schemas/feedback.schema.js";
import { decodePageCursor, encodePageCursor } from "../utils/pageCursor.js";

export interface FeedbackQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface FeedbackStore {
  create(actorId: string, input: CriarFeedbackInput): Promise<Feedback>;
  list(pagination: PageRequest): Promise<CursorPage<FeedbackAdministrativo>>;
}

interface FeedbackRow extends QueryResultRow {
  public_id: string;
  nome_snapshot: string;
  email_snapshot: string;
  assunto: string;
  avaliacao: number;
  comentario: string;
  criado_em: Date;
}

interface FeedbackListRow extends FeedbackRow {
  cursor_criado_em: string;
}

const feedbackPrefix = "fee_";
const usuarioPrefix = "usr_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parsePublicId(id: string, prefix: string): string | null {
  if (!id.startsWith(prefix)) {
    return null;
  }

  const uuid = id.slice(prefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

function formatFeedbackId(uuid: string): string {
  return `${feedbackPrefix}${uuid.toLowerCase()}`;
}

function isAssuntoFeedback(value: string): value is AssuntoFeedback {
  return ASSUNTOS_FEEDBACK.some((assunto) => assunto === value);
}

function isAvaliacaoFeedback(value: number): value is AvaliacaoFeedback {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
}

function isValidTimestamp(value: string): boolean {
  const parts =
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|([+-])(\d{2})(?::?(\d{2}))?)$/i
      .exec(value);
  if (
    value.length > 64 ||
    !parts ||
    !dateOnlySchema.safeParse(parts[1]).success ||
    Number(parts[2]) > 23 ||
    Number(parts[3]) > 59 ||
    Number(parts[4]) > 59
  ) {
    return false;
  }

  const offsetHour = Number(parts[6] ?? 0);
  const offsetMinute = Number(parts[7] ?? 0);
  return (
    offsetHour <= 14 &&
    offsetMinute <= 59 &&
    !(offsetHour === 14 && offsetMinute !== 0) &&
    !Number.isNaN(Date.parse(value))
  );
}

function mapFeedbackRow(
  row: FeedbackRow,
): FeedbackAdministrativo {
  if (!isAssuntoFeedback(row.assunto)) {
    throw new Error("Assunto de feedback desconhecido no banco de dados.");
  }
  if (!isAvaliacaoFeedback(row.avaliacao)) {
    throw new Error("Avaliação de feedback inválida no banco de dados.");
  }
  if (!(row.criado_em instanceof Date) || Number.isNaN(row.criado_em.valueOf())) {
    throw new Error("Data de criação de feedback inválida no banco de dados.");
  }

  return {
    id: formatFeedbackId(row.public_id),
    nomeSnapshot: row.nome_snapshot,
    emailSnapshot: row.email_snapshot,
    assunto: row.assunto,
    avaliacao: row.avaliacao,
    comentario: row.comentario,
    criadoEm: row.criado_em.toISOString(),
  };
}

export class FeedbackRepository implements FeedbackStore {
  constructor(private readonly pool: FeedbackQueryExecutor) {}

  async create(
    actorId: string,
    input: CriarFeedbackInput,
  ): Promise<Feedback> {
    const actorUuid = parsePublicId(actorId, usuarioPrefix);
    if (!actorUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }

    const result = await this.pool.query<FeedbackRow>(
      `INSERT INTO public.feedbacks
         (id_usuario, nome_snapshot, email_snapshot, assunto, avaliacao,
          comentario)
       SELECT
         usuario.id_usuario,
         usuario.nome,
         usuario.email,
         $2,
         $3,
         $4
       FROM public.usuarios AS usuario
       JOIN public.tipos_usuario AS tipo
         ON tipo.id_tipo_usuario = usuario.id_tipo_usuario
       WHERE usuario.public_id = $1::uuid
         AND usuario.ativo = TRUE
         AND tipo.codigo = 'ALUNO'
       RETURNING
         public_id::text AS public_id,
         nome_snapshot,
         email_snapshot,
         assunto,
         avaliacao,
         comentario,
         criado_em`,
      [actorUuid, input.assunto, input.avaliacao, input.comentario],
    );
    const row = result.rows[0];
    if (!row) {
      throw new ApiError(
        403,
        "PERMISSAO_NEGADA",
        "Acesso não permitido.",
      );
    }

    return { ...mapFeedbackRow(row), usuarioId: actorId };
  }

  async list(
    pagination: PageRequest,
  ): Promise<CursorPage<FeedbackAdministrativo>> {
    const cursor = decodePageCursor(pagination.cursor, isValidTimestamp);
    const result = await this.pool.query<FeedbackListRow>(
      `SELECT
         public_id::text AS public_id,
         nome_snapshot,
         email_snapshot,
         assunto,
         avaliacao,
         comentario,
         criado_em,
         criado_em::text AS cursor_criado_em
       FROM public.feedbacks
       WHERE (
         $1::timestamptz IS NULL
         OR (criado_em, public_id) < ($1::timestamptz, $2::uuid)
       )
       ORDER BY criado_em DESC, public_id DESC
       LIMIT $3::int`,
      [
        cursor?.sortValue ?? null,
        cursor?.publicId ?? null,
        pagination.limit + 1,
      ],
    );

    const hasNextPage = result.rows.length > pagination.limit;
    const pageRows = result.rows.slice(0, pagination.limit);
    const lastRow = pageRows.at(-1);

    return {
      items: pageRows.map(mapFeedbackRow),
      nextCursor: hasNextPage && lastRow
        ? encodePageCursor({
            sortValue: lastRow.cursor_criado_em,
            publicId: lastRow.public_id,
          })
        : null,
    };
  }
}
