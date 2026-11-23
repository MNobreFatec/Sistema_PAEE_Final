import { Router } from "express";
import type { AuthService } from "../../services/auth.service.js";
import { createAuthRouter } from "../auth.routes.js";

export function createApiV1Router(auth: Pick<AuthService, "login">) {
  const router = Router();
  router.use("/auth", createAuthRouter(auth));
  return router;
}
