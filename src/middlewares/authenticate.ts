import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type {
  AuthenticatedUser,
  TokenAuthenticator,
} from "../services/auth.service.js";

export interface AuthLocals {
  authenticatedUser: AuthenticatedUser;
}

export function authenticate(
  auth: TokenAuthenticator,
): RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
> {
  return async (request, response, next) => {
    const authorization = request.get("authorization");
    const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];

    if (!token) {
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

    try {
      response.locals.authenticatedUser =
        await auth.authenticateToken(token);
      next();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        response.setHeader("WWW-Authenticate", "Bearer");
      }
      next(error);
    }
  };
}
