import { ApiError } from "../errors/ApiError.js";
import type { StatusSolicitacao } from "../models/Solicitacao.js";
import { TRANSICOES_SOLICITACAO } from "../models/Solicitacao.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type {
  ClassificarSolicitacaoInput,
  CriarSolicitacaoInput,
} from "../schemas/solicitacao.schema.js";
import type { SolicitacaoStore } from "../repositories/solicitacao.repository.js";

export interface SolicitacaoAtor {
  id: string;
  perfil: PerfilPaee;
}

const transicoesAutomaticas = new Set<StatusSolicitacao>([
  "AGUARDANDO_ASSINATURAS",
  "APROVADA",
  "DEFERIDA",
]);

function exigirAcessoConsulta(perfil: PerfilPaee): void {
  if (perfil !== "ALUNO" && perfil !== "COORDENADOR") {
    throw new ApiError(
      403,
      "PERMISSAO_NEGADA",
      "Acesso não permitido.",
    );
  }
}

function exigirCoordenador(perfil: PerfilPaee): void {
  if (perfil !== "COORDENADOR") {
    throw new ApiError(
      403,
      "PERMISSAO_NEGADA",
      "Acesso não permitido.",
    );
  }
}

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

  async classificar(
    solicitacaoId: string,
    input: ClassificarSolicitacaoInput,
    ator: SolicitacaoAtor,
  ) {
    exigirCoordenador(ator.perfil);
    return this.repository.classify(
      solicitacaoId,
      input.deficiencia,
      input.categoria_deficiencia,
      ator.id,
    );
  }

  async listar(ator: SolicitacaoAtor) {
    exigirAcessoConsulta(ator.perfil);
    return this.repository.listForUser(ator.id, ator.perfil);
  }

  async obter(solicitacaoId: string, ator: SolicitacaoAtor) {
    exigirAcessoConsulta(ator.perfil);
    const solicitacao = await this.repository.findById(
      solicitacaoId,
      ator.id,
      ator.perfil,
    );
    if (!solicitacao) {
      throw new ApiError(
        404,
        "SOLICITACAO_NAO_ENCONTRADA",
        "Solicitação não encontrada.",
      );
    }

    return solicitacao;
  }

  async listarHistorico(alunoId: string, ator: SolicitacaoAtor) {
    exigirCoordenador(ator.perfil);
    const history = await this.repository.listStudentHistory(alunoId);
    if (!history) {
      throw new ApiError(
        404,
        "ALUNO_NAO_ENCONTRADO",
        "Aluno não encontrado.",
      );
    }

    return history;
  }

  async alterarStatus(
    solicitacaoId: string,
    novoStatus: StatusSolicitacao,
    ator: SolicitacaoAtor,
  ) {
    exigirCoordenador(ator.perfil);
    const statusAtual = await this.repository.findStatusForUser(
      solicitacaoId,
      ator.id,
      ator.perfil,
    );
    if (!statusAtual) {
      throw new ApiError(
        404,
        "SOLICITACAO_NAO_ENCONTRADA",
        "Solicitação não encontrada.",
      );
    }
    const deferimentoLegado =
      novoStatus === "DEFERIDA" && statusAtual === "AGUARDANDO_ASSINATURAS";
    if (transicoesAutomaticas.has(novoStatus) && !deferimentoLegado) {
      throw new ApiError(
        409,
        "TRANSICAO_RESERVADA",
        "Esta transição depende da assinatura da coordenação.",
      );
    }
    if (!TRANSICOES_SOLICITACAO[statusAtual].includes(novoStatus)) {
      throw new ApiError(
        409,
        "TRANSICAO_INVALIDA",
        "A solicitação não pode assumir esse estado a partir da situação atual.",
      );
    }

    return this.repository.changeStatus(
      solicitacaoId,
      statusAtual,
      novoStatus,
      ator.id,
    );
  }
}
