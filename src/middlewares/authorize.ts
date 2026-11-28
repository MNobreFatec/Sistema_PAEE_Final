import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { AuthLocals } from "./authenticate.js";

export function authorize(
  ...allowedProfiles: PerfilPaee[]
): RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
> {
  return (_request, response, next) => {
    const user = response.locals.authenticatedUser;
    if (!user) {
      response.setHeader("WWW-Authenticate", "Bearer");
      next(
        new ApiError(
          401,
          "AUTENTICACAO_NECESSARIA",
          "Autenticação necessária.",
        ),
      );
      return;
    }

    if (!allowedProfiles.includes(user.perfil)) {
      next(new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido."));
      return;
    }

    next();
  };
}
