import express from "express";
import type { DatabaseProbe } from "./database/health.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { notFound } from "./middlewares/notFound.js";
import type { DesignacaoServicePort } from "./services/designacao.service.js";
import type { AuthService } from "./services/auth.service.js";
import type { SolicitacaoService } from "./services/solicitacao.service.js";
import type { SolicitacaoAnexoServicePort } from "./services/solicitacao-anexo.service.js";
import type { FormularioServicePort } from "./services/formulario.service.js";
import type { AnexoServicePort } from "./services/anexo.service.js";
import type { RelatorioServicePort } from "./services/relatorio.service.js";
import type { RelatorioArquivoServicePort } from "./services/relatorio-arquivo.service.js";
import type { EstatisticaServicePort } from "./services/estatistica.service.js";
import type { FeedbackServicePort } from "./services/feedback.service.js";
import type { UsuarioService } from "./services/usuario.service.js";
import { createRoutes } from "./routes/index.js";

export interface AppDependencies {
  database: DatabaseProbe;
  auth: Pick<AuthService, "login" | "authenticateToken">;
  users: Pick<
    UsuarioService,
    | "getMe"
    | "getProfile"
    | "listUsers"
    | "createUser"
    | "updateUser"
    | "setUserActive"
    | "changeInitialPassword"
  >;
  solicitacoes: Pick<
    SolicitacaoService,
    | "criar"
    | "listar"
    | "obter"
    | "listarHistorico"
    | "alterarStatus"
    | "classificar"
  >;
  anexosSolicitacao: SolicitacaoAnexoServicePort;
  designacoes: DesignacaoServicePort;
  formularios: FormularioServicePort;
  anexos: AnexoServicePort;
  relatorios: RelatorioServicePort;
  relatorioArquivos: RelatorioArquivoServicePort;
  estatisticas: EstatisticaServicePort;
  feedbacks: FeedbackServicePort;
}

export function createApp(dependencies: AppDependencies) {
  const app = express();

  app.use(express.json());
  app.use(
    createRoutes(
      dependencies.database,
      dependencies.auth,
      dependencies.users,
      dependencies.solicitacoes,
      dependencies.anexosSolicitacao,
      dependencies.designacoes,
      dependencies.formularios,
      dependencies.anexos,
      dependencies.relatorios,
      dependencies.relatorioArquivos,
      dependencies.estatisticas,
      dependencies.feedbacks,
    ),
  );
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
