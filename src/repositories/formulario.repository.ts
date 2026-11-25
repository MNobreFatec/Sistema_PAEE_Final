import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type { AnexoFormulario } from "../models/Anexo.js";
import {
  isPapelAssinante,
  type AssinaturaFormulario,
} from "../models/Assinatura.js";
import {
  isCategoriaDeficiencia,
  isStatusFormulario,
  type CategoriaDeficiencia,
  type FormularioDetalhe,
  type FormularioListaItem,
  type SecaoFormulario,
  type StatusFormulario,
} from "../models/Formulario.js";
import type { PerfilPaee } from "../models/Usuario.js";
import {
  secaoFormularioSchemaPorCategoria,
  type SecaoFormularioInput,
} from "../schemas/formulario.schema.js";

export interface FormularioQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface FormularioQueryClient extends FormularioQueryExecutor {
  release(): void;
}

export interface FormularioDatabasePool extends FormularioQueryExecutor {
  connect(): Promise<FormularioQueryClient>;
}

export interface FormularioAccessContext {
  idInterno: string;
  formularioId: string;
  solicitacaoId: string;
  alunoId: string;
  criadoPor: string;
  assistenteAutorId: string | null;
  status: StatusFormulario;
  categoriaDeficiencia: CategoriaDeficiencia;
  atorInternoId: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface FormularioStore {
  listForUser(
    actorId: string,
    perfil: PerfilPaee,
  ): Promise<FormularioListaItem[]>;
  findAccessContext(
    formularioId: string,
    actorId: string,
    perfil: PerfilPaee,
  ): Promise<FormularioAccessContext | null>;
  findById(
    formularioId: string,
    actorId: string,
    perfil: PerfilPaee,
  ): Promise<FormularioDetalhe | null>;
  saveSection(
    formularioId: string,
    actorId: string,
    expectedCategory: CategoriaDeficiencia,
    section: SecaoFormularioInput,
  ): Promise<SecaoFormulario>;
}

interface AccessContextRow extends QueryResultRow {
  formulario_id_interno: string;
  formulario_public_id: string;
  formulario_status: string;
  assistente_autor_public_id: string | null;
  solicitacao_public_id: string;
  aluno_public_id: string;
  criado_por_public_id: string;
  categoria_deficiencia: string;
  ator_id_interno: string;
  criado_em: Date;
  atualizado_em: Date;
}

interface FormularioListaRow extends QueryResultRow {
  formulario_public_id: string;
  solicitacao_public_id: string;
  formulario_status: string;
  criado_em: Date;
  atualizado_em: Date;
}

interface SecaoRow extends QueryResultRow {
  nome_secao: string;
  conteudo: unknown;
  atualizado_por_public_id: string | null;
  atualizado_em: Date;
}

interface AssinaturaRow extends QueryResultRow {
  public_id: string;
  usuario_public_id: string;
  papel_snapshot: string;
  assinado_em: Date;
}

interface AnexoRow extends QueryResultRow {
  public_id: string;
  nome_original: string;
  content_type: string;
  tamanho_bytes: string;
  enviado_em: Date;
}

interface SavedSectionRow extends QueryResultRow {
  nome_secao: string;
  conteudo: unknown;
  atualizado_em: Date;
}

const formularioPublicIdPrefix = "frm_";
const solicitacaoPublicIdPrefix = "sol_";
const alunoPublicIdPrefix = "alu_";
const usuarioPublicIdPrefix = "usr_";
const assinaturaPublicIdPrefix = "asi_";
const anexoPublicIdPrefix = "ane_";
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

function mapAccessContext(row: AccessContextRow): FormularioAccessContext {
  if (!isCategoriaDeficiencia(row.categoria_deficiencia)) {
    throw new Error("Categoria de deficiência desconhecida no banco de dados.");
  }

  return {
    idInterno: row.formulario_id_interno,
    formularioId: formatPublicId(
      formularioPublicIdPrefix,
      row.formulario_public_id,
    ),
    solicitacaoId: formatPublicId(
      solicitacaoPublicIdPrefix,
      row.solicitacao_public_id,
    ),
    alunoId: formatPublicId(alunoPublicIdPrefix, row.aluno_public_id),
    criadoPor: formatPublicId(usuarioPublicIdPrefix, row.criado_por_public_id),
    assistenteAutorId: row.assistente_autor_public_id
      ? formatPublicId(usuarioPublicIdPrefix, row.assistente_autor_public_id)
      : null,
    status: parseFormularioStatus(row.formulario_status),
    categoriaDeficiencia: row.categoria_deficiencia,
    atorInternoId: row.ator_id_interno,
    criadoEm: row.criado_em.toISOString(),
    atualizadoEm: row.atualizado_em.toISOString(),
  };
}

function parseFormularioStatus(value: string): StatusFormulario {
  if (!isStatusFormulario(value)) {
    throw new Error("Estado de formulário desconhecido no banco de dados.");
  }

  return value;
}

function parseSection(
  row: SecaoRow,
  category: CategoriaDeficiencia,
): SecaoFormulario {
  const parsed = secaoFormularioSchemaPorCategoria[category].safeParse({
    nome: row.nome_secao,
    conteudo: row.conteudo,
  });
  if (!parsed.success) {
    throw new Error(
      "Seção de formulário persistida incompatível com o contrato vigente.",
    );
  }

  return {
    ...parsed.data,
    atualizadoPor: row.atualizado_por_public_id
      ? formatPublicId(usuarioPublicIdPrefix, row.atualizado_por_public_id)
      : null,
    atualizadoEm: row.atualizado_em.toISOString(),
  };
}

function mapSignature(
  row: AssinaturaRow,
  formularioId: string,
): AssinaturaFormulario {
  if (!isPapelAssinante(row.papel_snapshot)) {
    throw new Error("Papel de assinatura desconhecido no banco de dados.");
  }

  return {
    id: formatPublicId(assinaturaPublicIdPrefix, row.public_id),
    formularioId,
    usuarioId: formatPublicId(usuarioPublicIdPrefix, row.usuario_public_id),
    papel: row.papel_snapshot,
    assinadoEm: row.assinado_em.toISOString(),
  };
}

function mapAttachment(row: AnexoRow): AnexoFormulario {
  if (row.content_type !== "application/pdf") {
    throw new Error("Tipo de anexo de formulário desconhecido no banco.");
  }

  return {
    id: formatPublicId(anexoPublicIdPrefix, row.public_id),
    nomeOriginal: row.nome_original,
    contentType: "application/pdf",
    tamanhoBytes: row.tamanho_bytes,
    enviadoEm: row.enviado_em.toISOString(),
  };
}

export class FormularioRepository implements FormularioStore {
  constructor(private readonly pool: FormularioDatabasePool) {}

  async listForUser(
    actorId: string,
    perfil: PerfilPaee,
  ): Promise<FormularioListaItem[]> {
    const actorUuid = parsePublicId(actorId, usuarioPublicIdPrefix);
    if (!actorUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }
    if (perfil !== "COORDENADOR" && perfil !== "ASSISTENTE") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }

    const result = await this.pool.query<FormularioListaRow>(
      `SELECT
         f.public_id::text AS formulario_public_id,
         s.public_id::text AS solicitacao_public_id,
         f.status AS formulario_status,
         f.criado_em,
         f.atualizado_em
       FROM public.formularios AS f
       JOIN public.solicitacoes AS s
         ON s.id_solicitacao = f.id_solicitacao
       JOIN public.usuarios AS ator
         ON ator.public_id = $1::uuid
        AND ator.ativo = TRUE
       JOIN public.tipos_usuario AS tipo_ator
         ON tipo_ator.id_tipo_usuario = ator.id_tipo_usuario
       WHERE (
         ($2 = 'COORDENADOR' AND tipo_ator.codigo = 'COORDENADOR')
         OR (
           $2 = 'ASSISTENTE'
           AND tipo_ator.codigo = 'ASSISTENTE'
           AND (
             f.id_assistente_autor IS NULL
             OR f.id_assistente_autor = ator.id_usuario
           )
           AND EXISTS (
             SELECT 1
             FROM public.designacoes AS d
             WHERE d.id_aluno = s.id_aluno
               AND d.id_assistente = ator.id_usuario
               AND d.data_inicio <= CURRENT_DATE
               AND d.encerrada_em IS NULL
               AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
           )
         )
       )
       ORDER BY f.criado_em DESC, f.id_formulario DESC`,
      [actorUuid, perfil],
    );

    return result.rows.map((row) => ({
      id: formatPublicId(formularioPublicIdPrefix, row.formulario_public_id),
      solicitacaoId: formatPublicId(
        solicitacaoPublicIdPrefix,
        row.solicitacao_public_id,
      ),
      status: parseFormularioStatus(row.formulario_status),
      criadoEm: row.criado_em.toISOString(),
      atualizadoEm: row.atualizado_em.toISOString(),
    }));
  }

  private async queryAccessContext(
    executor: FormularioQueryExecutor,
    formularioUuid: string,
    actorUuid: string,
    perfil: PerfilPaee,
    forUpdate = false,
  ): Promise<AccessContextRow | null> {
    const result = await executor.query<AccessContextRow>(
      `SELECT
         f.id_formulario::text AS formulario_id_interno,
         f.public_id::text AS formulario_public_id,
         f.status AS formulario_status,
         autor.public_id::text AS assistente_autor_public_id,
         s.public_id::text AS solicitacao_public_id,
         a.public_id::text AS aluno_public_id,
         criador.public_id::text AS criado_por_public_id,
         categoria.codigo AS categoria_deficiencia,
         ator.id_usuario::text AS ator_id_interno,
         f.criado_em,
         f.atualizado_em
       FROM public.formularios AS f
       JOIN public.solicitacoes AS s
         ON s.id_solicitacao = f.id_solicitacao
       JOIN public.alunos AS a
         ON a.id_aluno = s.id_aluno
       JOIN public.categorias_deficiencia AS categoria
         ON categoria.id_categoria = s.id_categoria_snapshot
       JOIN public.usuarios AS criador
         ON criador.id_usuario = s.criado_por
       LEFT JOIN public.usuarios AS autor
         ON autor.id_usuario = f.id_assistente_autor
       JOIN public.usuarios AS ator
         ON ator.public_id = $2::uuid
        AND ator.ativo = TRUE
       JOIN public.tipos_usuario AS tipo_ator
         ON tipo_ator.id_tipo_usuario = ator.id_tipo_usuario
       WHERE f.public_id = $1::uuid
         AND (
           ($3 = 'COORDENADOR' AND tipo_ator.codigo = 'COORDENADOR')
           OR (
             $3 = 'ASSISTENTE'
             AND tipo_ator.codigo = 'ASSISTENTE'
             AND (
               f.id_assistente_autor IS NULL
               OR f.id_assistente_autor = ator.id_usuario
             )
             AND EXISTS (
               SELECT 1
               FROM public.designacoes AS d
               WHERE d.id_aluno = s.id_aluno
                 AND d.id_assistente = ator.id_usuario
                 AND d.data_inicio <= CURRENT_DATE
                 AND d.encerrada_em IS NULL
                 AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
             )
           )
         )
       ${forUpdate ? "FOR UPDATE OF f" : ""}`,
      [formularioUuid, actorUuid, perfil],
    );

    return result.rows[0] ?? null;
  }

  async findAccessContext(
    formularioId: string,
    actorId: string,
    perfil: PerfilPaee,
  ): Promise<FormularioAccessContext | null> {
    const formularioUuid = parsePublicId(
      formularioId,
      formularioPublicIdPrefix,
    );
    const actorUuid = parsePublicId(actorId, usuarioPublicIdPrefix);
    if (
      !formularioUuid ||
      !actorUuid ||
      (perfil !== "COORDENADOR" && perfil !== "ASSISTENTE")
    ) {
      return null;
    }

    const row = await this.queryAccessContext(
      this.pool,
      formularioUuid,
      actorUuid,
      perfil,
    );
    return row ? mapAccessContext(row) : null;
  }

  async findById(
    formularioId: string,
    actorId: string,
    perfil: PerfilPaee,
  ): Promise<FormularioDetalhe | null> {
    const context = await this.findAccessContext(
      formularioId,
      actorId,
      perfil,
    );
    if (!context) {
      return null;
    }

    const [sectionsResult, signaturesResult, attachmentResult] =
      await Promise.all([
        this.pool.query<SecaoRow>(
          `SELECT
             secao.nome_secao,
             secao.conteudo,
             editor.public_id::text AS atualizado_por_public_id,
             secao.atualizado_em
           FROM public.formulario_secoes AS secao
           LEFT JOIN public.usuarios AS editor
             ON editor.id_usuario = secao.atualizado_por
           WHERE secao.id_formulario = $1
           ORDER BY secao.nome_secao`,
          [context.idInterno],
        ),
        this.pool.query<AssinaturaRow>(
          `SELECT
             assinatura.public_id::text AS public_id,
             usuario.public_id::text AS usuario_public_id,
             assinatura.papel_snapshot,
             assinatura.assinado_em
           FROM public.assinaturas_formulario AS assinatura
           JOIN public.usuarios AS usuario
             ON usuario.id_usuario = assinatura.id_usuario
           WHERE assinatura.id_formulario = $1
           ORDER BY assinatura.assinado_em, assinatura.id_assinatura`,
          [context.idInterno],
        ),
        this.pool.query<AnexoRow>(
          `SELECT
             public_id::text AS public_id,
             nome_original,
             content_type,
             tamanho_bytes::text AS tamanho_bytes,
             enviado_em
           FROM public.anexos_formulario
           WHERE id_formulario = $1`,
          [context.idInterno],
        ),
      ]);

    const attachmentRow = attachmentResult.rows[0];
    return {
      id: context.formularioId,
      solicitacaoId: context.solicitacaoId,
      assistenteAutorId: context.assistenteAutorId,
      status: context.status,
      criadoEm: context.criadoEm,
      atualizadoEm: context.atualizadoEm,
      secoes: sectionsResult.rows.map((row) =>
        parseSection(row, context.categoriaDeficiencia),
      ),
      assinaturas: signaturesResult.rows.map((row) =>
        mapSignature(row, context.formularioId),
      ),
      anexo: attachmentRow ? mapAttachment(attachmentRow) : null,
    };
  }

  async saveSection(
    formularioId: string,
    actorId: string,
    expectedCategory: CategoriaDeficiencia,
    section: SecaoFormularioInput,
  ): Promise<SecaoFormulario> {
    const formularioUuid = parsePublicId(
      formularioId,
      formularioPublicIdPrefix,
    );
    const actorUuid = parsePublicId(actorId, usuarioPublicIdPrefix);
    if (!formularioUuid || !actorUuid) {
      throw new ApiError(
        404,
        "FORMULARIO_NAO_ENCONTRADO",
        "Formulário não encontrado.",
      );
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const row = await this.queryAccessContext(
        client,
        formularioUuid,
        actorUuid,
        "ASSISTENTE",
        true,
      );
      if (!row) {
        throw new ApiError(
          404,
          "FORMULARIO_NAO_ENCONTRADO",
          "Formulário não encontrado.",
        );
      }

      const context = mapAccessContext(row);
      if (context.categoriaDeficiencia !== expectedCategory) {
        throw new ApiError(
          409,
          "FORMULARIO_ALTERADO",
          "Os dados do formulário foram alterados. Atualize e tente novamente.",
        );
      }

      if (
        context.status !== "RASCUNHO" &&
        context.status !== "EM_PREENCHIMENTO"
      ) {
        throw new ApiError(
          409,
          "FORMULARIO_BLOQUEADO",
          "O formulário não pode ser alterado após uma assinatura.",
        );
      }

      const signatures = await client.query(
        `SELECT 1
         FROM public.assinaturas_formulario
         WHERE id_formulario = $1
         LIMIT 1`,
        [context.idInterno],
      );
      if (signatures.rows.length > 0) {
        throw new ApiError(
          409,
          "FORMULARIO_BLOQUEADO",
          "O formulário não pode ser alterado após uma assinatura.",
        );
      }

      const parsedSection =
        secaoFormularioSchemaPorCategoria[context.categoriaDeficiencia].safeParse(
          section,
        );
      if (!parsedSection.success) {
        throw new ApiError(
          400,
          "VALIDACAO_ERRO",
          "Os dados informados são inválidos.",
          parsedSection.error.issues.map((issue) => ({
            campo: issue.path.map(String).join(".") || "body",
            mensagem: issue.message,
          })),
        );
      }

      const saved = await client.query<SavedSectionRow>(
        `INSERT INTO public.formulario_secoes
           (id_formulario, nome_secao, conteudo, atualizado_por, atualizado_em)
         VALUES ($1, $2, $3::jsonb, $4, NOW())
         ON CONFLICT (id_formulario, nome_secao)
         DO UPDATE SET
           conteudo = EXCLUDED.conteudo,
           atualizado_por = EXCLUDED.atualizado_por,
           atualizado_em = EXCLUDED.atualizado_em
         RETURNING nome_secao, conteudo, atualizado_em`,
        [
          context.idInterno,
          parsedSection.data.nome,
          JSON.stringify(parsedSection.data.conteudo),
          context.atorInternoId,
        ],
      );
      const savedRow = saved.rows[0];
      if (!savedRow) {
        throw new Error("UPSERT de seção não retornou o registro salvo.");
      }

      const updatedForm = await client.query(
        `UPDATE public.formularios
         SET id_assistente_autor = COALESCE(id_assistente_autor, $2),
             status = 'EM_PREENCHIMENTO',
             atualizado_em = NOW()
         WHERE id_formulario = $1
           AND status IN ('RASCUNHO', 'EM_PREENCHIMENTO')
         RETURNING id_formulario`,
        [context.idInterno, context.atorInternoId],
      );
      if (updatedForm.rows.length !== 1) {
        throw new ApiError(
          409,
          "FORMULARIO_ALTERADO",
          "O formulário foi alterado por outra operação.",
        );
      }

      await client.query("COMMIT");
      return {
        ...parsedSection.data,
        atualizadoPor: actorId,
        atualizadoEm: savedRow.atualizado_em.toISOString(),
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a gravação de seção de formulário.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
