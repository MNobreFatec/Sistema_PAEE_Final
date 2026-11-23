import { Router } from "express";
import { createSolicitacaoController } from "../controllers/solicitacao.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { SolicitacaoService } from "../services/solicitacao.service.js";

type SolicitacaoRouteService = Pick<
  SolicitacaoService,
  "criar" | "listar" | "obter" | "listarHistorico" | "alterarStatus"
>;

export function createSolicitacaoRouter(
  solicitacoes: SolicitacaoRouteService,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createSolicitacaoController(solicitacoes);

  router.post(
    "/solicitacoes",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ALUNO"),
    controller.criar,
  );
  router.get(
    "/solicitacoes",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ALUNO", "COORDENADOR"),
    controller.listar,
  );
  router.get(
    "/solicitacoes/:id",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ALUNO", "COORDENADOR"),
    controller.obter,
  );
  router.get(
    "/alunos/:alunoId/historico",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.listarHistorico,
  );
  router.patch(
    "/solicitacoes/:id/status",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.alterarStatus,
  );

  return router;
}
