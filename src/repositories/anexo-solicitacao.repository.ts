import type { QueryResultRow } from "pg";
import { ApiError } from "../errors/ApiError.js";
import type {
  AnexoSolicitacaoPersistido,
} from "../models/AnexoSolicitacao.js";
import type {
  SolicitacaoDatabasePool,
  SolicitacaoQueryClient,
} from "./solicitacao.repository.js";

export interface NovoAnexoSolicitacao {
  storageBucket: string;
  storagePath: string;
  nomeOriginal: string;
  tamanhoBytes: number;
  sha256: string;
}

export interface AnexoSolicitacaoStore {
  salvarVarios(
    solicitacaoId: string,
    atorId: string,
    arquivos: NovoAnexoSolicitacao[],
  ): Promise<AnexoSolicitacaoPersistido[]>;
  listar(solicitacaoId: string): Promise<AnexoSolicitacaoPersistido[]>;
  localizar(
    solicitacaoId: string,
    anexoId: string,
  ): Promise<AnexoSolicitacaoPersistido | null>;
  remover(
    solicitacaoId: string,
    anexoId: string,
    atorId: string,
  ): Promise<AnexoSolicitacaoPersistido | null>;
}

interface SolicitacaoRow extends QueryResultRow {
  id_solicitacao: string;
  status: string;
  documentacao_encerrada_em: Date | null;
  id_aluno: string;
  aluno_usuario_id: string;
}

interface AnexoRow extends QueryResultRow {
  anexo_public_id: string;
  solicitacao_public_id: string;
  enviado_por_public_id: string;
  storage_bucket: string;
  storage_path: string;
  nome_original: string;
  tamanho_bytes: string;
  sha256: string | null;
  enviado_em: Date;
}

const solicitacaoPrefix = "sol_";
const anexoPrefix = "ans_";
const usuarioPrefix = "usr_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parsePublicId(id: string, prefix: string): string | null {
  if (!id.startsWith(prefix)) return null;
  const uuid = id.slice(prefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

function formatPublicId(prefix: string, uuid: string): string {
  return `${prefix}${uuid.toLowerCase()}`;
}

function mapAnexo(row: AnexoRow): AnexoSolicitacaoPersistido {
  return {
    id: formatPublicId(anexoPrefix, row.anexo_public_id),
    solicitacaoId: formatPublicId(
      solicitacaoPrefix,
      row.solicitacao_public_id,
    ),
    enviadoPor: formatPublicId(usuarioPrefix, row.enviado_por_public_id),
    nomeOriginal: row.nome_original,
    contentType: "application/pdf",
    tamanhoBytes: row.tamanho_bytes,
    enviadoEm: row.enviado_em.toISOString(),
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    sha256: row.sha256,
  };
}

function solicitationNotFound(): ApiError {
  return new ApiError(
    404,
    "SOLICITACAO_NAO_ENCONTRADA",
    "Solicitação não encontrada.",
  );
}

export class AnexoSolicitacaoRepository implements AnexoSolicitacaoStore {
  constructor(private readonly pool: SolicitacaoDatabasePool) {}

  private async loadSolicitacao(
    client: SolicitacaoQueryClient,
    solicitacaoUuid: string,
    lock: boolean,
  ): Promise<SolicitacaoRow | undefined> {
    const result = await client.query<SolicitacaoRow>(
      `SELECT
         s.id_solicitacao::text AS id_solicitacao,
         s.status,
         s.documentacao_encerrada_em,
         s.id_aluno::text AS id_aluno,
         a.id_usuario::text AS aluno_usuario_id
       FROM public.solicitacoes AS s
       JOIN public.alunos AS a ON a.id_aluno = s.id_aluno
       WHERE s.public_id = $1::uuid
       ${lock ? "FOR UPDATE OF s" : ""}`,
      [solicitacaoUuid],
    );
    return result.rows[0];
  }

  private async assertStudentCanEdit(
    client: SolicitacaoQueryClient,
    solicitacao: SolicitacaoRow,
    actorUuid: string,
  ): Promise<void> {
    const actor = await client.query(
      `SELECT 1
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tipo
         ON tipo.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid
         AND u.id_usuario = $2
         AND u.ativo = TRUE
         AND tipo.codigo = 'ALUNO'`,
      [actorUuid, solicitacao.aluno_usuario_id],
    );
    if (actor.rows.length === 0) {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }
    if (
      solicitacao.documentacao_encerrada_em !== null ||
      (solicitacao.status !== "ABERTA" && solicitacao.status !== "EM_ANALISE")
    ) {
      throw new ApiError(
        409,
        "COLETA_DOCUMENTAL_ENCERRADA",
        "Os documentos não podem ser alterados após o início do preenchimento.",
      );
    }
  }

  async salvarVarios(
    solicitacaoId: string,
    atorId: string,
    arquivos: NovoAnexoSolicitacao[],
  ): Promise<AnexoSolicitacaoPersistido[]> {
    const solicitacaoUuid = parsePublicId(solicitacaoId, solicitacaoPrefix);
    const atorUuid = parsePublicId(atorId, usuarioPrefix);
    if (!solicitacaoUuid || !atorUuid) throw solicitationNotFound();

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const solicitacao = await this.loadSolicitacao(
        client,
        solicitacaoUuid,
        true,
      );
      if (!solicitacao) throw solicitationNotFound();
      await this.assertStudentCanEdit(client, solicitacao, atorUuid);

      const saved: AnexoSolicitacaoPersistido[] = [];
      for (const arquivo of arquivos) {
        const inserted = await client.query<AnexoRow>(
          `INSERT INTO public.anexos_solicitacao (
             id_solicitacao,
             enviado_por,
             storage_bucket,
             storage_path,
             nome_original,
             tamanho_bytes,
             sha256
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING
             public_id::text AS anexo_public_id,
             (SELECT public_id::text FROM public.solicitacoes
              WHERE id_solicitacao = $1) AS solicitacao_public_id,
             (SELECT public_id::text FROM public.usuarios
              WHERE id_usuario = $2) AS enviado_por_public_id,
             storage_bucket,
             storage_path,
             nome_original,
             tamanho_bytes::text AS tamanho_bytes,
             sha256,
             enviado_em`,
          [
            solicitacao.id_solicitacao,
            solicitacao.aluno_usuario_id,
            arquivo.storageBucket,
            arquivo.storagePath,
            arquivo.nomeOriginal,
            arquivo.tamanhoBytes,
            arquivo.sha256,
          ],
        );
        const row = inserted.rows[0];
        if (!row) {
          throw new Error("INSERT de anexo não retornou o registro criado.");
        }
        saved.push(mapAnexo(row));
      }

      await client.query("COMMIT");
      return saved;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a persistência de documentos da solicitação.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async listar(solicitacaoId: string): Promise<AnexoSolicitacaoPersistido[]> {
    const solicitacaoUuid = parsePublicId(solicitacaoId, solicitacaoPrefix);
    if (!solicitacaoUuid) throw solicitationNotFound();
    const result = await this.pool.query<AnexoRow>(
      `SELECT
         anexo.public_id::text AS anexo_public_id,
         solicitacao.public_id::text AS solicitacao_public_id,
         usuario.public_id::text AS enviado_por_public_id,
         anexo.storage_bucket,
         anexo.storage_path,
         anexo.nome_original,
         anexo.tamanho_bytes::text AS tamanho_bytes,
         anexo.sha256,
         anexo.enviado_em
       FROM public.anexos_solicitacao AS anexo
       JOIN public.solicitacoes AS solicitacao
         ON solicitacao.id_solicitacao = anexo.id_solicitacao
       JOIN public.usuarios AS usuario
         ON usuario.id_usuario = anexo.enviado_por
       WHERE solicitacao.public_id = $1::uuid
       ORDER BY anexo.enviado_em, anexo.id_anexo_solicitacao`,
      [solicitacaoUuid],
    );
    return result.rows.map(mapAnexo);
  }

  async localizar(
    solicitacaoId: string,
    anexoId: string,
  ): Promise<AnexoSolicitacaoPersistido | null> {
    const solicitacaoUuid = parsePublicId(solicitacaoId, solicitacaoPrefix);
    const anexoUuid = parsePublicId(anexoId, anexoPrefix);
    if (!solicitacaoUuid || !anexoUuid) return null;
    const result = await this.pool.query<AnexoRow>(
      `SELECT
         anexo.public_id::text AS anexo_public_id,
         solicitacao.public_id::text AS solicitacao_public_id,
         usuario.public_id::text AS enviado_por_public_id,
         anexo.storage_bucket,
         anexo.storage_path,
         anexo.nome_original,
         anexo.tamanho_bytes::text AS tamanho_bytes,
         anexo.sha256,
         anexo.enviado_em
       FROM public.anexos_solicitacao AS anexo
       JOIN public.solicitacoes AS solicitacao
         ON solicitacao.id_solicitacao = anexo.id_solicitacao
       JOIN public.usuarios AS usuario
         ON usuario.id_usuario = anexo.enviado_por
       WHERE solicitacao.public_id = $1::uuid
         AND anexo.public_id = $2::uuid`,
      [solicitacaoUuid, anexoUuid],
    );
    return result.rows[0] ? mapAnexo(result.rows[0]) : null;
  }

  async remover(
    solicitacaoId: string,
    anexoId: string,
    atorId: string,
  ): Promise<AnexoSolicitacaoPersistido | null> {
    const solicitacaoUuid = parsePublicId(solicitacaoId, solicitacaoPrefix);
    const anexoUuid = parsePublicId(anexoId, anexoPrefix);
    const atorUuid = parsePublicId(atorId, usuarioPrefix);
    if (!solicitacaoUuid || !anexoUuid || !atorUuid) {
      throw solicitationNotFound();
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const solicitacao = await this.loadSolicitacao(
        client,
        solicitacaoUuid,
        true,
      );
      if (!solicitacao) throw solicitationNotFound();
      await this.assertStudentCanEdit(client, solicitacao, atorUuid);

      const selected = await client.query<AnexoRow>(
        `SELECT
           anexo.public_id::text AS anexo_public_id,
           solicitacao.public_id::text AS solicitacao_public_id,
           usuario.public_id::text AS enviado_por_public_id,
           anexo.storage_bucket,
           anexo.storage_path,
           anexo.nome_original,
           anexo.tamanho_bytes::text AS tamanho_bytes,
           anexo.sha256,
           anexo.enviado_em
         FROM public.anexos_solicitacao AS anexo
         JOIN public.solicitacoes AS solicitacao
           ON solicitacao.id_solicitacao = anexo.id_solicitacao
         JOIN public.usuarios AS usuario
           ON usuario.id_usuario = anexo.enviado_por
         WHERE anexo.id_solicitacao = $1
           AND anexo.public_id = $2::uuid
         FOR UPDATE OF anexo`,
        [solicitacao.id_solicitacao, anexoUuid],
      );
      const row = selected.rows[0];
      if (!row) {
        await client.query("COMMIT");
        return null;
      }
      await client.query(
        "DELETE FROM public.anexos_solicitacao WHERE public_id = $1::uuid",
        [anexoUuid],
      );
      await client.query("COMMIT");
      return mapAnexo(row);
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Falha ao reverter a remoção de documento da solicitação.",
          rollbackError,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
