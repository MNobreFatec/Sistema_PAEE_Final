import { createHash, randomUUID } from "node:crypto";
import { ApiError } from "../errors/ApiError.js";
import type {
  AnexoSolicitacao,
  AnexoSolicitacaoPersistido,
} from "../models/AnexoSolicitacao.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type {
  AnexoSolicitacaoStore,
  NovoAnexoSolicitacao,
} from "../repositories/anexo-solicitacao.repository.js";
import type { PrivateObjectStorage } from "../storage/privateObjectStorage.js";
import type { SolicitacaoService } from "./solicitacao.service.js";
import {
  MAX_PDF_FILES,
  sanitizePdfFilename,
  validatePdf,
  type PdfUploadFile,
} from "./pdfDocument.js";

export interface SolicitacaoAnexoAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface SolicitacaoAnexoDownload {
  file: Buffer;
  filename: string;
  contentType: "application/pdf";
}

export interface SolicitacaoAnexoServicePort {
  listar(
    solicitacaoId: string,
    ator: SolicitacaoAnexoAtor,
  ): Promise<AnexoSolicitacao[]>;
  enviar(
    solicitacaoId: string,
    ator: SolicitacaoAnexoAtor,
    files: PdfUploadFile[],
  ): Promise<AnexoSolicitacao[]>;
  baixar(
    solicitacaoId: string,
    anexoId: string,
    ator: SolicitacaoAnexoAtor,
  ): Promise<SolicitacaoAnexoDownload>;
  remover(
    solicitacaoId: string,
    anexoId: string,
    ator: SolicitacaoAnexoAtor,
  ): Promise<void>;
}

function assertRole(
  actor: SolicitacaoAnexoAtor,
  ...allowed: PerfilPaee[]
): void {
  if (!allowed.includes(actor.perfil)) {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

function toPublicAnexo(anexo: AnexoSolicitacaoPersistido): AnexoSolicitacao {
  return {
    id: anexo.id,
    nomeOriginal: anexo.nomeOriginal,
    contentType: anexo.contentType,
    tamanhoBytes: anexo.tamanhoBytes,
    enviadoEm: anexo.enviadoEm,
  };
}

export class SolicitacaoAnexoService implements SolicitacaoAnexoServicePort {
  constructor(
    private readonly storage: PrivateObjectStorage,
    private readonly repository: AnexoSolicitacaoStore,
    private readonly solicitacoes: Pick<SolicitacaoService, "obter">,
    private readonly storageBucket: string,
  ) {}

  async listar(
    solicitacaoId: string,
    ator: SolicitacaoAnexoAtor,
  ): Promise<AnexoSolicitacao[]> {
    assertRole(ator, "ALUNO", "COORDENADOR");
    await this.solicitacoes.obter(solicitacaoId, ator);
    return (await this.repository.listar(solicitacaoId)).map(toPublicAnexo);
  }

  async enviar(
    solicitacaoId: string,
    ator: SolicitacaoAnexoAtor,
    files: PdfUploadFile[],
  ): Promise<AnexoSolicitacao[]> {
    assertRole(ator, "ALUNO");
    if (files.length === 0 || files.length > MAX_PDF_FILES) {
      throw new ApiError(
        400,
        "ARQUIVOS_INVALIDOS",
        `Envie de 1 a ${MAX_PDF_FILES} arquivos PDF por vez.`,
      );
    }

    const request = await this.solicitacoes.obter(solicitacaoId, ator);
    if (!request.documentosEditaveis) {
      throw new ApiError(
        409,
        "COLETA_DOCUMENTAL_ENCERRADA",
        "Os documentos não podem ser alterados após o início do preenchimento.",
      );
    }
    files.forEach(validatePdf);

    const paths: string[] = [];
    const metadata: NovoAnexoSolicitacao[] = [];
    try {
      for (const file of files) {
        const storagePath = `solicitacoes/${randomUUID()}/${randomUUID()}.pdf`;
        paths.push(storagePath);
        await this.storage.put(storagePath, file.buffer, {
          contentType: "application/pdf",
        });
        metadata.push({
          storageBucket: this.storageBucket,
          storagePath,
          nomeOriginal: sanitizePdfFilename(file.originalname),
          tamanhoBytes: file.buffer.length,
          sha256: createHash("sha256").update(file.buffer).digest("hex"),
        });
      }

      const saved = await this.repository.salvarVarios(
        solicitacaoId,
        ator.id,
        metadata,
      );
      return saved.map(toPublicAnexo);
    } catch (error) {
      for (const path of paths) {
        try {
          await this.storage.remove(path);
        } catch (cleanupError) {
          console.error(
            "Falha ao remover objeto após falha ao salvar documentos da solicitação.",
            cleanupError,
          );
        }
      }
      throw error;
    }
  }

  async baixar(
    solicitacaoId: string,
    anexoId: string,
    ator: SolicitacaoAnexoAtor,
  ): Promise<SolicitacaoAnexoDownload> {
    assertRole(ator, "ALUNO", "COORDENADOR");
    await this.solicitacoes.obter(solicitacaoId, ator);
    const anexo = await this.repository.localizar(solicitacaoId, anexoId);
    if (!anexo) {
      throw new ApiError(
        404,
        "ANEXO_NAO_ENCONTRADO",
        "Documento da solicitação não encontrado.",
      );
    }
    if (anexo.storageBucket !== this.storageBucket) {
      throw new ApiError(
        500,
        "ANEXO_INCONSISTENTE",
        "Os metadados do documento não correspondem ao armazenamento configurado.",
      );
    }

    return {
      file: await this.storage.get(anexo.storagePath),
      filename: sanitizePdfFilename(anexo.nomeOriginal),
      contentType: "application/pdf",
    };
  }

  async remover(
    solicitacaoId: string,
    anexoId: string,
    ator: SolicitacaoAnexoAtor,
  ): Promise<void> {
    assertRole(ator, "ALUNO");
    await this.solicitacoes.obter(solicitacaoId, ator);
    const anexo = await this.repository.remover(
      solicitacaoId,
      anexoId,
      ator.id,
    );
    if (!anexo) {
      throw new ApiError(
        404,
        "ANEXO_NAO_ENCONTRADO",
        "Documento da solicitação não encontrado.",
      );
    }
    if (anexo.storageBucket !== this.storageBucket) {
      throw new ApiError(
        500,
        "ANEXO_INCONSISTENTE",
        "Os metadados do documento não correspondem ao armazenamento configurado.",
      );
    }
    try {
      await this.storage.remove(anexo.storagePath);
    } catch (error) {
      console.error(
        "Falha ao remover objeto privado após excluir metadados da solicitação.",
        error,
      );
      throw new ApiError(
        502,
        "FALHA_AO_REMOVER_ARQUIVO",
        "O documento foi desvinculado, mas não foi possível limpar o arquivo privado.",
      );
    }
  }
}
