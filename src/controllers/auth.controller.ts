import type { RequestHandler } from "express";
import { ApiError } from "../errors/ApiError.js";
import { loginSchema } from "../schemas/auth.schema.js";
import type { AuthService } from "../services/auth.service.js";

export function createLoginController(
  auth: Pick<AuthService, "login">,
): RequestHandler {
  return async (request, response, next) => {
    try {
      const parsedInput = loginSchema.safeParse(request.body);
      if (!parsedInput.success) {
        throw new ApiError(
          400,
          "VALIDACAO_ERRO",
          "Dados de login inválidos.",
          parsedInput.error.issues.map((issue) => ({
            campo: issue.path.map(String).join(".") || "body",
            mensagem: issue.message,
          })),
        );
      }

      const result = await auth.login(
        parsedInput.data.email,
        parsedInput.data.senha,
      );
      response.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
