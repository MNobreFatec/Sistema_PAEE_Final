import { Router } from "express";
import type { DesignacaoServicePort } from "../../services/designacao.service.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { requirePasswordChangeComplete } from "../../middlewares/passwordChange.js";
import type { AuthService } from "../../services/auth.service.js";
import type { SolicitacaoService } from "../../services/solicitacao.service.js";
import type { SolicitacaoAnexoServicePort } from "../../services/solicitacao-anexo.service.js";
import type { FormularioServicePort } from "../../services/formulario.service.js";
import type { AnexoServicePort } from "../../services/anexo.service.js";
import type { RelatorioServicePort } from "../../services/relatorio.service.js";
import type { RelatorioArquivoServicePort } from "../../services/relatorio-arquivo.service.js";
import type { EstatisticaServicePort } from "../../services/estatistica.service.js";
import type { FeedbackServicePort } from "../../services/feedback.service.js";
import type { UsuarioService } from "../../services/usuario.service.js";
import { createUsuarioController } from "../../controllers/usuario.controller.js";
import { createAuthRouter } from "../auth.routes.js";
import { createDesignacaoRouter } from "../designacao.routes.js";
import { createSolicitacaoRouter } from "../solicitacao.routes.js";
import { createFormularioRouter } from "../formulario.routes.js";
import { createAnexoRouter } from "../anexo.routes.js";
import { createRelatorioRouter } from "../relatorio.routes.js";
import { createEstatisticaRouter } from "../estatistica.routes.js";
import { createFeedbackRouter } from "../feedback.routes.js";
import { createUsuarioRouter } from "../usuario.routes.js";

export function createApiV1Router(
  auth: Pick<AuthService, "login" | "authenticateToken">,
  users: Pick<
    UsuarioService,
    | "getMe"
    | "getProfile"
    | "listUsers"
    | "createUser"
    | "updateUser"
    | "setUserActive"
    | "changeInitialPassword"
  >,
  solicitacoes: Pick<
    SolicitacaoService,
    | "criar"
    | "listar"
    | "obter"
    | "listarHistorico"
    | "alterarStatus"
    | "classificar"
  >,
  anexosSolicitacao: SolicitacaoAnexoServicePort,
  designacoes: DesignacaoServicePort,
  formularios: FormularioServicePort,
  anexos: AnexoServicePort,
  relatorios: RelatorioServicePort,
  relatorioArquivos: RelatorioArquivoServicePort,
  estatisticas: EstatisticaServicePort,
  feedbacks: FeedbackServicePort,
) {
  const router = Router();
  const userController = createUsuarioController(users);

  router.use("/auth", createAuthRouter(auth));
  router.use("/usuarios", createUsuarioRouter(users, auth));
  router.use(createSolicitacaoRouter(solicitacoes, anexosSolicitacao, auth));
  router.use(createDesignacaoRouter(designacoes, auth));
  router.use(createFormularioRouter(formularios, auth));
  router.use(createAnexoRouter(anexos, auth));
  router.use(createRelatorioRouter(relatorios, relatorioArquivos, auth));
  router.use(createEstatisticaRouter(estatisticas, auth));
  router.use(createFeedbackRouter(feedbacks, auth));
  router.get(
    "/perfil/me",
    authenticate(auth),
    requirePasswordChangeComplete(),
    userController.profileMe,
  );
  return router;
}
