import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type {
  EstatisticaRelatorio,
  EstatisticaRelatorioAluno,
} from "../models/EstatisticaRelatorio.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { EstatisticaStore } from "../repositories/estatistica.repository.js";
import { filtrosEstatisticaSchema } from "../schemas/estatistica.schema.js";

export interface EstatisticaAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface EstatisticaServicePort {
  consultarGeral(
    ator: EstatisticaAtor,
    filtros: unknown,
  ): Promise<EstatisticaRelatorio>;
  consultarAluno(
    ator: EstatisticaAtor,
    alunoId: string,
    filtros: unknown,
  ): Promise<EstatisticaRelatorioAluno>;
}

function validationError(error: ZodError): ApiError {
  return new ApiError(
    400,
    "VALIDACAO_ERRO",
    "Os dados informados são inválidos.",
    error.issues.map((issue) => ({
      campo: issue.path.map(String).join(".") || "query",
      mensagem: issue.message,
    })),
  );
}

function exigirCoordenacao(ator: EstatisticaAtor): void {
  if (ator.perfil !== "COORDENADOR") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

export class EstatisticaService implements EstatisticaServicePort {
  constructor(private readonly estatisticas: EstatisticaStore) {}

  async consultarGeral(
    ator: EstatisticaAtor,
    filtros: unknown,
  ): Promise<EstatisticaRelatorio> {
    exigirCoordenacao(ator);
    const parsedFilters = filtrosEstatisticaSchema.safeParse(filtros);
    if (!parsedFilters.success) {
      throw validationError(parsedFilters.error);
    }

    return this.estatisticas.listGeneral(parsedFilters.data.materia);
  }

  async consultarAluno(
    ator: EstatisticaAtor,
    alunoId: string,
    filtros: unknown,
  ): Promise<EstatisticaRelatorioAluno> {
    exigirCoordenacao(ator);
    const parsedFilters = filtrosEstatisticaSchema.safeParse(filtros);
    if (!parsedFilters.success) {
      throw validationError(parsedFilters.error);
    }

    return this.estatisticas.listForStudent(
      alunoId,
      parsedFilters.data.materia,
    );
  }
}
