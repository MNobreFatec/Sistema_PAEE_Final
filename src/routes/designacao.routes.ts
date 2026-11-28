import { Router } from "express";
import { createDesignacaoController } from "../controllers/designacao.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { DesignacaoServicePort } from "../services/designacao.service.js";

export function createDesignacaoRouter(
  designacoes: DesignacaoServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createDesignacaoController(designacoes);

  router.post(
    "/designacoes",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.criar,
  );
  router.get(
    "/designacoes",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.listar,
  );
  router.patch(
    "/designacoes/:id/encerrar",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.encerrar,
  );
  router.get(
    "/alunos",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.listarAlunos,
  );
  router.get(
    "/alunos-designados",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.listarAlunosDesignados,
  );

  return router;
}
