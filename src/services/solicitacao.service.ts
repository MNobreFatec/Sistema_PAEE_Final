import { ApiError } from "../errors/ApiError.js";
import type { CriarSolicitacaoInput } from "../schemas/solicitacao.schema.js";
import type { SolicitacaoStore } from "../repositories/solicitacao.repository.js";

export class SolicitacaoService {
  constructor(private readonly repository: SolicitacaoStore) {}

  async criar(usuarioId: string, input: CriarSolicitacaoInput) {
    const aluno = await this.repository.findAlunoSolicitante(usuarioId);
    if (!aluno) {
      throw new ApiError(
        409,
        "PERFIL_ALUNO_INCOMPLETO",
        "O perfil do aluno ainda não está pronto para abrir uma solicitação.",
      );
    }

    return this.repository.createSolicitacaoWithInitialForm({
      alunoId: aluno.alunoId,
      criadoPor: aluno.usuarioId,
      categoriaId: aluno.categoriaId,
      motivo: input.motivo,
    });
  }
}
