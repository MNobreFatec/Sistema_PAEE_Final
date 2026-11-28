import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import {
  alterarStatusSolicitacaoSchema,
  classificarSolicitacaoSchema,
  criarSolicitacaoSchema,
} from "../schemas/solicitacao.schema.js";
import type { SolicitacaoService } from "../services/solicitacao.service.js";

type SolicitacaoHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

type SolicitacaoControllerService = Pick<
  SolicitacaoService,
  | "criar"
  | "listar"
  | "obter"
  | "listarHistorico"
  | "alterarStatus"
  | "classificar"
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

function getParam(
  request: Parameters<SolicitacaoHandler>[0],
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

function toSolicitacaoListaDto(item: Awaited<ReturnType<SolicitacaoService["listar"]>>[number]) {
  return {
    id: item.id,
    tipo: "SOLICITACAO_PAEE" as const,
    aluno_id: item.alunoId,
    aluno_nome: item.alunoNome,
    matricula: item.matricula,
    categoria_funcional: item.categoriaFuncional,
    motivo: item.motivo,
    status: item.status,
    criado_em: item.criadoEm,
    atualizado_em: item.atualizadoEm,
  };
}

export function createSolicitacaoController(
  service: SolicitacaoControllerService,
) {
  const criar: SolicitacaoHandler = async (request, response, next) => {
    try {
      const input = criarSolicitacaoSchema.safeParse(request.body);
      if (!input.success) {
        throw validationError(input.error);
      }

      const user = response.locals.authenticatedUser;
      const created = await service.criar(user.id, input.data);
      response.status(201).json({
        id: created.id,
        tipo: "SOLICITACAO_PAEE",
        formulario_id: created.formularioId,
        status: created.status,
        criado_em: created.criadoEm,
      });
    } catch (error) {
      next(error);
    }
  };

  const listar: SolicitacaoHandler = async (_request, response, next) => {
    try {
      const solicitacoes = await service.listar(
        response.locals.authenticatedUser,
      );
      response.status(200).json(solicitacoes.map(toSolicitacaoListaDto));
    } catch (error) {
      next(error);
    }
  };

  const obter: SolicitacaoHandler = async (request, response, next) => {
    try {
      const solicitacao = await service.obter(
        getParam(request, "id"),
        response.locals.authenticatedUser,
      );
      response.status(200).json({
        ...toSolicitacaoListaDto(solicitacao),
        formulario_id: solicitacao.formularioId,
        documentos_editaveis: solicitacao.documentosEditaveis,
      });
    } catch (error) {
      next(error);
    }
  };

  const listarHistorico: SolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const history = await service.listarHistorico(
        getParam(request, "alunoId"),
        response.locals.authenticatedUser,
      );
      response.status(200).json(history.map(toSolicitacaoListaDto));
    } catch (error) {
      next(error);
    }
  };

  const alterarStatus: SolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const input = alterarStatusSolicitacaoSchema.safeParse(request.body);
      if (!input.success) {
        throw validationError(input.error);
      }

      const updated = await service.alterarStatus(
        getParam(request, "id"),
        input.data.status,
        response.locals.authenticatedUser,
      );
      response.status(200).json({
        id: updated.id,
        status: updated.status,
        atualizado_em: updated.atualizadoEm,
      });
    } catch (error) {
      next(error);
    }
  };

  const classificar: SolicitacaoHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const input = classificarSolicitacaoSchema.safeParse(request.body);
      if (!input.success) {
        throw validationError(input.error);
      }

      const updated = await service.classificar(
        getParam(request, "id"),
        input.data,
        response.locals.authenticatedUser,
      );
      response.status(200).json({
        id: updated.id,
        deficiencia: updated.deficiencia,
        categoria_deficiencia: updated.categoriaDeficiencia,
      });
    } catch (error) {
      next(error);
    }
  };

  return { criar, listar, obter, listarHistorico, alterarStatus, classificar };
}
