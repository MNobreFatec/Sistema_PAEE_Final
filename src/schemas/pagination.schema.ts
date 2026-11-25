import { z } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type { PageRequest } from "../models/Pagination.js";

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

const paginationQuerySchema = z.object({
  limit: z.preprocess(
    (value) => value === undefined ? String(DEFAULT_PAGE_SIZE) : value,
    z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(MAX_PAGE_SIZE)),
  ),
  cursor: z
    .string()
    .min(1)
    .max(256)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
});

export function parsePaginationQuery(input: unknown): PageRequest {
  const parsed = paginationQuerySchema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "VALIDACAO_ERRO",
      "Os parâmetros de paginação são inválidos.",
      parsed.error.issues.map((issue) => ({
        campo: issue.path.map(String).join(".") || "query",
        mensagem: issue.message,
      })),
    );
  }

  return {
    limit: parsed.data.limit,
    ...(parsed.data.cursor === undefined
      ? {}
      : { cursor: parsed.data.cursor }),
  };
}
