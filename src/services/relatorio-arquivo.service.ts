import { createHash, randomUUID } from "node:crypto";
import { ApiError } from "../errors/ApiError.js";
import type {
  AnexoRelatorio,
  AnexoRelatorioPersistido,
  RelatorioHistoricoArquivo,
} from "../models/AnexoRelatorio.js";
import type { RelatorioAtor } from "./relatorio.service.js";
import type {
  RelatorioStore,
  SaveSignatureFileResult,
} from "../repositories/relatorio.repository.js";
import type { PrivateObjectStorage } from "../storage/privateObjectStorage.js";
import {
  sanitizePdfFilename,
  validatePdf,
  type PdfUploadFile,
} from "./pdfDocument.js";

export interface RelatorioArquivoDownload {
  file: Buffer;
  filename: string;
  contentType: "application/pdf";
}

export interface RelatorioArquivoServicePort {
  upload(
    actor: RelatorioAtor,
    reportId: string,
    file: PdfUploadFile,
  ): Promise<AnexoRelatorio>;
  metadata(
    actor: RelatorioAtor,
    reportId: string,
  ): Promise<AnexoRelatorio | null>;
  download(
    actor: RelatorioAtor,
    reportId: string,
  ): Promise<RelatorioArquivoDownload>;
  studentHistory(
    actor: RelatorioAtor,
    studentId: string,
  ): Promise<RelatorioHistoricoArquivo[]>;
}

function toPublicAttachment(
  anexo: AnexoRelatorioPersistido,
): AnexoRelatorio {
  return {
    nomeOriginal: anexo.nomeOriginal,
    tamanhoBytes: anexo.tamanhoBytes,
    enviadoEm: anexo.enviadoEm,
    etapa: anexo.etapa,
  };
}

function removePreviousObject(
  storage: PrivateObjectStorage,
  bucket: string,
  saved: SaveSignatureFileResult,
): Promise<void> {
  const previous = saved.objetoAnterior;
  if (!previous) return Promise.resolve();
  if (previous.storageBucket !== bucket) {
    console.error(
      "O PDF anterior do relatório usa um bucket inesperado e requer reconciliação.",
    );
    return Promise.resolve();
  }
  return storage.remove(previous.storagePath).catch((error: unknown) => {
    console.error(
      "Falha ao remover o PDF anterior após substituir o anexo do relatório.",
      error,
    );
  });
}

export class RelatorioArquivoService implements RelatorioArquivoServicePort {
  constructor(
    private readonly storage: PrivateObjectStorage,
    private readonly repository: Pick<
      RelatorioStore,
      | "saveSignatureFile"
      | "findSignatureFile"
      | "listStudentReportHistory"
    >,
    private readonly storageBucket: string,
  ) {}

  async upload(
    actor: RelatorioAtor,
    reportId: string,
    file: PdfUploadFile,
  ): Promise<AnexoRelatorio> {
    if (actor.perfil !== "COORDENADOR" && actor.perfil !== "ASSISTENTE") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }
    validatePdf(file);
    const storagePath = `relatorios/${randomUUID()}.pdf`;
    const nomeOriginal = sanitizePdfFilename(file.originalname);
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");

    await this.storage.put(storagePath, file.buffer, {
      contentType: "application/pdf",
    });

    let saved: SaveSignatureFileResult;
    try {
      saved = await this.repository.saveSignatureFile(
        actor.id,
        actor.perfil,
        reportId,
        {
          storageBucket: this.storageBucket,
          storagePath,
          nomeOriginal,
          tamanhoBytes: file.buffer.length,
          sha256,
        },
      );
    } catch (error) {
      try {
        await this.storage.remove(storagePath);
      } catch (cleanupError) {
        console.error(
          "Falha ao remover o PDF do relatório após falha ao salvar metadados.",
          cleanupError,
        );
      }
      throw error;
    }

    await removePreviousObject(this.storage, this.storageBucket, saved);
    return toPublicAttachment(saved.anexo);
  }

  async metadata(
    actor: RelatorioAtor,
    reportId: string,
  ): Promise<AnexoRelatorio | null> {
    if (actor.perfil !== "COORDENADOR" && actor.perfil !== "ASSISTENTE") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }
    const anexo = await this.repository.findSignatureFile(
      actor.id,
      actor.perfil,
      reportId,
    );
    return anexo ? toPublicAttachment(anexo) : null;
  }

  async download(
    actor: RelatorioAtor,
    reportId: string,
  ): Promise<RelatorioArquivoDownload> {
    if (actor.perfil !== "COORDENADOR" && actor.perfil !== "ASSISTENTE") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }
    const anexo = await this.repository.findSignatureFile(
      actor.id,
      actor.perfil,
      reportId,
    );
    if (!anexo) {
      throw new ApiError(
        404,
        "ANEXO_NAO_ENCONTRADO",
        "Este relatório ainda não possui PDF anexado.",
      );
    }
    if (anexo.storageBucket !== this.storageBucket) {
      throw new ApiError(
        500,
        "ANEXO_INCONSISTENTE",
        "Os metadados do PDF não correspondem ao armazenamento configurado.",
      );
    }

    return {
      file: await this.storage.get(anexo.storagePath),
      filename: sanitizePdfFilename(anexo.nomeOriginal),
      contentType: "application/pdf",
    };
  }

  studentHistory(
    actor: RelatorioAtor,
    studentId: string,
  ): Promise<RelatorioHistoricoArquivo[]> {
    if (actor.perfil !== "COORDENADOR") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }
    return this.repository.listStudentReportHistory(actor.id, studentId);
  }
}
