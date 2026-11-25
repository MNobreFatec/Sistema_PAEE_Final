import { ApiError } from "../errors/ApiError.js";

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_FILES = 10;

const pdfMagic = Buffer.from("%PDF-");

export interface PdfUploadFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

export function validatePdf(file: PdfUploadFile): void {
  if (file.buffer.length === 0 || file.buffer.length > MAX_PDF_BYTES) {
    throw new ApiError(
      400,
      "ARQUIVO_INVALIDO",
      "O PDF deve ter entre 1 byte e 10 MiB.",
    );
  }
  if (
    file.mimetype !== "application/pdf" ||
    file.buffer.length < pdfMagic.length ||
    !file.buffer.subarray(0, pdfMagic.length).equals(pdfMagic)
  ) {
    throw new ApiError(400, "ARQUIVO_INVALIDO", "Envie um arquivo PDF válido.");
  }
}

export function sanitizePdfFilename(filename: string): string {
  const safeName = filename
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.pdf$/i, "");
  const basename = Array.from(safeName).slice(0, 176).join("") || "documento";
  return `${basename}.pdf`;
}
