import { createHash, randomUUID } from "node:crypto";
import { ApiError } from "../errors/ApiError.js";
import type {
  AnexoFormulario,
  AnexoFormularioPersistido,
} from "../models/Anexo.js";
import type { FormularioDetalhe } from "../models/Formulario.js";
import type { FormularioAtor, FormularioServicePort } from "./formulario.service.js";
import type {
  AnexoStore,
  SaveAnexoMetadataResult,
} from "../repositories/anexo.repository.js";
import type { PrivateObjectStorage } from "../storage/privateObjectStorage.js";
import {
  MAX_PDF_BYTES,
  sanitizePdfFilename,
  validatePdf,
} from "./pdfDocument.js";

export interface AnexoUploadFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

export interface AnexoDownload {
  file: Buffer;
  filename: string;
  contentType: "application/pdf";
}

export interface AnexoServicePort {
  upload(
    formularioId: string,
    actor: FormularioAtor,
    file: AnexoUploadFile,
  ): Promise<AnexoFormulario>;
  download(
    formularioId: string,
    anexoId: string,
    actor: FormularioAtor,
  ): Promise<AnexoDownload>;
}

function toPublicAnexo(anexo: AnexoFormularioPersistido): AnexoFormulario {
  return {
    id: anexo.id,
    nomeOriginal: anexo.nomeOriginal,
    contentType: anexo.contentType,
    tamanhoBytes: anexo.tamanhoBytes,
    enviadoEm: anexo.enviadoEm,
  };
}

function assertCanUpload(
  form: FormularioDetalhe,
  actor: FormularioAtor,
): asserts actor is FormularioAtor & { perfil: "COORDENADOR" | "ASSISTENTE" } {
  if (actor.perfil !== "COORDENADOR" && actor.perfil !== "ASSISTENTE") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
  const latestSignature = form.assinaturas.at(-1);
  const canUploadBeforeSignatures =
    (form.status === "RASCUNHO" || form.status === "EM_PREENCHIMENTO") &&
    form.assinaturas.length === 0;
  const canReplaceAfterOwnSignature =
    form.status === "AGUARDANDO_ASSINATURAS" &&
    latestSignature?.usuarioId === actor.id &&
    latestSignature.papel === actor.perfil;
  if (!canUploadBeforeSignatures && !canReplaceAfterOwnSignature) {
    throw new ApiError(
      409,
      "FORMULARIO_BLOQUEADO",
      "Somente o último perfil que assinou pode substituir o PDF enquanto as assinaturas estão em andamento.",
    );
  }
}

export class AnexoService implements AnexoServicePort {
  constructor(
    private readonly storage: PrivateObjectStorage,
    private readonly repository: AnexoStore,
    private readonly formularios: Pick<FormularioServicePort, "obter">,
    private readonly storageBucket: string,
  ) {}

  async upload(
    formularioId: string,
    actor: FormularioAtor,
    file: AnexoUploadFile,
  ): Promise<AnexoFormulario> {
    const form = await this.formularios.obter(formularioId, actor);
    assertCanUpload(form, actor);
    const perfil = actor.perfil;

    validatePdf(file);

    const storagePath = `${form.id}/${randomUUID()}.pdf`;
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const nomeOriginal = sanitizePdfFilename(file.originalname);

    await this.storage.put(storagePath, file.buffer, {
      contentType: "application/pdf",
    });

    let saved: SaveAnexoMetadataResult;
    try {
      saved = await this.repository.saveMetadata({
        formularioId: form.id,
        actorId: actor.id,
        perfil,
        storageBucket: this.storageBucket,
        storagePath,
        nomeOriginal,
        contentType: "application/pdf",
        tamanhoBytes: file.buffer.length,
        sha256,
      });
    } catch (error) {
      try {
        await this.storage.remove(storagePath);
      } catch (cleanupError) {
        console.error(
          "Falha ao remover objeto após falha ao salvar metadados do anexo.",
          cleanupError,
        );
      }
      throw error;
    }

    await this.removePreviousObject(saved);
    return toPublicAnexo(saved.anexo);
  }

  async download(
    formularioId: string,
    anexoId: string,
    actor: FormularioAtor,
  ): Promise<AnexoDownload> {
    await this.formularios.obter(formularioId, actor);
    const anexo = await this.repository.findByIdAndForm(anexoId, formularioId);
    if (!anexo) {
      throw new ApiError(
        404,
        "ANEXO_NAO_ENCONTRADO",
        "Anexo não encontrado.",
      );
    }
    if (anexo.storageBucket !== this.storageBucket) {
      throw new ApiError(
        500,
        "ANEXO_INCONSISTENTE",
        "Os metadados do anexo não correspondem ao armazenamento configurado.",
      );
    }

    return {
      file: await this.storage.get(anexo.storagePath),
      filename: sanitizePdfFilename(anexo.nomeOriginal),
      contentType: "application/pdf",
    };
  }

  private async removePreviousObject(
    saved: SaveAnexoMetadataResult,
  ): Promise<void> {
    const previous = saved.objetoAnterior;
    if (!previous) {
      return;
    }
    if (previous.storageBucket !== this.storageBucket) {
      console.error(
        "O objeto anterior do anexo usa um bucket inesperado e requer reconciliação.",
      );
      return;
    }

    try {
      await this.storage.remove(previous.storagePath);
    } catch (cleanupError) {
      console.error(
        "Falha ao remover o objeto anterior após substituir o anexo.",
        cleanupError,
      );
    }
  }
}
