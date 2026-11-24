import { createHash, randomUUID } from "node:crypto";
import { ApiError } from "../errors/ApiError.js";
import type {
  AnexoFormulario,
  AnexoFormularioPersistido,
} from "../models/Anexo.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { FormularioAtor, FormularioServicePort } from "./formulario.service.js";
import type {
  AnexoStore,
  SaveAnexoMetadataResult,
} from "../repositories/anexo.repository.js";
import type { PrivateObjectStorage } from "../storage/privateObjectStorage.js";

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

const maxPdfBytes = 10 * 1024 * 1024;
const pdfMagic = Buffer.from("%PDF-");

function arquivoInvalido(message: string): ApiError {
  return new ApiError(400, "ARQUIVO_INVALIDO", message);
}

function sanitizeDisplayFilename(filename: string): string {
  const safeName = filename
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.pdf$/i, "");
  const basename = Array.from(safeName).slice(0, 176).join("") || "documento";
  return `${basename}.pdf`;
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
  status: string,
  signatureCount: number,
  perfil: PerfilPaee,
): asserts perfil is "COORDENADOR" | "ASSISTENTE" {
  if (perfil !== "COORDENADOR" && perfil !== "ASSISTENTE") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
  if (
    (status !== "RASCUNHO" && status !== "EM_PREENCHIMENTO") ||
    signatureCount > 0
  ) {
    throw new ApiError(
      409,
      "FORMULARIO_BLOQUEADO",
      "O anexo não pode ser enviado ou substituído após uma assinatura.",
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
    const perfil = actor.perfil;
    assertCanUpload(form.status, form.assinaturas.length, perfil);

    if (file.buffer.length === 0 || file.buffer.length > maxPdfBytes) {
      throw arquivoInvalido("O PDF deve ter entre 1 byte e 10 MiB.");
    }
    if (
      file.mimetype !== "application/pdf" ||
      file.buffer.length < pdfMagic.length ||
      !file.buffer.subarray(0, pdfMagic.length).equals(pdfMagic)
    ) {
      throw arquivoInvalido("Envie um arquivo PDF válido.");
    }

    const storagePath = `${form.id}/${randomUUID()}.pdf`;
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const nomeOriginal = sanitizeDisplayFilename(file.originalname);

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
      filename: sanitizeDisplayFilename(anexo.nomeOriginal),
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
