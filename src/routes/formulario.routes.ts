import { Router } from "express";
import { createFormularioController } from "../controllers/formulario.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { FormularioServicePort } from "../services/formulario.service.js";

export function createFormularioRouter(
  formularios: FormularioServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createFormularioController(formularios);

  router.get(
    "/formularios",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR", "ASSISTENTE"),
    controller.listar,
  );
  router.get(
    "/formularios/:id",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR", "ASSISTENTE"),
    controller.obter,
  );
  router.get(
    "/formularios/:id/secoes",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR", "ASSISTENTE"),
    controller.listarSecoes,
  );
  router.post(
    "/formularios/:id/assinaturas",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR", "ASSISTENTE"),
    controller.assinar,
  );
  router.post(
    "/formularios/:id/aprovacao",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.aprovar,
  );
  router.put(
    "/formularios/:id/secoes/:secao",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.salvarSecao,
  );

  return router;
}
