import { Router } from "express";
import { createEstatisticaController } from "../controllers/estatistica.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { EstatisticaServicePort } from "../services/estatistica.service.js";

export function createEstatisticaRouter(
  estatisticas: EstatisticaServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createEstatisticaController(estatisticas);
  const coordinatorMiddleware = [
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
  ];

  router.get(
    "/relatorios/estatisticas",
    ...coordinatorMiddleware,
    controller.consultarGeral,
  );
  router.get(
    "/alunos/:alunoId/estatisticas",
    ...coordinatorMiddleware,
    controller.consultarAluno,
  );

  return router;
}
