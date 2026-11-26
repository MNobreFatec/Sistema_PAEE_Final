import { z } from "zod";
import { ASPECTOS_AVALIACAO } from "../models/Formulario.js";
import {
  SITUACOES_RELATORIO,
} from "../models/Relatorio.js";
import { dateOnlySchema } from "./date.schema.js";

const avaliacaoInputSchema = z
  .object({
    nota: z.number().int().min(1).max(5),
    comentario: z.string().trim().max(2_000).default(""),
  })
  .strict();

const avaliacoesInputSchema = z
  .record(z.string(), avaliacaoInputSchema)
  .superRefine((avaliacoes, context) => {
    const aspectos = Object.keys(avaliacoes);
    if (aspectos.length !== 2) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe exatamente dois aspectos.",
      });
    }

    for (const aspecto of aspectos) {
      if (!ASPECTOS_AVALIACAO.some((permitido) => permitido === aspecto)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [aspecto],
          message: "O aspecto informado não é reconhecido.",
        });
      }
    }
  });

const situacaoInputSchema = z
  .enum([...SITUACOES_RELATORIO, "Todas"])
  .default("Em andamento")
  .transform((situacao) =>
    situacao === "Todas" ? "Em andamento" : situacao,
  );

export const criarRelatorioSchema = z
  .object({
    aluno_id: z.string().trim().min(1).max(80),
    data_relatorio: dateOnlySchema,
    materia: z.string().trim().min(1).max(120),
    titulo: z.string().trim().min(1).max(200),
    tipo: z.literal("Acompanhamento"),
    descricao: z.string().trim().min(1),
    observacao: z.string().trim().default(""),
    situacao: situacaoInputSchema,
    avaliacoes: avaliacoesInputSchema,
  })
  .strict();

export type CriarRelatorioInput = z.infer<typeof criarRelatorioSchema>;

export const decisaoRevisaoRelatorioSchema = z
  .object({
    decisao: z.enum(["ASSINAR", "REJEITAR"]),
    parecer: z.string().trim().max(2_000).default(""),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decisao === "REJEITAR" && !value.parecer) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["parecer"],
        message: "Informe o motivo da rejeição.",
      });
    }
  });

export type RevisaoRelatorioInput = z.infer<
  typeof decisaoRevisaoRelatorioSchema
>;
