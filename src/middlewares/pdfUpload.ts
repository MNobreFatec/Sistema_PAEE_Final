import type { RequestHandler } from "express";
import multer from "multer";
import { ApiError } from "../errors/ApiError.js";

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

const receiveSinglePdf = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
    fields: 0,
    parts: 1,
  },
}).single("arquivo");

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
