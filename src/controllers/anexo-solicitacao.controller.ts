import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type {
  SolicitacaoAnexoServicePort,
} from "../services/solicitacao-anexo.service.js";

type AnexoSolicitacaoHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

function getParam(
  request: Parameters<AnexoSolicitacaoHandler>[0],
  name: string,
): string {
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

function toDto(anexo: {
  id: string;
  nomeOriginal: string;
  contentType: string;
  tamanhoBytes: string;
  enviadoEm: string;
}) {
  return {
    id: anexo.id,
    nome: anexo.nomeOriginal,
    content_type: anexo.contentType,
    tamanho_bytes: Number(anexo.tamanhoBytes),
    enviado_em: anexo.enviadoEm,
  };
}

export function createAnexoSolicitacaoController(
  service: SolicitacaoAnexoServicePort,
) {
  const listar: AnexoSolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const attachments = await service.listar(
        getParam(request, "id"),
        response.locals.authenticatedUser,
      );
      response.status(200).json(attachments.map(toDto));
    } catch (error) {
      next(error);
    }
  };

  const enviar: AnexoSolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const files = Array.isArray(request.files) ? request.files : [];
      if (files.length === 0) {
        throw new ApiError(
          400,
          "ARQUIVO_AUSENTE",
          "Selecione ao menos um PDF para enviar.",
        );
      }

      const saved = await service.enviar(
        getParam(request, "id"),
        response.locals.authenticatedUser,
        files.map((file) => ({
          buffer: file.buffer,
          originalname: file.originalname,
          mimetype: file.mimetype,
        })),
      );
      response.status(201).json(saved.map(toDto));
    } catch (error) {
      next(error);
    }
  };

  const baixar: AnexoSolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const file = await service.baixar(
        getParam(request, "id"),
        getParam(request, "anexoId"),
        response.locals.authenticatedUser,
      );
      response.attachment(file.filename);
      const disposition = response.getHeader("Content-Disposition");
      if (typeof disposition !== "string") {
        throw new Error("Cabeçalho de download não foi gerado.");
      }
      response.set({
        "Content-Disposition": disposition.replace(/^attachment\b/i, "inline"),
        "Content-Type": file.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.status(200).send(file.file);
    } catch (error) {
      next(error);
    }
  };

  const remover: AnexoSolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      await service.remover(
        getParam(request, "id"),
        getParam(request, "anexoId"),
        response.locals.authenticatedUser,
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  };

  return { listar, enviar, baixar, remover };
}
