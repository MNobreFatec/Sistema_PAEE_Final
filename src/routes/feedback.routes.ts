import { Router } from "express";
import { createFeedbackController } from "../controllers/feedback.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { FeedbackServicePort } from "../services/feedback.service.js";

export function createFeedbackRouter(
  feedbacks: FeedbackServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createFeedbackController(feedbacks);

  router.post(
    "/feedback",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ALUNO", "ASSISTENTE", "PROFESSOR"),
    controller.enviar,
  );
  router.get(
    "/feedback",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.listar,
  );

  return router;
}
