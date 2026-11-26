import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type { Relatorio } from "../models/Relatorio.js";
import type { RelatorioServicePort } from "../services/relatorio.service.js";

type RelatorioHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

function toResponse(relatorio: Relatorio) {
  return {
    id: relatorio.id,
    aluno_id: relatorio.alunoId,
    assistente_autor_id: relatorio.assistenteAutorId,
    designacao_id: relatorio.designacaoId,
    categoria_funcional: relatorio.categoriaFuncional,
    data_relatorio: relatorio.dataRelatorio,
    materia: relatorio.materia,
    titulo: relatorio.titulo,
    tipo: relatorio.tipo,
    descricao: relatorio.descricao,
    observacao: relatorio.observacao,
    situacao: relatorio.situacao,
    status_envio: relatorio.statusEnvio,
    enviado_em: relatorio.enviadoEm,
    coordenador_id: relatorio.coordenadorRevisorId,
    coordenador_revisou_em: relatorio.coordenadorRevisouEm,
    parecer_coordenacao: relatorio.parecerCoordenacao,
    assistente_assinou_em: relatorio.assistenteAssinouEm,
    criado_em: relatorio.criadoEm,
    avaliacoes: Object.fromEntries(
      relatorio.avaliacoes.map((avaliacao) => [
        avaliacao.aspectoCodigo,
        {
          nota: avaliacao.nota,
          comentario: avaliacao.comentario,
        },
      ]),
    ),
  };
}

export function createRelatorioController(
  service: RelatorioServicePort,
) {
  const criar: RelatorioHandler = async (request, response, next) => {
    try {
      const relatorio = await service.criar(
        response.locals.authenticatedUser,
        request.body,
      );
      response.status(201).json(toResponse(relatorio));
    } catch (error) {
      next(error);
    }
  };

  const atualizar: RelatorioHandler = async (request, response, next) => {
    try {
      const relatorioId = request.params.id;
      const relatorio = await service.atualizar(
        response.locals.authenticatedUser,
        Array.isArray(relatorioId) ? relatorioId[0] ?? "" : relatorioId ?? "",
        request.body,
      );
      response.status(200).json(toResponse(relatorio));
    } catch (error) {
      next(error);
    }
  };

  const enviar: RelatorioHandler = async (request, response, next) => {
    try {
      const relatorioId = request.params.id;
      const relatorio = await service.enviar(
        response.locals.authenticatedUser,
        Array.isArray(relatorioId) ? relatorioId[0] ?? "" : relatorioId ?? "",
      );
      response.status(200).json(toResponse(relatorio));
    } catch (error) {
      next(error);
    }
  };

  const listar: RelatorioHandler = async (request, response, next) => {
    try {
      const page = await service.listar(
        response.locals.authenticatedUser,
        request.query,
      );
      response.status(200).json({
        items: page.items.map(toResponse),
        next_cursor: page.nextCursor,
      });
    } catch (error) {
      next(error);
    }
  };

  const revisar: RelatorioHandler = async (request, response, next) => {
    try {
      const relatorio = await service.revisar(
        response.locals.authenticatedUser,
        typeof request.params.id === "string" ? request.params.id : "",
        request.body,
      );
      response.status(200).json(toResponse(relatorio));
    } catch (error) {
      next(error);
    }
  };

  const finalizar: RelatorioHandler = async (request, response, next) => {
    try {
      const relatorio = await service.finalizar(
        response.locals.authenticatedUser,
        typeof request.params.id === "string" ? request.params.id : "",
      );
      response.status(200).json(toResponse(relatorio));
    } catch (error) {
      next(error);
    }
  };

  return { criar, atualizar, enviar, revisar, finalizar, listar };
}
