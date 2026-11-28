import { ApiClientError, apiRequest } from "./api.js";

export const ASSUNTOS_FEEDBACK = [
  "Atendimento",
  "Usabilidade do sistema",
  "Sugestão",
  "Outro",
] as const;

export type AssuntoFeedback = (typeof ASSUNTOS_FEEDBACK)[number];

export interface FeedbackInput {
  assunto: AssuntoFeedback;
  avaliacao: 1 | 2 | 3 | 4 | 5;
  comentario: string;
}

export interface FeedbackCriado {
  id: string;
  assunto: AssuntoFeedback;
  avaliacao: 1 | 2 | 3 | 4 | 5;
  criado_em: string;
}

export interface FeedbackAdministrativo {
  id: string;
  nome_snapshot: string;
  email_snapshot: string;
  assunto: AssuntoFeedback;
  avaliacao: 1 | 2 | 3 | 4 | 5;
  comentario: string;
  criado_em: string;
}

export interface FeedbackPage {
  items: FeedbackAdministrativo[];
  next_cursor: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isNonEmptyText(value: unknown): value is string {
  return isText(value) && value.trim().length > 0;
}

function isAssunto(value: unknown): value is AssuntoFeedback {
  return typeof value === "string" &&
    ASSUNTOS_FEEDBACK.some((assunto) => assunto === value);
}

function parseRating(value: unknown): 1 | 2 | 3 | 4 | 5 {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5
  ) {
    return value as 1 | 2 | 3 | 4 | 5;
  }

  return invalidResponse();
}

function invalidResponse(): never {
  throw new ApiClientError(
    "O servidor retornou dados incompatíveis com o contrato de feedback.",
    200,
    "RESPOSTA_INVALIDA",
  );
}

function parseCreated(value: unknown): FeedbackCriado {
  if (
    !isRecord(value) ||
    !isNonEmptyText(value.id) ||
    !isAssunto(value.assunto) ||
    !isNonEmptyText(value.criado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    assunto: value.assunto,
    avaliacao: parseRating(value.avaliacao),
    criado_em: value.criado_em,
  };
}

function parseFeedback(value: unknown): FeedbackAdministrativo {
  if (
    !isRecord(value) ||
    !isNonEmptyText(value.id) ||
    !isNonEmptyText(value.nome_snapshot) ||
    !isNonEmptyText(value.email_snapshot) ||
    !isAssunto(value.assunto) ||
    !isText(value.comentario) ||
    !isNonEmptyText(value.criado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    nome_snapshot: value.nome_snapshot,
    email_snapshot: value.email_snapshot,
    assunto: value.assunto,
    avaliacao: parseRating(value.avaliacao),
    comentario: value.comentario,
    criado_em: value.criado_em,
  };
}

function assertInput(input: FeedbackInput): void {
  if (
    !isAssunto(input.assunto) ||
    !Number.isInteger(input.avaliacao) ||
    input.avaliacao < 1 ||
    input.avaliacao > 5 ||
    !input.comentario.trim()
  ) {
    throw new TypeError("Os dados do feedback são inválidos.");
  }
}

export async function enviarFeedback(
  input: FeedbackInput,
): Promise<FeedbackCriado> {
  assertInput(input);
  const value: unknown = await apiRequest("/feedback", {
    method: "POST",
    body: JSON.stringify({
      assunto: input.assunto,
      avaliacao: input.avaliacao,
      comentario: input.comentario.trim(),
    }),
  });
  return parseCreated(value);
}

export async function listarFeedback(options: {
  limit?: number;
  cursor?: string | null;
} = {}): Promise<FeedbackPage> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 50),
  });
  if (options.cursor) params.set("cursor", options.cursor);

  const value: unknown = await apiRequest(`/feedback?${params}`);
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    !(value.next_cursor === null || isNonEmptyText(value.next_cursor))
  ) {
    return invalidResponse();
  }

  return {
    items: value.items.map(parseFeedback),
    next_cursor: value.next_cursor,
  };
}
