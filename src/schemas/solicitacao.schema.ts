import { z } from "zod";
import { CATEGORIAS_DEFICIENCIA } from "../models/CategoriaDeficiencia.js";
import { STATUS_SOLICITACAO } from "../models/Solicitacao.js";

export const criarSolicitacaoSchema = z
  .object({
    tipo: z.literal("SOLICITACAO_PAEE").default("SOLICITACAO_PAEE"),
    motivo: z.string().trim().min(5),
  })
  .strict();

export const alterarStatusSolicitacaoSchema = z
  .object({
    status: z.enum(STATUS_SOLICITACAO),
  })
  .strict();

export const classificarSolicitacaoSchema = z
  .object({
    deficiencia: z.string().trim().min(1).max(240),
    categoria_deficiencia: z.enum(CATEGORIAS_DEFICIENCIA),
  })
  .strict();

export type CriarSolicitacaoInput = z.infer<typeof criarSolicitacaoSchema>;
export type AlterarStatusSolicitacaoInput = z.infer<
  typeof alterarStatusSolicitacaoSchema
>;
export type ClassificarSolicitacaoInput = z.infer<
  typeof classificarSolicitacaoSchema
>;
