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
    authorize("COORDENADOR"),
    controller.listar,
  );
  router.get(
    "/formularios/:id",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.obter,
  );
  router.get(
    "/formularios/:id/secoes",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.listarSecoes,
  );
  router.post(
    "/formularios/:id/assinaturas",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.assinar,
  );
  router.put(
    "/formularios/:id/secoes/:secao",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.salvarSecao,
  );

  return router;
}
