import { Router } from "express";
import type { DatabaseProbe } from "../database/health.js";
import { apiV1Router } from "./v1/index.js";
import { createHealthRouter } from "./health.routes.js";

export function createRoutes(database: DatabaseProbe) {
  const routes = Router();

  routes.use("/health", createHealthRouter(database));
  routes.use("/api/v1", apiV1Router);

  return routes;
}
