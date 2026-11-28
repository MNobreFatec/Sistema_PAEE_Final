import { Router } from "express";
import type { DatabaseProbe } from "../database/health.js";
import { checkDatabase } from "../database/health.js";

export function createHealthRouter(database: DatabaseProbe) {
  const router = Router();

  router.get("/", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  router.get("/ready", async (_request, response) => {
    try {
      await checkDatabase(database);
      response.status(200).json({ status: "ready" });
    } catch {
      console.error("Banco de dados indisponível durante o health check.");
      response.status(503).json({
        status: "unavailable",
        erro: {
          codigo: "BANCO_INDISPONIVEL",
          mensagem: "O serviço não está pronto para atender requisições.",
        },
      });
    }
  });

  return router;
}
