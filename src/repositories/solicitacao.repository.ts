import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type {
  PerfilPaee,
} from "../models/Usuario.js";
import {
  isStatusSolicitacao,
  TRANSICOES_SOLICITACAO,
  type SolicitacaoDetalhe,
  type SolicitacaoListaItem,
  type StatusSolicitacao,
  type StatusSolicitacaoAtualizado,
} from "../models/Solicitacao.js";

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
  listForUser(
    usuarioId: string,
    perfil: PerfilPaee,
  ): Promise<SolicitacaoListaItem[]>;
  findById(
    solicitacaoId: string,
    usuarioId: string,
    perfil: PerfilPaee,
  ): Promise<SolicitacaoDetalhe | null>;
  listStudentHistory(
    alunoId: string,
  ): Promise<SolicitacaoListaItem[] | null>;
  findStatusForUser(
    solicitacaoId: string,
    usuarioId: string,
    perfil: PerfilPaee,
  ): Promise<StatusSolicitacao | null>;
  changeStatus(
    solicitacaoId: string,
    expectedStatus: StatusSolicitacao,
    nextStatus: StatusSolicitacao,
    coordinatorId: string,
  ): Promise<StatusSolicitacaoAtualizado>;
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

interface SolicitacaoListaRow extends QueryResultRow {
  solicitacao_public_id: string;
  aluno_public_id: string;
  aluno_nome: string;
  matricula: string;
  categoria_funcional: string;
  motivo: string;
  status: string;
  criado_em: Date;
  atualizado_em: Date;
}

interface SolicitacaoDetalheRow extends SolicitacaoListaRow {
  formulario_public_id: string;
  documentos_editaveis: boolean;
}

interface SolicitacaoStatusRow extends QueryResultRow {
  status: string;
}

interface SolicitacaoAtualizadaRow extends QueryResultRow {
  public_id: string;
  status: string;
  atualizado_em: Date;
}

interface SolicitacaoComFormularioRow extends QueryResultRow {
  id_interno: string;
  public_id: string;
  status: string;
  formulario_id_interno: string;
  formulario_status: string;
}

interface AtorAuditoriaRow extends QueryResultRow {
  id: string;
  perfil: string;
}

interface AssinaturaInvalidadaRow extends QueryResultRow {
  public_id: string;
  usuario_public_id: string;
  papel_snapshot: string;
  assinado_em: Date;
}

const usuarioPublicIdPrefix = "usr_";
const alunoPublicIdPrefix = "alu_";
const solicitacaoPublicIdPrefix = "sol_";
const formularioPublicIdPrefix = "frm_";
const assinaturaPublicIdPrefix = "asi_";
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

function parseStatus(value: string): StatusSolicitacao {
  if (!isStatusSolicitacao(value)) {
    throw new Error("Estado de solicitação desconhecido no banco de dados.");
  }

  return value;
}

function mapSolicitacaoLista(
  row: SolicitacaoListaRow,
): SolicitacaoListaItem {
  return {
    id: formatPublicId(solicitacaoPublicIdPrefix, row.solicitacao_public_id),
    alunoId: formatPublicId(alunoPublicIdPrefix, row.aluno_public_id),
    alunoNome: row.aluno_nome,
    matricula: row.matricula,
    categoriaFuncional: row.categoria_funcional,
    motivo: row.motivo,
    status: parseStatus(row.status),
    criadoEm: row.criado_em.toISOString(),
    atualizadoEm: row.atualizado_em.toISOString(),
  };
}

export class SolicitacaoRepository implements SolicitacaoStore {
  constructor(private readonly pool: SolicitacaoDatabasePool) {}

  async findAlunoSolicitante(
    usuarioId: string,
  ): Promise<AlunoSolicitante | null> {
    const publicId = parsePublicId(usuarioId, usuarioPublicIdPrefix);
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

  async listForUser(
    usuarioId: string,
    perfil: PerfilPaee,
  ): Promise<SolicitacaoListaItem[]> {
    if (perfil === "ALUNO") {
    const publicId = parsePublicId(usuarioId, usuarioPublicIdPrefix);
    if (!publicId) {
      return [];
    }

    const result = await this.pool.query<SolicitacaoListaRow>(
      `SELECT
         s.public_id::text AS solicitacao_public_id,
         a.public_id::text AS aluno_public_id,
         u.nome AS aluno_nome,
         a.matricula,
         c.codigo AS categoria_funcional,
         s.motivo,
         s.status,
         s.criado_em,
         s.atualizado_em
       FROM public.solicitacoes AS s
       JOIN public.alunos AS a
         ON a.id_aluno = s.id_aluno
       JOIN public.usuarios AS u
         ON u.id_usuario = a.id_usuario
       JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = s.id_categoria_snapshot
       WHERE u.public_id = $1::uuid
       ORDER BY s.criado_em DESC, s.id_solicitacao DESC`,
      [publicId],
    );
    return result.rows.map(mapSolicitacaoLista);
    }

    if (perfil === "COORDENADOR") {
    const result = await this.pool.query<SolicitacaoListaRow>(
      `SELECT
         s.public_id::text AS solicitacao_public_id,
         a.public_id::text AS aluno_public_id,
         u.nome AS aluno_nome,
         a.matricula,
         c.codigo AS categoria_funcional,
         s.motivo,
         s.status,
         s.criado_em,
         s.atualizado_em
       FROM public.solicitacoes AS s
       JOIN public.alunos AS a
         ON a.id_aluno = s.id_aluno
       JOIN public.usuarios AS u
         ON u.id_usuario = a.id_usuario
       JOIN public.categorias_deficiencia AS c
         ON c.id_categoria = s.id_categoria_snapshot
       ORDER BY s.criado_em DESC, s.id_solicitacao DESC`,
    );
    return result.rows.map(mapSolicitacaoLista);
    }

    throw new ApiError(
    403,
    "PERMISSAO_NEGADA",
    "Acesso não permitido.",
    );
  }

  async findById(
    solicitacaoId: string,
    usuarioId: string,
    perfil: PerfilPaee,
  ): Promise<SolicitacaoDetalhe | null> {
    const solicitationUuid = parsePublicId(
    solicitacaoId,
    solicitacaoPublicIdPrefix,
    );
    if (!solicitationUuid) {
    return null;
    }

    const projection = `SELECT
     s.public_id::text AS solicitacao_public_id,
     a.public_id::text AS aluno_public_id,
     u.nome AS aluno_nome,
     a.matricula,
     c.codigo AS categoria_funcional,
     s.motivo,
     s.status,
     s.criado_em,
     s.atualizado_em,
     s.documentacao_encerrada_em IS NULL AS documentos_editaveis,
     f.public_id::text AS formulario_public_id
     FROM public.solicitacoes AS s
     JOIN public.alunos AS a
     ON a.id_aluno = s.id_aluno
     JOIN public.usuarios AS u
     ON u.id_usuario = a.id_usuario
     JOIN public.categorias_deficiencia AS c
     ON c.id_categoria = s.id_categoria_snapshot
     JOIN public.formularios AS f
     ON f.id_solicitacao = s.id_solicitacao`;

    let result;
    if (perfil === "COORDENADOR") {
    result = await this.pool.query<SolicitacaoDetalheRow>(
      `${projection}
       WHERE s.public_id = $1::uuid`,
      [solicitationUuid],
    );
    } else if (perfil === "ALUNO") {
    const userUuid = parsePublicId(usuarioId, usuarioPublicIdPrefix);
    if (!userUuid) {
      return null;
    }

    result = await this.pool.query<SolicitacaoDetalheRow>(
      `${projection}
       WHERE s.public_id = $1::uuid
         AND u.public_id = $2::uuid`,
      [solicitationUuid, userUuid],
    );
    } else {
    throw new ApiError(
      403,
      "PERMISSAO_NEGADA",
      "Acesso não permitido.",
    );
    }

    const row = result.rows[0];
    if (!row) {
    return null;
    }

    return {
    ...mapSolicitacaoLista(row),
    formularioId: formatPublicId(
      formularioPublicIdPrefix,
      row.formulario_public_id,
    ),
    documentosEditaveis: row.documentos_editaveis,
    };
  }

  async listStudentHistory(
    alunoId: string,
  ): Promise<SolicitacaoListaItem[] | null> {
    const studentUuid = parsePublicId(alunoId, alunoPublicIdPrefix);
    if (!studentUuid) {
    return null;
    }

    const student = await this.pool.query(
    `SELECT 1
     FROM public.alunos
     WHERE public_id = $1::uuid`,
    [studentUuid],
    );
    if (student.rows.length === 0) {
    return null;
    }

    const result = await this.pool.query<SolicitacaoListaRow>(
    `SELECT
       s.public_id::text AS solicitacao_public_id,
       a.public_id::text AS aluno_public_id,
       u.nome AS aluno_nome,
       a.matricula,
       c.codigo AS categoria_funcional,
       s.motivo,
       s.status,
       s.criado_em,
       s.atualizado_em
     FROM public.solicitacoes AS s
     JOIN public.alunos AS a
       ON a.id_aluno = s.id_aluno
     JOIN public.usuarios AS u
       ON u.id_usuario = a.id_usuario
     JOIN public.categorias_deficiencia AS c
       ON c.id_categoria = s.id_categoria_snapshot
     WHERE a.public_id = $1::uuid
     ORDER BY s.criado_em DESC, s.id_solicitacao DESC`,
    [studentUuid],
    );
    return result.rows.map(mapSolicitacaoLista);
  }

  async findStatusForUser(
    solicitacaoId: string,
    usuarioId: string,
    perfil: PerfilPaee,
  ): Promise<StatusSolicitacao | null> {
    const solicitationUuid = parsePublicId(
    solicitacaoId,
    solicitacaoPublicIdPrefix,
    );
    if (!solicitationUuid) {
    return null;
    }

    let result;
    if (perfil === "COORDENADOR") {
    result = await this.pool.query<SolicitacaoStatusRow>(
      `SELECT status
       FROM public.solicitacoes
       WHERE public_id = $1::uuid`,
      [solicitationUuid],
    );
    } else if (perfil === "ALUNO") {
    const userUuid = parsePublicId(usuarioId, usuarioPublicIdPrefix);
    if (!userUuid) {
      return null;
    }

    result = await this.pool.query<SolicitacaoStatusRow>(
      `SELECT s.status
       FROM public.solicitacoes AS s
       JOIN public.alunos AS a
         ON a.id_aluno = s.id_aluno
       JOIN public.usuarios AS u
         ON u.id_usuario = a.id_usuario
       WHERE s.public_id = $1::uuid
         AND u.public_id = $2::uuid`,
      [solicitationUuid, userUuid],
    );
    } else {
    throw new ApiError(
      403,
      "PERMISSAO_NEGADA",
      "Acesso não permitido.",
    );
    }

    const row = result.rows[0];
    return row ? parseStatus(row.status) : null;
  }

  async changeStatus(
    solicitacaoId: string,
    expectedStatus: StatusSolicitacao,
    nextStatus: StatusSolicitacao,
    coordinatorId: string,
  ): Promise<StatusSolicitacaoAtualizado> {
    const solicitationUuid = parsePublicId(
    solicitacaoId,
    solicitacaoPublicIdPrefix,
    );
    const coordinatorUuid = parsePublicId(
    coordinatorId,
    usuarioPublicIdPrefix,
    );
    if (!solicitationUuid || !coordinatorUuid) {
    throw new ApiError(
      404,
      "SOLICITACAO_NAO_ENCONTRADA",
      "Solicitação não encontrada.",
    );
    }

    const client = await this.pool.connect();
    try {
    await client.query("BEGIN");

    const currentResult =
      await client.query<SolicitacaoComFormularioRow>(
        `SELECT
           s.id_solicitacao::text AS id_interno,
           s.public_id::text AS public_id,
           s.status,
           f.id_formulario::text AS formulario_id_interno,
           f.status AS formulario_status
         FROM public.solicitacoes AS s
         JOIN public.formularios AS f
           ON f.id_solicitacao = s.id_solicitacao
         WHERE s.public_id = $1::uuid
         FOR UPDATE OF s, f`,
        [solicitationUuid],
      );
    const current = currentResult.rows[0];
    if (!current) {
      throw new ApiError(
        404,
        "SOLICITACAO_NAO_ENCONTRADA",
        "Solicitação não encontrada.",
      );
    }

    const currentStatus = parseStatus(current.status);
    if (currentStatus !== expectedStatus) {
      throw new ApiError(
        409,
        "SOLICITACAO_ALTERADA",
        "A solicitação foi alterada por outra operação. Atualize os dados e tente novamente.",
      );
    }
    if (!TRANSICOES_SOLICITACAO[currentStatus].includes(nextStatus)) {
      throw new ApiError(
        409,
        "TRANSICAO_INVALIDA",
        "A solicitação não pode assumir esse estado a partir da situação atual.",
      );
    }

    const actorResult = await client.query<AtorAuditoriaRow>(
      `SELECT
         u.id_usuario::text AS id,
         tu.codigo AS perfil
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid
         AND u.ativo = TRUE
       FOR UPDATE OF u`,
      [coordinatorUuid],
    );
    const actor = actorResult.rows[0];
    if (!actor || actor.perfil !== "COORDENADOR") {
      throw new ApiError(
        403,
        "PERMISSAO_NEGADA",
        "Acesso não permitido.",
      );
    }

    let invalidatedSignatures: AssinaturaInvalidadaRow[] = [];
    if (
      currentStatus === "AGUARDANDO_ASSINATURAS" &&
      nextStatus === "EM_PREENCHIMENTO"
    ) {
      if (current.formulario_status !== "AGUARDANDO_ASSINATURAS") {
        throw new ApiError(
          409,
          "ESTADO_FORMULARIO_INCOMPATIVEL",
          "O formulário não está aguardando assinaturas.",
        );
      }

      const deleted = await client.query<AssinaturaInvalidadaRow>(
        `DELETE FROM public.assinaturas_formulario AS assinatura
         USING public.usuarios AS usuario
         WHERE assinatura.id_formulario = $1
           AND usuario.id_usuario = assinatura.id_usuario
         RETURNING
           assinatura.public_id::text AS public_id,
           usuario.public_id::text AS usuario_public_id,
           assinatura.papel_snapshot,
           assinatura.assinado_em`,
        [current.formulario_id_interno],
      );
      invalidatedSignatures = deleted.rows;
      if (invalidatedSignatures.length === 0) {
        throw new ApiError(
          409,
          "ASSINATURAS_NAO_ENCONTRADAS",
          "Não há assinaturas para invalidar neste formulário.",
        );
      }

      const updatedForm = await client.query(
        `UPDATE public.formularios
         SET status = 'EM_PREENCHIMENTO', atualizado_em = NOW()
         WHERE id_formulario = $1
           AND status = 'AGUARDANDO_ASSINATURAS'
         RETURNING id_formulario`,
        [current.formulario_id_interno],
      );
      if (updatedForm.rows.length !== 1) {
        throw new ApiError(
          409,
          "FORMULARIO_ALTERADO",
          "O formulário foi alterado por outra operação.",
        );
      }
    }

    const updatedSolicitation =
      await client.query<SolicitacaoAtualizadaRow>(
        `UPDATE public.solicitacoes
             SET status = $1::varchar,
             documentacao_encerrada_em = CASE
                   WHEN $1::varchar = 'EM_PREENCHIMENTO'
                 THEN COALESCE(documentacao_encerrada_em, NOW())
               ELSE documentacao_encerrada_em
             END,
             atualizado_em = NOW()
         WHERE id_solicitacao = $2
           AND status = $3
         RETURNING public_id::text AS public_id, status, atualizado_em`,
        [nextStatus, current.id_interno, expectedStatus],
      );
    const updated = updatedSolicitation.rows[0];
    if (!updated) {
      throw new ApiError(
        409,
        "SOLICITACAO_ALTERADA",
        "A solicitação foi alterada por outra operação. Atualize os dados e tente novamente.",
      );
    }

    const isReturnForCorrection =
      currentStatus === "AGUARDANDO_ASSINATURAS" &&
      nextStatus === "EM_PREENCHIMENTO";
    await client.query(
      `INSERT INTO public.auditoria (
         ator_id_usuario,
         ator_papel_snapshot,
         acao,
         entidade,
         alvo_id,
         detalhes
       )
       VALUES ($1, $2, $3, 'solicitacao', $4, $5::jsonb)`,
      [
        actor.id,
        actor.perfil,
        isReturnForCorrection
          ? "DEVOLVER_SOLICITACAO_PARA_CORRECAO"
          : "ALTERAR_STATUS_SOLICITACAO",
        formatPublicId(solicitacaoPublicIdPrefix, updated.public_id),
        JSON.stringify({
          status_anterior: currentStatus,
          status_novo: nextStatus,
          assinaturas_invalidadas: invalidatedSignatures.map((signature) => ({
            id: formatPublicId(
              assinaturaPublicIdPrefix,
              signature.public_id,
            ),
            usuario_id: formatPublicId(
              usuarioPublicIdPrefix,
              signature.usuario_public_id,
            ),
            papel: signature.papel_snapshot,
            assinado_em: signature.assinado_em.toISOString(),
          })),
        }),
      ],
    );

    await client.query("COMMIT");
    return {
      id: formatPublicId(solicitacaoPublicIdPrefix, updated.public_id),
      status: parseStatus(updated.status),
      atualizadoEm: updated.atualizado_em.toISOString(),
    };
    } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error(
        "Falha ao reverter a transação de atualização da solicitação.",
        rollbackError,
      );
    }
    throw error;
    } finally {
    client.release();
    }
  }
}
