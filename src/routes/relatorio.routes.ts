import { Router } from "express";
import { createRelatorioController } from "../controllers/relatorio.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { RelatorioServicePort } from "../services/relatorio.service.js";

export function createRelatorioRouter(
  relatorios: RelatorioServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createRelatorioController(relatorios);

  router.post(
    "/relatorios",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.criar,
  );
  router.put(
    "/relatorios/:id",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.atualizar,
  );
  router.post(
    "/relatorios/:id/enviar",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.enviar,
  );
  router.get(
    "/relatorios",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE", "COORDENADOR"),
    controller.listar,
  );

  return router;
}
