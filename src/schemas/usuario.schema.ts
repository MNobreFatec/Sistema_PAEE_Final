import { z } from "zod";
import { PERFIS_PAEE } from "../models/Usuario.js";

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const senhaSchema = z.string().superRefine((value, context) => {
  if ([...value].length < 12) {
    context.addIssue({
      code: "custom",
      message: "A senha deve ter ao menos 12 caracteres.",
    });
  }

  if (Buffer.byteLength(value, "utf8") > 72) {
    context.addIssue({
      code: "custom",
      message: "A senha excede o limite aceito.",
    });
  }
});
const senhaAtualSchema = z.string().min(1).superRefine((value, context) => {
  if (Buffer.byteLength(value, "utf8") > 72) {
    context.addIssue({
      code: "custom",
      message: "A senha excede o limite aceito.",
    });
  }
});
const dadosComunsSchema = {
  nome: z.string().trim().min(1).max(160),
  email: emailSchema,
  senha: senhaSchema,
  telefone: z.string().trim().max(32).optional(),
};
const categoriaSchema = z.enum([
  "CEGO",
  "SURDO",
  "AUTISMO",
  "INTELECTUAL",
]);

export const criarUsuarioSchema = z.discriminatedUnion("perfil", [
  z
    .object({
      ...dadosComunsSchema,
      perfil: z.literal("ALUNO"),
      matricula: z.string().trim().min(1).max(80),
      categoria_deficiencia: categoriaSchema,
      curso: z.string().trim().max(160).optional(),
      periodo: z.string().trim().max(80).optional(),
    })
    .strict(),
  z
    .object({
      ...dadosComunsSchema,
      perfil: z.enum(["PROFESSOR", "ASSISTENTE", "COORDENADOR"]),
    })
    .strict(),
]);

export const atualizarUsuarioSchema = z
  .object({
    nome: z.string().trim().min(1).max(160).optional(),
    email: emailSchema.optional(),
    perfil: z.enum(PERFIS_PAEE).optional(),
    matricula: z.string().trim().min(1).max(80).optional(),
    curso: z.string().trim().max(160).optional(),
    periodo: z.string().trim().max(80).optional(),
    telefone: z.string().trim().max(32).optional(),
    categoria_deficiencia: categoriaSchema.optional(),
    senha: senhaSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo permitido.",
  });

export const trocarSenhaInicialSchema = z
  .object({
    senha_atual: senhaAtualSchema,
    nova_senha: senhaSchema,
  })
  .strict()
  .refine((value) => value.senha_atual !== value.nova_senha, {
    path: ["nova_senha"],
    message: "A nova senha deve ser diferente da senha temporária.",
  });

export type CriarUsuarioInput = z.infer<typeof criarUsuarioSchema>;
export type AtualizarUsuarioInput = z.infer<typeof atualizarUsuarioSchema>;
export type TrocarSenhaInicialInput = z.infer<
  typeof trocarSenhaInicialSchema
>;
