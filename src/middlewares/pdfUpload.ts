import type { RequestHandler } from "express";
import multer from "multer";
import { ApiError } from "../errors/ApiError.js";
import { MAX_PDF_BYTES, MAX_PDF_FILES } from "../services/pdfDocument.js";

const receiveSinglePdf = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
    fields: 0,
    parts: 1,
  },
}).single("arquivo");

const receiveMultiplePdfs = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: MAX_PDF_FILES,
    fields: 0,
    parts: MAX_PDF_FILES,
  },
}).array("arquivos", MAX_PDF_FILES);

export const receivePdf: RequestHandler = (request, response, next) => {
  receiveSinglePdf(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(
          new ApiError(
            413,
            "ARQUIVO_ACIMA_DO_LIMITE",
            "O PDF deve ter no máximo 10 MiB.",
          ),
        );
        return;
      }

      next(new ApiError(400, "MULTIPART_INVALIDO", "O upload é inválido."));
      return;
    }

    if (error instanceof Error && error.message === "Unexpected end of form") {
      next(
        new ApiError(400, "MULTIPART_INVALIDO", "O upload está incompleto."),
      );
      return;
    }

    next(error);
  });
};

export const receivePdfs: RequestHandler = (request, response, next) => {
  receiveMultiplePdfs(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(
          new ApiError(
            413,
            "ARQUIVO_ACIMA_DO_LIMITE",
            "Cada PDF deve ter no máximo 10 MiB.",
          ),
        );
        return;
      }

      next(new ApiError(400, "MULTIPART_INVALIDO", "O upload é inválido."));
      return;
    }

    if (error instanceof Error && error.message === "Unexpected end of form") {
      next(
        new ApiError(400, "MULTIPART_INVALIDO", "O upload está incompleto."),
      );
      return;
    }

    next(error);
  });
};
