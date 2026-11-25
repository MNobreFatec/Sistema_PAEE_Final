import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import { ApiError } from "../errors/ApiError.js";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type {
  EstatisticaMensalRelatorio,
  EstatisticaRelatorio,
  EstatisticaRelatorioAluno,
} from "../models/EstatisticaRelatorio.js";
import type { EstatisticaServicePort } from "../services/estatistica.service.js";

type EstatisticaHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

function toMonthlyResponse(statistic: EstatisticaMensalRelatorio) {
  return {
    mes: statistic.mes,
    quantidade_relatorios: statistic.quantidadeRelatorios,
    media: statistic.media,
    medias_aspectos: statistic.mediasAspectos,
  };
}

function toGeneralResponse(statistics: EstatisticaRelatorio) {
  return {
    materias: statistics.materias,
    estatisticas_mensais: statistics.estatisticasMensais.map(
      toMonthlyResponse,
    ),
  };
}

function toStudentResponse(statistics: EstatisticaRelatorioAluno) {
  return {
    aluno: {
      id: statistics.aluno.id,
      matricula: statistics.aluno.matricula,
      nome: statistics.aluno.nome,
      categoria_funcional: statistics.aluno.categoriaFuncional,
    },
    materias: statistics.materias,
    aspectos: statistics.aspectos,
    estatisticas_mensais: statistics.estatisticasMensais.map(
      toMonthlyResponse,
    ),
  };
}

export function createEstatisticaController(
  service: EstatisticaServicePort,
) {
  const consultarGeral: EstatisticaHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const statistics = await service.consultarGeral(
        response.locals.authenticatedUser,
        request.query,
      );
      response.status(200).json(toGeneralResponse(statistics));
    } catch (error) {
      next(error);
    }
  };

  const consultarAluno: EstatisticaHandler = async (
    request,
    response,
    next,
  ) => {
    try {
      const alunoId = request.params.alunoId;
      if (typeof alunoId !== "string") {
        throw new ApiError(
          404,
          "ALUNO_NAO_ENCONTRADO",
          "Aluno não encontrado.",
        );
      }

      const statistics = await service.consultarAluno(
        response.locals.authenticatedUser,
        alunoId,
        request.query,
      );
      response.status(200).json(toStudentResponse(statistics));
    } catch (error) {
      next(error);
    }
  };

  return { consultarGeral, consultarAluno };
}
