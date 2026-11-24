import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type {
  AnexoFormulario,
} from "../models/Anexo.js";
import type { FormularioDetalhe, SecaoFormulario } from "../models/Formulario.js";
import { assinarFormularioSchema } from "../schemas/assinatura.schema.js";
import { conteudoSecaoFormularioSchema } from "../schemas/formulario.schema.js";
import type { FormularioServicePort } from "../services/formulario.service.js";

type FormularioHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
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

function getParam(request: Parameters<FormularioHandler>[0], name: string) {
  const value = request.params[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(
      400,
      "IDENTIFICADOR_INVALIDO",
      "O identificador informado é inválido.",
    );
  }

  return value;
}

function toSectionDto(section: SecaoFormulario) {
  return {
    nome: section.nome,
    conteudo: section.conteudo,
    atualizado_em: section.atualizadoEm,
  };
}

function toAttachmentDto(anexo: AnexoFormulario) {
  const size = Number(anexo.tamanhoBytes);
  if (!Number.isSafeInteger(size) || size < 1 || size > 10 * 1024 * 1024) {
    throw new Error("Tamanho de anexo de formulário inválido no banco.");
  }

  return {
    id: anexo.id,
    nome: anexo.nomeOriginal,
    content_type: anexo.contentType,
    tamanho_bytes: size,
    enviado_em: anexo.enviadoEm,
  };
}

function toFormularioDto(formulario: FormularioDetalhe) {
  return {
    id: formulario.id,
    solicitacao_id: formulario.solicitacaoId,
    status: formulario.status,
    secoes: formulario.secoes.map(toSectionDto),
    assinaturas: formulario.assinaturas.map((assinatura) => ({
      id: assinatura.id,
      usuario_id: assinatura.usuarioId,
      papel: assinatura.papel,
      assinado_em: assinatura.assinadoEm,
    })),
    anexo: formulario.anexo ? toAttachmentDto(formulario.anexo) : null,
  };
}

export function createFormularioController(
  service: FormularioServicePort,
) {
  const listar: FormularioHandler = async (_request, response, next) => {
    try {
      const formularios = await service.listar(
        response.locals.authenticatedUser,
      );
      response.status(200).json(
        formularios.map((formulario) => ({
          id: formulario.id,
          solicitacao_id: formulario.solicitacaoId,
          status: formulario.status,
          criado_em: formulario.criadoEm,
          atualizado_em: formulario.atualizadoEm,
        })),
      );
    } catch (error) {
      next(error);
    }
  };

  const obter: FormularioHandler = async (request, response, next) => {
    try {
      const formulario = await service.obter(
        getParam(request, "id"),
        response.locals.authenticatedUser,
      );
      response.status(200).json(toFormularioDto(formulario));
    } catch (error) {
      next(error);
    }
  };

  const listarSecoes: FormularioHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const sections = await service.listarSecoes(
        getParam(request, "id"),
        response.locals.authenticatedUser,
      );
      response.status(200).json(sections.map(toSectionDto));
    } catch (error) {
      next(error);
    }
  };

  const assinar: FormularioHandler = async (request, response, next) => {
    try {
      const input = assinarFormularioSchema.safeParse(request.body ?? {});
      if (!input.success) {
        throw validationError(input.error);
      }

      const assinatura = await service.assinar(
        getParam(request, "id"),
        response.locals.authenticatedUser,
      );
      response.status(201).json({
        id: assinatura.id,
        papel: assinatura.papel,
        assinado_em: assinatura.assinadoEm,
      });
    } catch (error) {
      next(error);
    }
  };

  const aprovar: FormularioHandler = async (request, response, next) => {
    try {
      const input = assinarFormularioSchema.safeParse(request.body ?? {});
      if (!input.success) {
        throw validationError(input.error);
      }

      const formulario = await service.aprovar(
        getParam(request, "id"),
        response.locals.authenticatedUser,
      );
      response.status(200).json(toFormularioDto(formulario));
    } catch (error) {
      next(error);
    }
  };

  const salvarSecao: FormularioHandler = async (request, response, next) => {
    try {
      const input = conteudoSecaoFormularioSchema.safeParse(request.body);
      if (!input.success) {
        throw validationError(input.error);
      }

      const section = await service.salvarSecao(
        getParam(request, "id"),
        getParam(request, "secao"),
        input.data.conteudo,
        response.locals.authenticatedUser,
      );
      response.status(200).json(toSectionDto(section));
    } catch (error) {
      next(error);
    }
  };

  return { listar, obter, listarSecoes, assinar, aprovar, salvarSecao };
}
