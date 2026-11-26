import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type { Relatorio } from "../models/Relatorio.js";
import type { CursorPage } from "../models/Pagination.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { RelatorioStore } from "../repositories/relatorio.repository.js";
import { parsePaginationQuery } from "../schemas/pagination.schema.js";
import {
  criarRelatorioSchema,
  decisaoRevisaoRelatorioSchema,
} from "../schemas/relatorio.schema.js";

export interface RelatorioAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface RelatorioServicePort {
  criar(ator: RelatorioAtor, input: unknown): Promise<Relatorio>;
  atualizar(
    ator: RelatorioAtor,
    relatorioId: string,
    input: unknown,
  ): Promise<Relatorio>;
  enviar(ator: RelatorioAtor, relatorioId: string): Promise<Relatorio>;
  revisar(
    ator: RelatorioAtor,
    relatorioId: string,
    input: unknown,
  ): Promise<Relatorio>;
  finalizar(ator: RelatorioAtor, relatorioId: string): Promise<Relatorio>;
  listar(ator: RelatorioAtor, query: unknown): Promise<CursorPage<Relatorio>>;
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

  async atualizar(
    ator: RelatorioAtor,
    relatorioId: string,
    input: unknown,
  ): Promise<Relatorio> {
    exigirAssistente(ator);
    const parsedInput = criarRelatorioSchema.safeParse(input);
    if (!parsedInput.success) {
      throw validationError(parsedInput.error);
    }
    return this.relatorios.update(ator.id, relatorioId, parsedInput.data);
  }

  async enviar(
    ator: RelatorioAtor,
    relatorioId: string,
  ): Promise<Relatorio> {
    exigirAssistente(ator);
    return this.relatorios.submit(ator.id, relatorioId);
  }

  async revisar(
    ator: RelatorioAtor,
    relatorioId: string,
    input: unknown,
  ): Promise<Relatorio> {
    if (ator.perfil !== "COORDENADOR") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }
    const parsedInput = decisaoRevisaoRelatorioSchema.safeParse(input);
    if (!parsedInput.success) {
      throw validationError(parsedInput.error);
    }
    return this.relatorios.review(ator.id, relatorioId, parsedInput.data);
  }

  finalizar(
    ator: RelatorioAtor,
    relatorioId: string,
  ): Promise<Relatorio> {
    exigirAssistente(ator);
    return this.relatorios.finalize(ator.id, relatorioId);
  }

  listar(
    ator: RelatorioAtor,
    query: unknown,
  ): Promise<CursorPage<Relatorio>> {
    const pagination = parsePaginationQuery(query);
    if (ator.perfil === "ASSISTENTE") {
      return this.relatorios.listForAssistant(ator.id, pagination);
    }
    if (ator.perfil === "COORDENADOR") {
      return this.relatorios.listForCoordinator(pagination);
    }
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}
