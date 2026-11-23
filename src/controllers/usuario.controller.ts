import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import {
  atualizarUsuarioSchema,
  criarUsuarioSchema,
  trocarSenhaInicialSchema,
} from "../schemas/usuario.schema.js";
import type { UsuarioService } from "../services/usuario.service.js";
import type { ZodError } from "zod";

type UserHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

type UserControllerService = Pick<
  UsuarioService,
  | "getMe"
  | "getProfile"
  | "listUsers"
  | "createUser"
  | "updateUser"
  | "setUserActive"
  | "changeInitialPassword"
>;

function validationError(error: ZodError): ApiError {
  return new ApiError(
    400,
    "VALIDACAO_ERRO",
    "Os dados informados são inválidos.",
    error.issues.map((issue) => ({
      campo: issue.path.map(String).join(".") || "body",
      mensagem: issue.message,
    })),
  );
}

function getUserId(request: Parameters<UserHandler>[0]): string {
  const id = request.params.id;
  if (typeof id !== "string" || id.length === 0) {
    throw new ApiError(
      400,
      "IDENTIFICADOR_INVALIDO",
      "O identificador do usuário é inválido.",
    );
  }

  return id;
}

export function createUsuarioController(users: UserControllerService) {
  const me: UserHandler = async (_request, response, next) => {
    try {
      response.status(200).json(
        await users.getMe(response.locals.authenticatedUser.id),
      );
    } catch (error) {
      next(error);
    }
  };

  const profileMe: UserHandler = async (_request, response, next) => {
    try {
      response.status(200).json(
        await users.getProfile(response.locals.authenticatedUser.id),
      );
    } catch (error) {
      next(error);
    }
  };

  const changeInitialPassword: UserHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const parsed = trocarSenhaInicialSchema.safeParse(request.body);
      if (!parsed.success) {
        throw validationError(parsed.error);
      }

      await users.changeInitialPassword(
        response.locals.authenticatedUser.id,
        parsed.data,
      );
      response.status(200).json({
        mensagem: "Senha inicial alterada.",
        troca_senha_obrigatoria: false,
      });
    } catch (error) {
      next(error);
    }
  };

  const list: UserHandler = async (_request, response, next) => {
    try {
      response.status(200).json(await users.listUsers());
    } catch (error) {
      next(error);
    }
  };

  const create: UserHandler = async (request, response, next) => {
    try {
      const parsed = criarUsuarioSchema.safeParse(request.body);
      if (!parsed.success) {
        throw validationError(parsed.error);
      }

      const user = await users.createUser(
        parsed.data,
        response.locals.authenticatedUser,
      );
      response.status(201).json(user);
    } catch (error) {
      next(error);
    }
  };

  const update: UserHandler = async (request, response, next) => {
    try {
      const parsed = atualizarUsuarioSchema.safeParse(request.body);
      if (!parsed.success) {
        throw validationError(parsed.error);
      }

      const user = await users.updateUser(
        getUserId(request),
        parsed.data,
        response.locals.authenticatedUser,
      );
      response.status(200).json(user);
    } catch (error) {
      next(error);
    }
  };

  const setActive =
    (active: boolean): UserHandler =>
    async (request, response, next) => {
      try {
        const user = await users.setUserActive(
          getUserId(request),
          active,
          response.locals.authenticatedUser,
        );
        response.status(200).json(user);
      } catch (error) {
        next(error);
      }
    };

  return {
    me,
    profileMe,
    changeInitialPassword,
    list,
    create,
    update,
    deactivate: setActive(false),
    reactivate: setActive(true),
  };
}
