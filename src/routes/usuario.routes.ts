import { Router } from "express";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import {
  requireInitialPasswordChange,
  requirePasswordChangeComplete,
} from "../middlewares/passwordChange.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { UsuarioService } from "../services/usuario.service.js";
import { createUsuarioController } from "../controllers/usuario.controller.js";

type UserControllerService = Pick<
  UsuarioService,
  | "getMe"
  | "getProfile"
  | "listUsers"
  | "createUser"
  | "updateUser"
  | "setUserActive"
  | "changeInitialPassword"
>;

export function createUsuarioRouter(
  users: UserControllerService,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createUsuarioController(users);

  router.get(
    "/me",
    authenticate(auth),
    requirePasswordChangeComplete(),
    controller.me,
  );
  router.post(
    "/me/trocar-senha-inicial",
    authenticate(auth),
    requireInitialPasswordChange(),
    controller.changeInitialPassword,
  );
  router.get(
    "/",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.list,
  );
  router.post(
    "/",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.create,
  );
  router.patch(
    "/:id",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.update,
  );
  router.post(
    "/:id/desativar",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.deactivate,
  );
  router.post(
    "/:id/reativar",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.reactivate,
  );

  return router;
}
