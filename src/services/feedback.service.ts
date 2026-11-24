import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type {
  Feedback,
  FeedbackAdministrativo,
} from "../models/Feedback.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { FeedbackStore } from "../repositories/feedback.repository.js";
import { criarFeedbackSchema } from "../schemas/feedback.schema.js";

export interface FeedbackAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface FeedbackServicePort {
  enviar(ator: FeedbackAtor, input: unknown): Promise<Feedback>;
  listar(ator: FeedbackAtor): Promise<FeedbackAdministrativo[]>;
}

function validationError(error: ZodError): ApiError {
  return new ApiError(
    400,
    "VALIDACAO_ERRO",
    "Os dados informados são inválidos.",
    error.issues.map((issue) => ({
      campo: issue.path.map(String).join(".") || "body",
      mensagem: issue.message,
    })),
  );
}

function exigirRemetente(ator: FeedbackAtor): void {
  if (
    ator.perfil !== "ALUNO" &&
    ator.perfil !== "ASSISTENTE" &&
    ator.perfil !== "PROFESSOR"
  ) {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

function exigirCoordenacao(ator: FeedbackAtor): void {
  if (ator.perfil !== "COORDENADOR") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

export class FeedbackService implements FeedbackServicePort {
  constructor(private readonly feedbacks: FeedbackStore) {}

  async enviar(ator: FeedbackAtor, input: unknown): Promise<Feedback> {
    exigirRemetente(ator);
    const parsedInput = criarFeedbackSchema.safeParse(input);
    if (!parsedInput.success) {
      throw validationError(parsedInput.error);
    }

    return this.feedbacks.create(ator.id, parsedInput.data);
  }

  listar(ator: FeedbackAtor): Promise<FeedbackAdministrativo[]> {
    exigirCoordenacao(ator);
    return this.feedbacks.list();
  }
}
