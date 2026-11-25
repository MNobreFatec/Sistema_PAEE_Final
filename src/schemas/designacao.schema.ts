import { z } from "zod";
import { dateOnlySchema } from "./date.schema.js";

const uuidV4 =
  "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

const alunoIdSchema = z.string().regex(new RegExp(`^alu_${uuidV4}$`));
const assistenteIdSchema = z.string().regex(new RegExp(`^usr_${uuidV4}$`));

export const criarDesignacaoSchema = z
  .object({
    aluno_id: alunoIdSchema,
    assistente_id: assistenteIdSchema,
    data_inicio: dateOnlySchema,
    data_fim: dateOnlySchema.nullable().optional(),
  })
  .strict()
  .refine(
    ({ data_inicio, data_fim }) =>
      data_fim == null || data_fim >= data_inicio,
    {
      path: ["data_fim"],
      message: "A data final não pode ser anterior à inicial.",
    },
  );

export type CriarDesignacaoPayload = z.infer<typeof criarDesignacaoSchema>;
