import { Router } from "express";
import { createAnexoController } from "../controllers/anexo.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import { receivePdf } from "../middlewares/pdfUpload.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { AnexoServicePort } from "../services/anexo.service.js";

export function createAnexoRouter(
  anexos: AnexoServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createAnexoController(anexos);
  const requireAttachmentAccess = [
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR", "ASSISTENTE"),
  ];

  router.post(
    "/formularios/:id/anexos",
    ...requireAttachmentAccess,
    receivePdf,
    controller.upload,
  );
  router.get(
    "/formularios/:id/anexos/:anexoId",
    ...requireAttachmentAccess,
    controller.download,
  );

  return router;
}
