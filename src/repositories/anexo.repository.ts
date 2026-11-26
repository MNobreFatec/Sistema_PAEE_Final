import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type { AnexoFormularioPersistido } from "../models/Anexo.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type {
  FormularioDatabasePool,
  FormularioQueryClient,
} from "./formulario.repository.js";

export interface SaveAnexoMetadataInput {
  formularioId: string;
  actorId: string;
  perfil: "COORDENADOR" | "ASSISTENTE";
  storageBucket: string;
  storagePath: string;
  nomeOriginal: string;
  contentType: "application/pdf";
  tamanhoBytes: number;
  sha256: string;
}

export interface SaveAnexoMetadataResult {
  anexo: AnexoFormularioPersistido;
  objetoAnterior: {
    storageBucket: string;
    storagePath: string;
  } | null;
}

export interface AnexoStore {
  saveMetadata(
    input: SaveAnexoMetadataInput,
  ): Promise<SaveAnexoMetadataResult>;
  findByIdAndForm(
    anexoId: string,
    formularioId: string,
  ): Promise<AnexoFormularioPersistido | null>;
}

interface FormularioRow extends QueryResultRow {
  formulario_id_interno: string;
  formulario_public_id: string;
  formulario_status: string;
  assistente_autor_id_interno: string | null;
  solicitacao_id_interno: string;
  solicitacao_status: string;
  aluno_id_interno: string;
}

interface UsuarioRow extends QueryResultRow {
  usuario_id_interno: string;
  usuario_public_id: string;
  perfil: string;
}

interface AssinaturaAtivaRow extends QueryResultRow {
  usuario_id_interno: string;
  papel_snapshot: string;
}

interface AnexoMetadataRow extends QueryResultRow {
  anexo_public_id: string;
  formulario_public_id: string;
  enviado_por_public_id: string;
  storage_bucket: string;
  storage_path: string;
  nome_original: string;
  content_type: string;
  tamanho_bytes: string;
  sha256: string | null;
  enviado_em: Date;
}

interface ObjetoAnteriorRow extends QueryResultRow {
  storage_bucket: string;
  storage_path: string;
}

const formularioPublicIdPrefix = "frm_";
const anexoPublicIdPrefix = "ane_";
const usuarioPublicIdPrefix = "usr_";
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

function assertActor(
  actor: UsuarioRow | undefined,
  expectedRole: "COORDENADOR" | "ASSISTENTE",
): asserts actor is UsuarioRow {
  if (!actor || actor.perfil !== expectedRole) {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

function mapAnexo(row: AnexoMetadataRow): AnexoFormularioPersistido {
  if (row.content_type !== "application/pdf") {
    throw new Error("Tipo de anexo de formulário desconhecido no banco.");
  }

  return {
    id: formatPublicId(anexoPublicIdPrefix, row.anexo_public_id),
    formularioId: formatPublicId(
      formularioPublicIdPrefix,
      row.formulario_public_id,
    ),
    enviadoPor: formatPublicId(usuarioPublicIdPrefix, row.enviado_por_public_id),
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    nomeOriginal: row.nome_original,
    contentType: "application/pdf",
    tamanhoBytes: row.tamanho_bytes,
    sha256: row.sha256,
    enviadoEm: row.enviado_em.toISOString(),
  };
}

export class AnexoRepository implements AnexoStore {
  constructor(private readonly pool: FormularioDatabasePool) {}

  private async findFormularioForUpdate(
    client: FormularioQueryClient,
    formularioUuid: string,
  ): Promise<FormularioRow | undefined> {
    const result = await client.query<FormularioRow>(
      `SELECT
         f.id_formulario::text AS formulario_id_interno,
         f.public_id::text AS formulario_public_id,
         f.status AS formulario_status,
         f.id_assistente_autor::text AS assistente_autor_id_interno,
         s.id_solicitacao::text AS solicitacao_id_interno,
         s.status AS solicitacao_status,
         s.id_aluno::text AS aluno_id_interno
       FROM public.formularios AS f
       JOIN public.solicitacoes AS s
         ON s.id_solicitacao = f.id_solicitacao
       WHERE f.public_id = $1::uuid
       FOR UPDATE OF s, f`,
      [formularioUuid],
    );

    return result.rows[0];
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

  private async assertCanUseForm(
    client: FormularioQueryClient,
    form: FormularioRow,
    actorId: string,
    perfil: "COORDENADOR" | "ASSISTENTE",
  ): Promise<void> {
    const unstarted =
      (form.formulario_status === "RASCUNHO" ||
        form.formulario_status === "EM_PREENCHIMENTO") &&
      form.solicitacao_status === "EM_PREENCHIMENTO";
    const signatures = await client.query<AssinaturaAtivaRow>(
      `SELECT id_usuario::text AS usuario_id_interno, papel_snapshot
       FROM public.assinaturas_formulario
       WHERE id_formulario = $1
       ORDER BY assinado_em DESC, id_assinatura DESC
       LIMIT 1`,
      [form.formulario_id_interno],
    );
    const latestSignature = signatures.rows[0];
    const canReplaceAfterOwnSignature =
      form.formulario_status === "AGUARDANDO_ASSINATURAS" &&
      form.solicitacao_status === "AGUARDANDO_ASSINATURAS" &&
      latestSignature?.usuario_id_interno === actorId &&
      latestSignature.papel_snapshot === perfil;
    if (!unstarted && !canReplaceAfterOwnSignature) {
      throw new ApiError(
        409,
        "FORMULARIO_BLOQUEADO",
        "Somente o último perfil que assinou pode substituir o PDF enquanto as assinaturas estão em andamento.",
      );
    }

    if (perfil === "ASSISTENTE") {
      if (
        form.assistente_autor_id_interno &&
        form.assistente_autor_id_interno !== actorId
      ) {
        throw new ApiError(
          403,
          "ASSISTENTE_NAO_AUTOR",
          "Somente o assistente autor pode enviar o anexo.",
        );
      }

      const assignment = await client.query(
        `SELECT 1
         FROM public.designacoes AS d
         WHERE d.id_aluno = $1
           AND d.id_assistente = $2
           AND d.data_inicio <= CURRENT_DATE
           AND (d.data_fim IS NULL OR d.data_fim >= CURRENT_DATE)
         LIMIT 1`,
        [form.aluno_id_interno, actorId],
      );
      if (assignment.rows.length === 0) {
        throw new ApiError(
          403,
          "DESIGNACAO_INATIVA",
          "É necessária uma designação ativa para enviar o anexo.",
        );
      }
    }

  }

  async saveMetadata(
    input: SaveAnexoMetadataInput,
  ): Promise<SaveAnexoMetadataResult> {
    const formularioUuid = parsePublicId(
      input.formularioId,
      formularioPublicIdPrefix,
    );
    const actorUuid = parsePublicId(input.actorId, usuarioPublicIdPrefix);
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

      const form = await this.findFormularioForUpdate(
        client,
        formularioUuid,
      );
      if (!form) {
        throw new ApiError(
          404,
          "FORMULARIO_NAO_ENCONTRADO",
          "Formulário não encontrado.",
        );
      }

      const actor = await this.findActorForUpdate(client, actorUuid);
      assertActor(actor, input.perfil);
      if (actor.usuario_public_id.toLowerCase() !== actorUuid) {
        throw new ApiError(401, "TOKEN_INVALIDO", "Token inválido ou expirado.");
      }
      await this.assertCanUseForm(
        client,
        form,
        actor.usuario_id_interno,
        input.perfil,
      );

      const previous = await client.query<ObjetoAnteriorRow>(
        `SELECT storage_bucket, storage_path
         FROM public.anexos_formulario
         WHERE id_formulario = $1
         FOR UPDATE`,
        [form.formulario_id_interno],
      );
      const previousRow = previous.rows[0];
      const saved = await client.query<AnexoMetadataRow>(
        `INSERT INTO public.anexos_formulario (
           id_formulario,
           enviado_por,
           storage_bucket,
           storage_path,
           nome_original,
           content_type,
           tamanho_bytes,
           sha256
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id_formulario)
         DO UPDATE SET
           enviado_por = EXCLUDED.enviado_por,
           storage_bucket = EXCLUDED.storage_bucket,
           storage_path = EXCLUDED.storage_path,
           nome_original = EXCLUDED.nome_original,
           content_type = EXCLUDED.content_type,
           tamanho_bytes = EXCLUDED.tamanho_bytes,
           sha256 = EXCLUDED.sha256,
           enviado_em = NOW()
         RETURNING
           public_id::text AS anexo_public_id,
           (SELECT public_id::text FROM public.formularios
            WHERE id_formulario = $1) AS formulario_public_id,
           (SELECT public_id::text FROM public.usuarios
            WHERE id_usuario = enviado_por) AS enviado_por_public_id,
           storage_bucket,
           storage_path,
           nome_original,
           content_type,
           tamanho_bytes::text AS tamanho_bytes,
           sha256,
           enviado_em`,
        [
          form.formulario_id_interno,
          actor.usuario_id_interno,
          input.storageBucket,
          input.storagePath,
          input.nomeOriginal,
          input.contentType,
          input.tamanhoBytes,
          input.sha256,
        ],
      );
      const savedRow = saved.rows[0];
      if (!savedRow) {
        throw new Error("UPSERT de metadados não retornou o anexo salvo.");
      }

      const anexo = mapAnexo(savedRow);
      await client.query("COMMIT");
      return {
        anexo,
        objetoAnterior: previousRow
          ? {
              storageBucket: previousRow.storage_bucket,
              storagePath: previousRow.storage_path,
            }
          : null,
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a persistência de metadados do anexo.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async findByIdAndForm(
    anexoId: string,
    formularioId: string,
  ): Promise<AnexoFormularioPersistido | null> {
    const anexoUuid = parsePublicId(anexoId, anexoPublicIdPrefix);
    const formularioUuid = parsePublicId(
      formularioId,
      formularioPublicIdPrefix,
    );
    if (!anexoUuid || !formularioUuid) {
      return null;
    }

    const result = await this.pool.query<AnexoMetadataRow>(
      `SELECT
         anexo.public_id::text AS anexo_public_id,
         formulario.public_id::text AS formulario_public_id,
         usuario.public_id::text AS enviado_por_public_id,
         anexo.storage_bucket,
         anexo.storage_path,
         anexo.nome_original,
         anexo.content_type,
         anexo.tamanho_bytes::text AS tamanho_bytes,
         anexo.sha256,
         anexo.enviado_em
       FROM public.anexos_formulario AS anexo
       JOIN public.formularios AS formulario
         ON formulario.id_formulario = anexo.id_formulario
       JOIN public.usuarios AS usuario
         ON usuario.id_usuario = anexo.enviado_por
       WHERE anexo.public_id = $1::uuid
         AND formulario.public_id = $2::uuid`,
      [anexoUuid, formularioUuid],
    );
    const row = result.rows[0];
    return row ? mapAnexo(row) : null;
  }
}
