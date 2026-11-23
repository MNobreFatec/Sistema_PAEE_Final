import express from "express";
import type { DatabaseProbe } from "./database/health.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { notFound } from "./middlewares/notFound.js";
import type { AuthService } from "./services/auth.service.js";
import { createRoutes } from "./routes/index.js";

export interface AppDependencies {
  database: DatabaseProbe;
  auth: Pick<AuthService, "login" | "authenticateToken">;
}

export function createApp(dependencies: AppDependencies) {
  const app = express();

  app.use(express.json());
  app.use(createRoutes(dependencies.database, dependencies.auth));
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
