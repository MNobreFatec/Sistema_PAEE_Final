import { Router } from "express";
import { createRelatorioController } from "../controllers/relatorio.controller.js";
import { createRelatorioArquivoController } from "../controllers/relatorio-arquivo.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorize } from "../middlewares/authorize.js";
import { requirePasswordChangeComplete } from "../middlewares/passwordChange.js";
import { receivePdf } from "../middlewares/pdfUpload.js";
import type { TokenAuthenticator } from "../services/auth.service.js";
import type { RelatorioArquivoServicePort } from "../services/relatorio-arquivo.service.js";
import type { RelatorioServicePort } from "../services/relatorio.service.js";

export function createRelatorioRouter(
  relatorios: RelatorioServicePort,
  arquivos: RelatorioArquivoServicePort,
  auth: TokenAuthenticator,
) {
  const router = Router();
  const controller = createRelatorioController(relatorios);
  const arquivoController = createRelatorioArquivoController(arquivos);
  const arquivoAccess = [
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR", "ASSISTENTE"),
  ];

  router.get(
    "/relatorios/historico/:alunoId",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    arquivoController.studentHistory,
  );
  router.post(
    "/relatorios/:id/anexo",
    ...arquivoAccess,
    receivePdf,
    arquivoController.upload,
  );
  router.get(
    "/relatorios/:id/anexo",
    ...arquivoAccess,
    arquivoController.metadata,
  );
  router.get(
    "/relatorios/:id/anexo/arquivo",
    ...arquivoAccess,
    arquivoController.download,
  );
  router.post(
    "/relatorios",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.criar,
  );
  router.put(
    "/relatorios/:id",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.atualizar,
  );
  router.post(
    "/relatorios/:id/enviar",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.enviar,
  );
  router.post(
    "/relatorios/:id/revisao",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("COORDENADOR"),
    controller.revisar,
  );
  router.post(
    "/relatorios/:id/finalizar",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE"),
    controller.finalizar,
  );
  router.get(
    "/relatorios",
    authenticate(auth),
    requirePasswordChangeComplete(),
    authorize("ASSISTENTE", "COORDENADOR"),
    controller.listar,
  );

  return router;
}
