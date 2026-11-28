import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "./authenticate.js";

type AuthenticatedHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

export function requirePasswordChangeComplete(): AuthenticatedHandler {
  return (_request, response, next) => {
    if (response.locals.authenticatedUser.trocaSenhaObrigatoria) {
      next(
        new ApiError(
          403,
          "TROCA_SENHA_OBRIGATORIA",
          "Altere a senha inicial antes de acessar este recurso.",
        ),
      );
      return;
    }

    next();
  };
}

export function requireInitialPasswordChange(): AuthenticatedHandler {
  return (_request, response, next) => {
    if (!response.locals.authenticatedUser.trocaSenhaObrigatoria) {
      next(
        new ApiError(
          409,
          "TROCA_SENHA_NAO_NECESSARIA",
          "A conta não exige troca da senha inicial.",
        ),
      );
      return;
    }

    next();
  };
}
