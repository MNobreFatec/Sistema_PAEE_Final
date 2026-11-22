import type { ErrorRequestHandler } from "express";
import { ApiError } from "../errors/ApiError.js";

function isMalformedJsonError(
  error: unknown,
): error is Error & { type: "entity.parse.failed" } {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  );
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    response.status(error.statusCode).json({
      erro: {
        codigo: error.code,
        mensagem: error.message,
        ...(error.details ? { detalhes: error.details } : {}),
      },
    });
    return;
  }

  if (isMalformedJsonError(error)) {
    response.status(400).json({
      erro: {
        codigo: "JSON_INVALIDO",
        mensagem: "O corpo da requisição não contém JSON válido.",
      },
    });
    return;
  }

  console.error("Erro não tratado na API:", error);
  response.status(500).json({
    erro: {
      codigo: "ERRO_INTERNO",
      mensagem: "Não foi possível concluir a solicitação.",
    },
  });
};
