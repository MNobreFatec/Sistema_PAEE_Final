import { ApiError } from "../errors/ApiError.js";
import type {
  AssinaturaFormulario,
  PapelAssinante,
} from "../models/Assinatura.js";
import type { AssinaturaRepository } from "../repositories/assinatura.repository.js";

export interface AssinaturaAtor {
  id: string;
  perfil: PapelAssinante;
}

export interface AssinaturaServicePort {
  assinar(
    formularioId: string,
    actor: AssinaturaAtor,
  ): Promise<AssinaturaFormulario>;
  aprovar(formularioId: string, coordinatorId: string): Promise<void>;
}

export class AssinaturaService implements AssinaturaServicePort {
  constructor(private readonly repository: AssinaturaRepository) {}

  assinar(
    formularioId: string,
    actor: AssinaturaAtor,
  ): Promise<AssinaturaFormulario> {
    if (actor.perfil !== "COORDENADOR" && actor.perfil !== "ASSISTENTE") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }

    return this.repository.assinar(formularioId, actor);
  }

  aprovar(formularioId: string, coordinatorId: string): Promise<void> {
    return this.repository.aprovar(formularioId, coordinatorId);
  }
}
