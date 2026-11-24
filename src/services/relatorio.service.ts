import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type { Relatorio } from "../models/Relatorio.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { RelatorioStore } from "../repositories/relatorio.repository.js";
import { criarRelatorioSchema } from "../schemas/relatorio.schema.js";

export interface RelatorioAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface RelatorioServicePort {
  criar(ator: RelatorioAtor, input: unknown): Promise<Relatorio>;
  listar(ator: RelatorioAtor): Promise<Relatorio[]>;
}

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

function exigirAssistente(ator: RelatorioAtor): void {
  if (ator.perfil !== "ASSISTENTE") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

export class RelatorioService implements RelatorioServicePort {
  constructor(private readonly relatorios: RelatorioStore) {}

  async criar(ator: RelatorioAtor, input: unknown): Promise<Relatorio> {
    exigirAssistente(ator);
    const parsedInput = criarRelatorioSchema.safeParse(input);
    if (!parsedInput.success) {
      throw validationError(parsedInput.error);
    }

    return this.relatorios.create(ator.id, parsedInput.data);
  }

  listar(ator: RelatorioAtor): Promise<Relatorio[]> {
    exigirAssistente(ator);
    return this.relatorios.listForAssistant(ator.id);
  }
}
