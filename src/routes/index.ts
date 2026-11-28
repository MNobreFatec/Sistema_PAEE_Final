import { Router } from "express";
import type { DatabaseProbe } from "../database/health.js";
import type { DesignacaoServicePort } from "../services/designacao.service.js";
import type { AuthService } from "../services/auth.service.js";
import type { SolicitacaoService } from "../services/solicitacao.service.js";
import type { SolicitacaoAnexoServicePort } from "../services/solicitacao-anexo.service.js";
import type { FormularioServicePort } from "../services/formulario.service.js";
import type { AnexoServicePort } from "../services/anexo.service.js";
import type { RelatorioServicePort } from "../services/relatorio.service.js";
import type { RelatorioArquivoServicePort } from "../services/relatorio-arquivo.service.js";
import type { EstatisticaServicePort } from "../services/estatistica.service.js";
import type { FeedbackServicePort } from "../services/feedback.service.js";
import type { UsuarioService } from "../services/usuario.service.js";
import { createApiV1Router } from "./v1/index.js";
import { createHealthRouter } from "./health.routes.js";

export function createRoutes(
  database: DatabaseProbe,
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
  const routes = Router();

  routes.use("/health", createHealthRouter(database));
  routes.use(
    "/api/v1",
    createApiV1Router(
      auth,
      users,
      solicitacoes,
      anexosSolicitacao,
      designacoes,
      formularios,
      anexos,
      relatorios,
      relatorioArquivos,
      estatisticas,
      feedbacks,
    ),
  );

  return routes;
}
