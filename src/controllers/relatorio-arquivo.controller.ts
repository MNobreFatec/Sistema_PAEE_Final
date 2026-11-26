import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type { RelatorioArquivoServicePort } from "../services/relatorio-arquivo.service.js";

type RelatorioArquivoHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

function getParam(
  request: Parameters<RelatorioArquivoHandler>[0],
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

function toResponse(anexo: {
  nomeOriginal: string;
  tamanhoBytes: string;
  enviadoEm: string;
  etapa: string;
}) {
  return {
    nome: anexo.nomeOriginal,
    tamanho_bytes: Number(anexo.tamanhoBytes),
    enviado_em: anexo.enviadoEm,
    etapa: anexo.etapa,
  };
}

export function createRelatorioArquivoController(
  service: RelatorioArquivoServicePort,
) {
  const upload: RelatorioArquivoHandler = async (request, response, next) => {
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
        response.locals.authenticatedUser,
        getParam(request, "id"),
        {
          buffer: file.buffer,
          originalname: file.originalname,
          mimetype: file.mimetype,
        },
      );
      response.status(201).json(toResponse(anexo));
    } catch (error) {
      next(error);
    }
  };

  const metadata: RelatorioArquivoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const anexo = await service.metadata(
        response.locals.authenticatedUser,
        getParam(request, "id"),
      );
      response.status(200).json({ anexo: anexo ? toResponse(anexo) : null });
    } catch (error) {
      next(error);
    }
  };

  const download: RelatorioArquivoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const file = await service.download(
        response.locals.authenticatedUser,
        getParam(request, "id"),
      );
      response.attachment(file.filename);
      response.set({
        "Content-Type": file.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.status(200).send(file.file);
    } catch (error) {
      next(error);
    }
  };

  const studentHistory: RelatorioArquivoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const reports = await service.studentHistory(
        response.locals.authenticatedUser,
        getParam(request, "alunoId"),
      );
      response.status(200).json(reports.map((report) => ({
        id: report.id,
        titulo: report.titulo,
        data_relatorio: report.dataRelatorio,
        anexo: toResponse(report.anexo),
      })));
    } catch (error) {
      next(error);
    }
  };

  return { upload, metadata, download, studentHistory };
}
