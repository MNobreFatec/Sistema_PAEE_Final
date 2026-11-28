import type { RequestHandler } from "express";
import { ApiError } from "../errors/ApiError.js";

export const notFound: RequestHandler = (_request, _response, next) => {
  next(
    new ApiError(
      404,
      "ROTA_NAO_ENCONTRADA",
      "Rota não encontrada.",
    ),
  );
};
