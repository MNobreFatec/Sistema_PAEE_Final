import { Router } from "express";
import type { DatabaseProbe } from "../database/health.js";
import type { AuthService } from "../services/auth.service.js";
import { createApiV1Router } from "./v1/index.js";
import { createHealthRouter } from "./health.routes.js";

export function createRoutes(
  database: DatabaseProbe,
  auth: Pick<AuthService, "login" | "authenticateToken">,
) {
  const routes = Router();

  routes.use("/health", createHealthRouter(database));
  routes.use("/api/v1", createApiV1Router(auth));

  return routes;
}
