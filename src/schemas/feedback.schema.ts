import { z } from "zod";
import { ASSUNTOS_FEEDBACK } from "../models/Feedback.js";

export const criarFeedbackSchema = z
  .object({
    assunto: z.enum(ASSUNTOS_FEEDBACK),
    avaliacao: z.number().int().min(1).max(5),
    comentario: z.string().trim().min(1),
  })
  .strict();

export type CriarFeedbackInput = z.infer<typeof criarFeedbackSchema>;
