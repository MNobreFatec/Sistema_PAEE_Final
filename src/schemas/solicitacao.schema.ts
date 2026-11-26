import { z } from "zod";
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

export type CriarSolicitacaoInput = z.infer<typeof criarSolicitacaoSchema>;
export type AlterarStatusSolicitacaoInput = z.infer<
  typeof alterarStatusSolicitacaoSchema
>;
