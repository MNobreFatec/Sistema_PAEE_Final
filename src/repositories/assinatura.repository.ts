import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import {
  isPapelAssinante,
  type AssinaturaFormulario,
  type PapelAssinante,
} from "../models/Assinatura.js";
import type {
  FormularioDatabasePool,
  FormularioQueryClient,
} from "./formulario.repository.js";

export interface AssinaturaAtor {
  id: string;
  perfil: PapelAssinante;
}

interface FormularioRow extends QueryResultRow {
  formulario_id_interno: string;
  formulario_public_id: string;
  formulario_status: string;
  solicitacao_id_interno: string;
  solicitacao_public_id: string;
  solicitacao_status: string;
}

interface UsuarioRow extends QueryResultRow {
  usuario_id_interno: string;
  usuario_public_id: string;
  perfil: string;
}

interface AssinaturaRow extends QueryResultRow {
  assinatura_public_id: string;
  usuario_public_id: string;
  papel_snapshot: string;
  assinado_em: Date;
}

interface CriadaAssinaturaRow extends QueryResultRow {
  public_id: string;
  assinado_em: Date;
}

const formularioPublicIdPrefix = "frm_";
const usuarioPublicIdPrefix = "usr_";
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

function toApiSignature(
  row: AssinaturaRow,
  formularioId: string,
): AssinaturaFormulario {
  if (!isPapelAssinante(row.papel_snapshot)) {
    throw new Error("Papel de assinatura desconhecido no banco de dados.");
  }

  return {
    id: formatPublicId(assinaturaPublicIdPrefix, row.assinatura_public_id),
    formularioId,
    usuarioId: formatPublicId(usuarioPublicIdPrefix, row.usuario_public_id),
    papel: row.papel_snapshot,
    assinadoEm: row.assinado_em.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

function unavailableSignature(): ApiError {
  return new ApiError(
    404,
    "FORMULARIO_NAO_ENCONTRADO",
    "Formulário não encontrado.",
  );
}

function assertProfileMatches(
  actor: UsuarioRow | undefined,
  expectedProfile: PapelAssinante,
): asserts actor is UsuarioRow {
  if (!actor || actor.perfil !== expectedProfile) {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

export class AssinaturaRepository {
  constructor(private readonly pool: FormularioDatabasePool) {}

  private async findFormularioForUpdate(
    client: FormularioQueryClient,
    formularioUuid: string,
  ): Promise<FormularioRow | null> {
    const result = await client.query<FormularioRow>(
      `SELECT
         f.id_formulario::text AS formulario_id_interno,
         f.public_id::text AS formulario_public_id,
         f.status AS formulario_status,
         s.id_solicitacao::text AS solicitacao_id_interno,
         s.public_id::text AS solicitacao_public_id,
         s.status AS solicitacao_status
       FROM public.formularios AS f
       JOIN public.solicitacoes AS s
         ON s.id_solicitacao = f.id_solicitacao
       WHERE f.public_id = $1::uuid
       FOR UPDATE OF s, f`,
      [formularioUuid],
    );

    return result.rows[0] ?? null;
  }

  private async findActorForUpdate(
    client: FormularioQueryClient,
    actorUuid: string,
  ): Promise<UsuarioRow | undefined> {
    const result = await client.query<UsuarioRow>(
      `SELECT
         u.id_usuario::text AS usuario_id_interno,
         u.public_id::text AS usuario_public_id,
         tipo.codigo AS perfil
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tipo
         ON tipo.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid
         AND u.ativo = TRUE
       FOR UPDATE OF u`,
      [actorUuid],
    );

    return result.rows[0];
  }

  private async findSignaturesForUpdate(
    client: FormularioQueryClient,
    formularioInternoId: string,
    formularioUuid: string,
  ): Promise<AssinaturaFormulario[]> {
    const result = await client.query<AssinaturaRow>(
      `SELECT
         assinatura.public_id::text AS assinatura_public_id,
         usuario.public_id::text AS usuario_public_id,
         assinatura.papel_snapshot,
         assinatura.assinado_em
       FROM public.assinaturas_formulario AS assinatura
       JOIN public.usuarios AS usuario
         ON usuario.id_usuario = assinatura.id_usuario
       WHERE assinatura.id_formulario = $1
       ORDER BY assinatura.assinado_em, assinatura.id_assinatura
       FOR UPDATE OF assinatura`,
      [formularioInternoId],
    );

    const formularioPublicId = formatPublicId(
      formularioPublicIdPrefix,
      formularioUuid,
    );
    return result.rows.map((row) =>
      toApiSignature(row, formularioPublicId),
    );
  }

  async assinar(
    formularioId: string,
    actor: AssinaturaAtor,
  ): Promise<AssinaturaFormulario> {
    const formularioUuid = parsePublicId(
      formularioId,
      formularioPublicIdPrefix,
    );
    const actorUuid = parsePublicId(actor.id, usuarioPublicIdPrefix);
    if (!formularioUuid) {
      throw unavailableSignature();
    }
    if (!actorUuid) {
      throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const form = await this.findFormularioForUpdate(client, formularioUuid);
      if (!form) {
        throw unavailableSignature();
      }

      const actorRow = await this.findActorForUpdate(client, actorUuid);
      assertProfileMatches(actorRow, actor.perfil);
      if (actorRow.usuario_public_id.toLowerCase() !== actorUuid) {
        throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
      }
      const actorPublicId = formatPublicId(
        usuarioPublicIdPrefix,
        actorRow.usuario_public_id,
      );
      if (actor.perfil !== "COORDENADOR") {
        throw new ApiError(
          403,
          "PERMISSAO_NEGADA",
          "Somente a coordenação pode assinar e deferir a solicitação PAEE.",
        );
      }

      const signatures = await this.findSignaturesForUpdate(
        client,
        form.formulario_id_interno,
        form.formulario_public_id,
      );
      if (form.formulario_status === "APROVADO") {
        throw new ApiError(
          409,
          "FORMULARIO_APROVADO",
          "O formulário já foi aprovado.",
        );
      }
      if (signatures.some((signature) => signature.usuarioId === actorPublicId)) {
        throw new ApiError(
          409,
          "ASSINATURA_DUPLICADA",
          "Este usuário já assinou o formulário.",
        );
      }

      const estadoLegadoAguardando =
        form.formulario_status === "AGUARDANDO_ASSINATURAS" &&
        form.solicitacao_status === "AGUARDANDO_ASSINATURAS";
      const estadoAtualPreenchimento =
        form.formulario_status === "EM_PREENCHIMENTO" &&
        form.solicitacao_status === "EM_PREENCHIMENTO";
      if (!estadoLegadoAguardando && !estadoAtualPreenchimento) {
        throw new ApiError(
          409,
          "FORMULARIO_FORA_DE_ESTADO",
          "O formulário e a solicitação não estão prontos para a assinatura da coordenação.",
        );
      }
      if (signatures.length > 0) {
        throw new ApiError(
          409,
          "ASSINATURA_DUPLICADA",
          "A coordenação já assinou este formulário.",
        );
      }
      const statusAnterior = estadoLegadoAguardando
        ? "AGUARDANDO_ASSINATURAS"
        : "EM_PREENCHIMENTO";

      const inserted = await client.query<CriadaAssinaturaRow>(
        `INSERT INTO public.assinaturas_formulario
           (id_formulario, id_usuario, papel_snapshot)
         VALUES ($1, $2, $3)
         RETURNING public_id::text AS public_id, assinado_em`,
        [
          form.formulario_id_interno,
          actorRow.usuario_id_interno,
          actor.perfil,
        ],
      );
      const insertedRow = inserted.rows[0];
      if (!insertedRow) {
        throw new Error("INSERT de assinatura não retornou o registro criado.");
      }

      const formTransition = await client.query(
        `UPDATE public.formularios
         SET status = 'APROVADO',
             aprovado_por = $2,
             aprovado_em = NOW(),
             atualizado_em = NOW()
         WHERE id_formulario = $1
           AND status = $3
         RETURNING id_formulario`,
        [
          form.formulario_id_interno,
          actorRow.usuario_id_interno,
          statusAnterior,
        ],
      );
      if (formTransition.rows.length !== 1) {
        throw new ApiError(
          409,
          "TRANSICAO_FORMULARIO_INVALIDA",
          "O formulário não está pronto para a assinatura da coordenação.",
        );
      }

      const requestTransition = await client.query(
        `UPDATE public.solicitacoes
         SET status = 'DEFERIDA', atualizado_em = NOW()
         WHERE id_solicitacao = $1
           AND status = $2
         RETURNING id_solicitacao`,
        [form.solicitacao_id_interno, statusAnterior],
      );
      if (requestTransition.rows.length !== 1) {
        throw new ApiError(
          409,
          "TRANSICAO_SOLICITACAO_INVALIDA",
          "A solicitação não está pronta para o deferimento.",
        );
      }

      await client.query(
        `INSERT INTO public.auditoria (
           ator_id_usuario,
           ator_papel_snapshot,
           acao,
           entidade,
           alvo_id,
           detalhes
         )
         VALUES ($1, $2, 'ASSINAR_FORMULARIO', 'formulario', $3, $4::jsonb)`,
        [
          actorRow.usuario_id_interno,
          actor.perfil,
          formatPublicId(formularioPublicIdPrefix, form.formulario_public_id),
          JSON.stringify({
            assinatura_id: formatPublicId(
              assinaturaPublicIdPrefix,
              insertedRow.public_id,
            ),
            papel: actor.perfil,
            status_formulario_anterior: form.formulario_status,
            status_formulario_novo: "APROVADO",
            status_solicitacao_anterior: form.solicitacao_status,
            status_solicitacao_novo: "DEFERIDA",
          }),
        ],
      );

      await client.query("COMMIT");
      return {
        id: formatPublicId(assinaturaPublicIdPrefix, insertedRow.public_id),
        formularioId: formatPublicId(
          formularioPublicIdPrefix,
          form.formulario_public_id,
        ),
        usuarioId: actorPublicId,
        papel: actor.perfil,
        assinadoEm: insertedRow.assinado_em.toISOString(),
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Falha ao reverter o registro de assinatura.", rollbackError);
      }
      if (isUniqueViolation(error)) {
        throw new ApiError(
          409,
          "ASSINATURA_DUPLICADA",
          "O formulário já possui uma assinatura para esse papel ou usuário.",
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
