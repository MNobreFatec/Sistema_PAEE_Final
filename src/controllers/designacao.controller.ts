import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import { criarDesignacaoSchema } from "../schemas/designacao.schema.js";
import type { DesignacaoServicePort } from "../services/designacao.service.js";

type DesignacaoHandler = RequestHandler<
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

export function createDesignacaoController(
  service: DesignacaoServicePort,
) {
  const criar: DesignacaoHandler = async (request, response, next) => {
    try {
      const input = criarDesignacaoSchema.safeParse(request.body);
      if (!input.success) {
        throw validationError(input.error);
      }

      const created = await service.criar(
        response.locals.authenticatedUser,
        {
          alunoId: input.data.aluno_id,
          assistenteId: input.data.assistente_id,
          dataInicio: input.data.data_inicio,
          ...(input.data.data_fim === undefined
            ? {}
            : { dataFim: input.data.data_fim }),
        },
      );
      response.status(201).json({
        id: created.id,
        aluno_id: created.alunoId,
        assistente_id: created.assistenteId,
        data_inicio: created.dataInicio,
        data_fim: created.dataFim,
        encerrada_em: created.encerradaEm,
        ativa: created.ativa,
        criado_em: created.criadoEm,
      });
    } catch (error) {
      next(error);
    }
  };

  const listar: DesignacaoHandler = async (_request, response, next) => {
    try {
      const items = await service.listar(
        response.locals.authenticatedUser,
      );
      response.status(200).json(
        items.map((item) => ({
          id: item.id,
          aluno_id: item.alunoId,
          aluno_nome: item.alunoNome,
          matricula: item.matricula,
          assistente_id: item.assistenteId,
          assistente_nome: item.assistenteNome,
          data_inicio: item.dataInicio,
          data_fim: item.dataFim,
          encerrada_em: item.encerradaEm,
          ativa: item.ativa,
          criado_em: item.criadoEm,
        })),
      );
    } catch (error) {
      next(error);
    }
  };

  const encerrar: DesignacaoHandler = async (request, response, next) => {
    try {
      const designacaoId = request.params.id;
      const ended = await service.encerrar(
        response.locals.authenticatedUser,
        Array.isArray(designacaoId)
          ? designacaoId[0] ?? ""
          : designacaoId ?? "",
      );
      response.status(200).json({
        id: ended.id,
        aluno_id: ended.alunoId,
        aluno_nome: ended.alunoNome,
        matricula: ended.matricula,
        assistente_id: ended.assistenteId,
        assistente_nome: ended.assistenteNome,
        data_inicio: ended.dataInicio,
        data_fim: ended.dataFim,
        encerrada_em: ended.encerradaEm,
        ativa: ended.ativa,
        criado_em: ended.criadoEm,
      });
    } catch (error) {
      next(error);
    }
  };

  const listarAlunosDesignados: DesignacaoHandler = async (
    _request,
    response,
    next,
  ) => {
    try {
      const items = await service.listarAlunosDesignados(
        response.locals.authenticatedUser,
      );
      response.status(200).json(
        items.map((item) => ({
          id: item.id,
          matricula: item.matricula,
          nome: item.nome,
          categoria_funcional: item.categoriaFuncional,
        })),
      );
    } catch (error) {
      next(error);
    }
  };

  const listarAlunos: DesignacaoHandler = async (_request, response, next) => {
    try {
      const items = await service.listarAlunos(
        response.locals.authenticatedUser,
      );
      response.status(200).json(
        items.map((item) => ({
          id: item.id,
          matricula: item.matricula,
          nome: item.nome,
          categoria_funcional: item.categoriaFuncional,
          ativo: item.ativo,
        })),
      );
    } catch (error) {
      next(error);
    }
  };

  return { criar, listar, encerrar, listarAlunos, listarAlunosDesignados };
}
