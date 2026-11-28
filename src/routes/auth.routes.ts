import { Router } from "express";
import type { AuthService } from "../services/auth.service.js";
import { createLoginController } from "../controllers/auth.controller.js";

export function createAuthRouter(auth: Pick<AuthService, "login">) {
  const router = Router();
  router.post("/login", createLoginController(auth));
  return router;
}
