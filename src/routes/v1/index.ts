import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import type { AuthService } from "../../services/auth.service.js";
import { createAuthRouter } from "../auth.routes.js";

export function createApiV1Router(
  auth: Pick<AuthService, "login" | "authenticateToken">,
) {
  const router = Router();
  router.use("/auth", createAuthRouter(auth));
  router.use("/usuarios", authenticate(auth));
  router.use("/perfil", authenticate(auth));
  return router;
}
