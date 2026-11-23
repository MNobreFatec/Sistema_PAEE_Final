import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createDatabasePool } from "./database/pool.js";
import { UsuarioRepository } from "./repositories/usuario.repository.js";
import { AuthService } from "./services/auth.service.js";
import { UsuarioService } from "./services/usuario.service.js";

const env = loadEnv();
const database = createDatabasePool({
  connectionString: env.DATABASE_URL,
});
const users = new UsuarioRepository(database);
const auth = new AuthService(users, env);
const userService = new UsuarioService(users);
const app = createApp({ database, auth, users: userService });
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
