import { Router } from "express";
import { createSolicitacaoController } from "../controllers/solicitacao.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import { receivePdfs } from "../middlewares/pdfUpload.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import { createAnexoSolicitacaoController } from "../controllers/anexo-solicitacao.controller.js";
import type { SolicitacaoService } from "../services/solicitacao.service.js";
import type {
  SolicitacaoAnexoServicePort,
} from "../services/solicitacao-anexo.service.js";

type SolicitacaoRouteService = Pick<
  SolicitacaoService,
  | "criar"
  | "listar"
  | "obter"
  | "listarHistorico"
  | "alterarStatus"
  | "classificar"
>;

export function createSolicitacaoRouter(
  solicitacoes: SolicitacaoRouteService,
  anexos: SolicitacaoAnexoServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createSolicitacaoController(solicitacoes);
  const attachmentController = createAnexoSolicitacaoController(anexos);
  const attachmentAccess = [
    authenticate(auth),
    requirePasswordChangeComplete(),
  ];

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
  router.patch(
    "/solicitacoes/:id/classificacao",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.classificar,
  );
  router.get(
    "/solicitacoes/:id/anexos",
    ...attachmentAccess,
    authorize("ALUNO", "COORDENADOR"),
    attachmentController.listar,
  );
  router.post(
    "/solicitacoes/:id/anexos",
    ...attachmentAccess,
    authorize("ALUNO"),
    receivePdfs,
    attachmentController.enviar,
  );
  router.get(
    "/solicitacoes/:id/anexos/:anexoId",
    ...attachmentAccess,
    authorize("ALUNO", "COORDENADOR"),
    attachmentController.baixar,
  );
  router.delete(
    "/solicitacoes/:id/anexos/:anexoId",
    ...attachmentAccess,
    authorize("ALUNO"),
    attachmentController.remover,
  );

  return router;
}
