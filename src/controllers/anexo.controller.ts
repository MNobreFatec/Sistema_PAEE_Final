import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type { AnexoServicePort } from "../services/anexo.service.js";

type AnexoHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

function getParam(
  request: Parameters<AnexoHandler>[0],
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

export function createAnexoController(service: AnexoServicePort) {
  const upload: AnexoHandler = async (request, response, next) => {
    try {
      const file = request.file;
      if (!file) {
        throw new ApiError(
          400,
          "ARQUIVO_AUSENTE",
          "Envie um arquivo na parte `arquivo`.",
        );
      }

      const anexo = await service.upload(
        getParam(request, "id"),
        response.locals.authenticatedUser,
        {
          buffer: file.buffer,
          originalname: file.originalname,
          mimetype: file.mimetype,
        },
      );
      response.status(201).json({
        id: anexo.id,
        nome: anexo.nomeOriginal,
        content_type: anexo.contentType,
        tamanho_bytes: Number(anexo.tamanhoBytes),
        enviado_em: anexo.enviadoEm,
      });
    } catch (error) {
      next(error);
    }
  };

  const download: AnexoHandler = async (request, response, next) => {
    try {
      const download = await service.download(
        getParam(request, "id"),
        getParam(request, "anexoId"),
        response.locals.authenticatedUser,
      );

      response.attachment(download.filename);
      response.set({
        "Content-Type": download.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.status(200).send(download.file);
    } catch (error) {
      next(error);
    }
  };

  return { upload, download };
}
