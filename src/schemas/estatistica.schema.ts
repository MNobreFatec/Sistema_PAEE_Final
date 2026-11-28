import { z } from "zod";

export const filtrosEstatisticaSchema = z
  .object({
    materia: z.string().trim().min(1).max(120).optional(),
  })
  .strict();
