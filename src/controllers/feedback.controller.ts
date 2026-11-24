import type { RequestHandler } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { ParsedQs } from "qs";
import type { AuthLocals } from "../middlewares/authenticate.js";
import type {
  Feedback,
  FeedbackAdministrativo,
} from "../models/Feedback.js";
import type { FeedbackServicePort } from "../services/feedback.service.js";

type FeedbackHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthLocals
>;

function toCreatedResponse(feedback: Feedback) {
  return {
    id: feedback.id,
    assunto: feedback.assunto,
    avaliacao: feedback.avaliacao,
    criado_em: feedback.criadoEm,
  };
}

function toAdministrativeResponse(feedback: FeedbackAdministrativo) {
  return {
    id: feedback.id,
    nome_snapshot: feedback.nomeSnapshot,
    email_snapshot: feedback.emailSnapshot,
    assunto: feedback.assunto,
    avaliacao: feedback.avaliacao,
    comentario: feedback.comentario,
    criado_em: feedback.criadoEm,
  };
}

export function createFeedbackController(service: FeedbackServicePort) {
  const enviar: FeedbackHandler = async (request, response, next) => {
    try {
      const feedback = await service.enviar(
        response.locals.authenticatedUser,
        request.body,
      );
      response.status(201).json(toCreatedResponse(feedback));
    } catch (error) {
      next(error);
    }
  };

  const listar: FeedbackHandler = async (_request, response, next) => {
    try {
      const feedbacks = await service.listar(
        response.locals.authenticatedUser,
      );
      response.status(200).json(feedbacks.map(toAdministrativeResponse));
    } catch (error) {
      next(error);
    }
  };

  return { enviar, listar };
}
