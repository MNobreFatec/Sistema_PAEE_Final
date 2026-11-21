import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  console.info(`Servidor PAEE iniciado na porta ${env.PORT}.`);
});

server.on("error", (error: Error) => {
  console.error("Não foi possível iniciar o servidor PAEE:", error);
  process.exitCode = 1;
});