import { Router } from "express";
import { apiV1Router } from "./v1/index.js";

export const routes = Router();

routes.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

routes.use("/api/v1", apiV1Router);