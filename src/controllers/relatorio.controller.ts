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
    data_inicio: relatorio.dataInicio,
    data_fim: relatorio.dataFim,
    materia: relatorio.materia,
    titulo: relatorio.titulo,
    tipo: relatorio.tipo,
    descricao: relatorio.descricao,
    observacao: relatorio.observacao,
    situacao: relatorio.situacao,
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

  const listar: RelatorioHandler = async (_request, response, next) => {
    try {
      const relatorios = await service.listar(
        response.locals.authenticatedUser,
      );
      response.status(200).json(relatorios.map(toResponse));
    } catch (error) {
      next(error);
    }
  };

  return { criar, listar };
}
