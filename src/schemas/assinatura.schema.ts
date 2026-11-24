import { z } from "zod";

export const assinarFormularioSchema = z.object({}).strict();

export type AssinarFormularioInput = z.infer<typeof assinarFormularioSchema>;
