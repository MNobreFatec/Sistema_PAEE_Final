import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createDatabasePool } from "./database/pool.js";
import { DesignacaoRepository } from "./repositories/designacao.repository.js";
import { AnexoRepository } from "./repositories/anexo.repository.js";
import { RelatorioRepository } from "./repositories/relatorio.repository.js";
import { EstatisticaRepository } from "./repositories/estatistica.repository.js";
import { FeedbackRepository } from "./repositories/feedback.repository.js";
import { AssinaturaRepository } from "./repositories/assinatura.repository.js";
import { FormularioRepository } from "./repositories/formulario.repository.js";
import { SolicitacaoRepository } from "./repositories/solicitacao.repository.js";
import { AnexoSolicitacaoRepository } from "./repositories/anexo-solicitacao.repository.js";
import { UsuarioRepository } from "./repositories/usuario.repository.js";
import { AuthService } from "./services/auth.service.js";
import { AnexoService } from "./services/anexo.service.js";
import { RelatorioService } from "./services/relatorio.service.js";
import { RelatorioArquivoService } from "./services/relatorio-arquivo.service.js";
import { EstatisticaService } from "./services/estatistica.service.js";
import { FeedbackService } from "./services/feedback.service.js";
import { AssinaturaService } from "./services/assinatura.service.js";
import { DesignacaoService } from "./services/designacao.service.js";
import { FormularioService } from "./services/formulario.service.js";
import { SolicitacaoService } from "./services/solicitacao.service.js";
import { SolicitacaoAnexoService } from "./services/solicitacao-anexo.service.js";
import { UsuarioService } from "./services/usuario.service.js";
import { SupabasePrivateObjectStorage } from "./storage/supabasePrivateObjectStorage.js";

const env = loadEnv();
const database = createDatabasePool({
  connectionString: env.DATABASE_URL,
});
const designacoesRepository = new DesignacaoRepository(database);
const solicitacoesRepository = new SolicitacaoRepository(database);
const anexosSolicitacaoRepository = new AnexoSolicitacaoRepository(database);
const formulariosRepository = new FormularioRepository(database);
const assinaturasRepository = new AssinaturaRepository(database);
const anexosRepository = new AnexoRepository(database);
const relatoriosRepository = new RelatorioRepository(database);
const estatisticasRepository = new EstatisticaRepository(database);
const feedbacksRepository = new FeedbackRepository(database);
const users = new UsuarioRepository(database);
const auth = new AuthService(users, env);
const designacoes = new DesignacaoService(designacoesRepository);
const solicitacoes = new SolicitacaoService(solicitacoesRepository);
const assinaturas = new AssinaturaService(assinaturasRepository);
const formularios = new FormularioService(formulariosRepository, assinaturas);
const storage = new SupabasePrivateObjectStorage({
  url: env.SUPABASE_URL,
  serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
  bucket: env.SUPABASE_STORAGE_BUCKET,
});
const anexos = new AnexoService(
  storage,
  anexosRepository,
  formularios,
  env.SUPABASE_STORAGE_BUCKET,
);
const anexosSolicitacao = new SolicitacaoAnexoService(
  storage,
  anexosSolicitacaoRepository,
  solicitacoes,
  env.SUPABASE_STORAGE_BUCKET,
);
const relatorios = new RelatorioService(relatoriosRepository);
const relatorioArquivos = new RelatorioArquivoService(
  storage,
  relatoriosRepository,
  env.SUPABASE_STORAGE_BUCKET,
);
const estatisticas = new EstatisticaService(estatisticasRepository);
const feedbacks = new FeedbackService(feedbacksRepository);
const userService = new UsuarioService(users);
const app = createApp({
  database,
  auth,
  users: userService,
  solicitacoes,
  anexosSolicitacao,
  designacoes,
  formularios,
  anexos,
  relatorios,
  relatorioArquivos,
  estatisticas,
  feedbacks,
});
const server = app.listen(env.PORT);

server.on("listening", () => {
  console.info(`Servidor PAEE iniciado na porta ${env.PORT}.`);
});

server.on("error", (error: Error) => {
  console.error("Não foi possível iniciar o servidor PAEE:", error);
  process.exitCode = 1;
});

async function shutdown(signal: string): Promise<void> {
  console.info(`Encerrando servidor PAEE (${signal}).`);

  server.close(async (serverError) => {
    try {
      await database.end();
    } catch (databaseError) {
      console.error("Falha ao encerrar o pool do banco:", databaseError);
      process.exitCode = 1;
    }

    if (serverError) {
      console.error("Falha ao encerrar o servidor HTTP:", serverError);
      process.exitCode = 1;
    }
  });
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
