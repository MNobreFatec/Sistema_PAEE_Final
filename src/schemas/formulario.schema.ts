import { z } from "zod";
import {
  ASPECTOS_AVALIACAO,
  ASPECTOS_AVALIACAO_POR_CATEGORIA,
} from "../models/Formulario.js";

const notaAvaliacaoSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

export const conteudoAvaliacaoAspectoSchema = z
  .object({
    nota: notaAvaliacaoSchema,
    comentario: z.string().trim().max(2000),
  })
  .strict();

export const secaoFormularioSchema = z
  .object({
    nome: z.enum(ASPECTOS_AVALIACAO),
    conteudo: conteudoAvaliacaoAspectoSchema,
  })
  .strict();

export const secaoFormularioSchemaPorCategoria = {
  CEGO: z
    .object({
      nome: z.enum(ASPECTOS_AVALIACAO_POR_CATEGORIA.CEGO),
      conteudo: conteudoAvaliacaoAspectoSchema,
    })
    .strict(),
  SURDO: z
    .object({
      nome: z.enum(ASPECTOS_AVALIACAO_POR_CATEGORIA.SURDO),
      conteudo: conteudoAvaliacaoAspectoSchema,
    })
    .strict(),
  INTELECTUAL: z
    .object({
      nome: z.enum(ASPECTOS_AVALIACAO_POR_CATEGORIA.INTELECTUAL),
      conteudo: conteudoAvaliacaoAspectoSchema,
    })
    .strict(),
  AUTISMO: z
    .object({
      nome: z.enum(ASPECTOS_AVALIACAO_POR_CATEGORIA.AUTISMO),
      conteudo: conteudoAvaliacaoAspectoSchema,
    })
    .strict(),
};

export const conteudoSecaoFormularioSchema = z
  .object({
    conteudo: conteudoAvaliacaoAspectoSchema,
  })
  .strict();

export type SecaoFormularioInput = z.infer<typeof secaoFormularioSchema>;
export type ConteudoSecaoFormularioInput = z.infer<
  typeof conteudoSecaoFormularioSchema
>;
