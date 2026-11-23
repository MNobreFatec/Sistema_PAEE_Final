import type { QueryResultRow } from "pg";

export interface AlunoSolicitante {
  alunoId: string;
  categoriaId: string;
  matricula: string;
  usuarioId: string;
}

export interface CriarSolicitacaoRegistro {
  alunoId: string;
  criadoPor: string;
  categoriaId: string;
  motivo: string;
}

export interface SolicitacaoCriada {
  id: string;
  formularioId: string;
  status: "ABERTA";
  criadoEm: string;
}

export interface SolicitacaoQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface SolicitacaoQueryClient extends SolicitacaoQueryExecutor {
  release(): void;
}

export interface SolicitacaoDatabasePool extends SolicitacaoQueryExecutor {
  connect(): Promise<SolicitacaoQueryClient>;
}

export interface SolicitacaoStore {
  findAlunoSolicitante(usuarioId: string): Promise<AlunoSolicitante | null>;
  createSolicitacaoWithInitialForm(
    input: CriarSolicitacaoRegistro,
  ): Promise<SolicitacaoCriada>;
}

interface AlunoSolicitanteRow extends QueryResultRow {
  aluno_id: string;
  categoria_id: string;
  matricula: string;
  usuario_id: string;
}

interface SolicitacaoCriadaRow extends QueryResultRow {
  id_interno: string;
  public_id: string;
  criado_em: Date;
}

interface FormularioCriadoRow extends QueryResultRow {
  public_id: string;
}

const usuarioPublicIdPrefix = "usr_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseUsuarioPublicId(id: string): string | null {
  if (!id.startsWith(usuarioPublicIdPrefix)) {
    return null;
  }

  const uuid = id.slice(usuarioPublicIdPrefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

export class SolicitacaoRepository implements SolicitacaoStore {
  constructor(private readonly pool: SolicitacaoDatabasePool) {}

  async findAlunoSolicitante(
    usuarioId: string,
  ): Promise<AlunoSolicitante | null> {
    const publicId = parseUsuarioPublicId(usuarioId);
    if (!publicId) {
      return null;
    }

    const result = await this.pool.query<AlunoSolicitanteRow>(
      `SELECT
         a.id_aluno::text AS aluno_id,
         a.id_categoria::text AS categoria_id,
         a.matricula,
         u.id_usuario::text AS usuario_id
       FROM public.alunos AS a
       JOIN public.usuarios AS u
         ON u.id_usuario = a.id_usuario
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = a.id_categoria
       WHERE u.public_id = $1::uuid
         AND u.ativo = TRUE
         AND tu.codigo = 'ALUNO'
         AND c.ativo = TRUE`,
      [publicId],
    );

    const row = result.rows[0];
    return row
      ? {
          alunoId: row.aluno_id,
          categoriaId: row.categoria_id,
          matricula: row.matricula,
          usuarioId: row.usuario_id,
        }
      : null;
  }

  async createSolicitacaoWithInitialForm(
    input: CriarSolicitacaoRegistro,
  ): Promise<SolicitacaoCriada> {
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");

      const created = await client.query<SolicitacaoCriadaRow>(
        `INSERT INTO public.solicitacoes
           (id_aluno, criado_por, id_categoria_snapshot, motivo, status)
         VALUES ($1, $2, $3, $4, 'ABERTA')
         RETURNING
           id_solicitacao::text AS id_interno,
           public_id::text AS public_id,
           criado_em`,
        [
          input.alunoId,
          input.criadoPor,
          input.categoriaId,
          input.motivo,
        ],
      );
      const solicitation = created.rows[0];
      if (!solicitation) {
        throw new Error(
          "INSERT de solicitação não retornou o registro criado.",
        );
      }

      const initialForm = await client.query<FormularioCriadoRow>(
        `INSERT INTO public.formularios (id_solicitacao, status)
         VALUES ($1, 'RASCUNHO')
         RETURNING public_id::text AS public_id`,
        [solicitation.id_interno],
      );
      const form = initialForm.rows[0];
      if (!form) {
        throw new Error("INSERT do formulário não retornou o registro criado.");
      }

      await client.query("COMMIT");
      return {
        id: `sol_${solicitation.public_id}`,
        formularioId: `frm_${form.public_id}`,
        status: "ABERTA",
        criadoEm: solicitation.criado_em.toISOString(),
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a transação de abertura de solicitação.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
