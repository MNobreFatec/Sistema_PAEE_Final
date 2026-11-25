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
  assistente_autor_id_interno: string | null;
  assistente_autor_public_id: string | null;
  solicitacao_id_interno: string;
  solicitacao_public_id: string;
  solicitacao_status: string;
  aluno_id_interno: string;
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
const solicitacaoPublicIdPrefix = "sol_";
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
         f.id_assistente_autor::text AS assistente_autor_id_interno,
         autor.public_id::text AS assistente_autor_public_id,
         s.id_solicitacao::text AS solicitacao_id_interno,
         s.public_id::text AS solicitacao_public_id,
         s.status AS solicitacao_status,
         s.id_aluno::text AS aluno_id_interno
       FROM public.formularios AS f
       JOIN public.solicitacoes AS s
         ON s.id_solicitacao = f.id_solicitacao
       LEFT JOIN public.usuarios AS autor
         ON autor.id_usuario = f.id_assistente_autor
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

  private async assertActiveAssignment(
    client: FormularioQueryClient,
    form: FormularioRow,
    actorId: string,
  ): Promise<void> {
    const result = await client.query(
      `SELECT 1
       FROM public.designacoes AS d
       WHERE d.id_aluno = $1
         AND d.id_assistente = $2
         AND d.data_inicio <= CURRENT_DATE
         AND d.encerrada_em IS NULL
         AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
       LIMIT 1`,
      [form.aluno_id_interno, actorId],
    );
    if (result.rows.length === 0) {
      throw new ApiError(
        403,
        "DESIGNACAO_INATIVA",
        "É necessária uma designação ativa para assinar o formulário.",
      );
    }
  }

  private async assertHasSections(
    client: FormularioQueryClient,
    formId: string,
  ): Promise<void> {
    const result = await client.query(
      `SELECT 1
       FROM public.formulario_secoes
       WHERE id_formulario = $1
       LIMIT 1`,
      [formId],
    );
    if (result.rows.length === 0) {
      throw new ApiError(
        409,
        "SECOES_PENDENTES",
        "Salve ao menos uma seção antes de iniciar as assinaturas.",
      );
    }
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

      if (actor.perfil === "COORDENADOR") {
        if (
          form.formulario_status !== "EM_PREENCHIMENTO" ||
          form.solicitacao_status !== "EM_PREENCHIMENTO"
        ) {
          throw new ApiError(
            409,
            "FORMULARIO_FORA_DE_ESTADO",
            "O formulário e a solicitação não estão prontos para a assinatura da coordenação.",
          );
        }
        if (signatures.length > 0) {
          throw new ApiError(
            409,
            "ORDEM_ASSINATURA_INVALIDA",
            "A coordenação deve assinar primeiro.",
          );
        }

        await this.assertHasSections(client, form.formulario_id_interno);
      } else {
        if (
          form.formulario_status !== "AGUARDANDO_ASSINATURAS" ||
          form.solicitacao_status !== "AGUARDANDO_ASSINATURAS"
        ) {
          throw new ApiError(
            409,
            "FORMULARIO_FORA_DE_ESTADO",
            "O formulário ainda não está aguardando a assinatura do assistente.",
          );
        }
        if (!signatures.some((signature) => signature.papel === "COORDENADOR")) {
          throw new ApiError(
            409,
            "ORDEM_ASSINATURA_INVALIDA",
            "A coordenação deve assinar primeiro.",
          );
        }
        if (signatures.some((signature) => signature.papel === "ASSISTENTE")) {
          throw new ApiError(
            409,
            "PAPEL_JA_ASSINOU",
            "O assistente já registrou a assinatura deste formulário.",
          );
        }
        if (
          form.assistente_autor_id_interno !== actorRow.usuario_id_interno
        ) {
          throw new ApiError(
            403,
            "ASSISTENTE_NAO_AUTOR",
            "Somente o assistente autor pode assinar.",
          );
        }
        await this.assertActiveAssignment(
          client,
          form,
          actorRow.usuario_id_interno,
        );
      }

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

      if (actor.perfil === "COORDENADOR") {
        const requestTransition = await client.query(
          `UPDATE public.solicitacoes
           SET status = 'AGUARDANDO_ASSINATURAS', atualizado_em = NOW()
           WHERE id_solicitacao = $1
             AND status = 'EM_PREENCHIMENTO'
           RETURNING id_solicitacao`,
          [form.solicitacao_id_interno],
        );
        if (requestTransition.rows.length !== 1) {
          throw new ApiError(
            409,
            "TRANSICAO_SOLICITACAO_INVALIDA",
            "A solicitação não está pronta para iniciar as assinaturas.",
          );
        }

        const formTransition = await client.query(
          `UPDATE public.formularios
           SET status = 'AGUARDANDO_ASSINATURAS', atualizado_em = NOW()
           WHERE id_formulario = $1
             AND status = 'EM_PREENCHIMENTO'
           RETURNING id_formulario`,
          [form.formulario_id_interno],
        );
        if (formTransition.rows.length !== 1) {
          throw new ApiError(
            409,
            "TRANSICAO_FORMULARIO_INVALIDA",
            "O formulário não está pronto para iniciar as assinaturas.",
          );
        }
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
            status_formulario_novo:
              actor.perfil === "COORDENADOR"
                ? "AGUARDANDO_ASSINATURAS"
                : form.formulario_status,
            status_solicitacao_anterior: form.solicitacao_status,
            status_solicitacao_novo:
              actor.perfil === "COORDENADOR"
                ? "AGUARDANDO_ASSINATURAS"
                : form.solicitacao_status,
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

  async aprovar(formularioId: string, coordinatorId: string): Promise<void> {
    const formularioUuid = parsePublicId(
      formularioId,
      formularioPublicIdPrefix,
    );
    const actorUuid = parsePublicId(coordinatorId, usuarioPublicIdPrefix);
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

      const actor = await this.findActorForUpdate(client, actorUuid);
      assertProfileMatches(actor, "COORDENADOR");
      if (actor.usuario_public_id.toLowerCase() !== actorUuid) {
        throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
      }

      const signatures = await this.findSignaturesForUpdate(
        client,
        form.formulario_id_interno,
        form.formulario_public_id,
      );
      const coordinatorSignature = signatures.find(
        (signature) => signature.papel === "COORDENADOR",
      );
      const assistantSignature = signatures.find(
        (signature) => signature.papel === "ASSISTENTE",
      );
      const assistantAuthorId = form.assistente_autor_public_id
        ? formatPublicId(usuarioPublicIdPrefix, form.assistente_autor_public_id)
        : null;

      if (form.formulario_status === "APROVADO") {
        if (
          form.solicitacao_status !== "APROVADA" ||
          !coordinatorSignature ||
          !assistantSignature ||
          assistantSignature.usuarioId !== assistantAuthorId
        ) {
          throw new ApiError(
            409,
            "APROVACAO_INCONSISTENTE",
            "O estado aprovado não corresponde às assinaturas registradas.",
          );
        }
        await client.query("COMMIT");
        return;
      }

      if (
        form.formulario_status !== "AGUARDANDO_ASSINATURAS" ||
        form.solicitacao_status !== "AGUARDANDO_ASSINATURAS"
      ) {
        throw new ApiError(
          409,
          "FORMULARIO_FORA_DE_ESTADO",
          "O formulário e a solicitação não estão prontos para aprovação.",
        );
      }
      if (!coordinatorSignature || !assistantSignature) {
        throw new ApiError(
          409,
          "ASSINATURAS_PENDENTES",
          "As assinaturas necessárias ainda não foram concluídas.",
        );
      }
      if (
        assistantSignature.usuarioId !== assistantAuthorId
      ) {
        throw new ApiError(
          409,
          "ASSINATURA_AUTOR_INVALIDA",
          "A assinatura deve pertencer ao assistente autor do formulário.",
        );
      }

      const formUpdate = await client.query(
        `UPDATE public.formularios
         SET status = 'APROVADO',
             aprovado_por = $2,
             aprovado_em = NOW(),
             atualizado_em = NOW()
         WHERE id_formulario = $1
           AND status = 'AGUARDANDO_ASSINATURAS'
         RETURNING id_formulario`,
        [form.formulario_id_interno, actor.usuario_id_interno],
      );
      if (formUpdate.rows.length !== 1) {
        throw new ApiError(
          409,
          "TRANSICAO_FORMULARIO_INVALIDA",
          "O formulário não está pronto para aprovação.",
        );
      }

      const requestUpdate = await client.query(
        `UPDATE public.solicitacoes
         SET status = 'APROVADA', atualizado_em = NOW()
         WHERE id_solicitacao = $1
           AND status = 'AGUARDANDO_ASSINATURAS'
         RETURNING id_solicitacao`,
        [form.solicitacao_id_interno],
      );
      if (requestUpdate.rows.length !== 1) {
        throw new ApiError(
          409,
          "TRANSICAO_SOLICITACAO_INVALIDA",
          "A solicitação não está pronta para aprovação.",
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
         VALUES ($1, 'COORDENADOR', 'APROVAR_FORMULARIO', 'formulario', $2, $3::jsonb)`,
        [
          actor.usuario_id_interno,
          formatPublicId(formularioPublicIdPrefix, form.formulario_public_id),
          JSON.stringify({
            solicitacao_id: formatPublicId(
              solicitacaoPublicIdPrefix,
              form.solicitacao_public_id,
            ),
            status_formulario_anterior: form.formulario_status,
            status_formulario_novo: "APROVADO",
            status_solicitacao_anterior: form.solicitacao_status,
            status_solicitacao_novo: "APROVADA",
          }),
        ],
      );

      await client.query("COMMIT");
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Falha ao reverter a aprovação do formulário.", rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
