import { ApiError } from "../errors/ApiError.js";
import type {
  AlunoAdministrativo,
  AlunoDesignado,
  CriarDesignacaoInput,
  DesignacaoCriada,
  DesignacaoListaItem,
} from "../models/Designacao.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { DesignacaoStore } from "../repositories/designacao.repository.js";
import { criarDesignacaoSchema } from "../schemas/designacao.schema.js";

export interface DesignacaoAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface DesignacaoServicePort {
  criar(
    ator: DesignacaoAtor,
    input: CriarDesignacaoInput,
  ): Promise<DesignacaoCriada>;
  listar(ator: DesignacaoAtor): Promise<DesignacaoListaItem[]>;
  encerrar(
    ator: DesignacaoAtor,
    designacaoId: string,
  ): Promise<DesignacaoListaItem>;
  listarAlunos(ator: DesignacaoAtor): Promise<AlunoAdministrativo[]>;
  listarAlunosDesignados(ator: DesignacaoAtor): Promise<AlunoDesignado[]>;
}

function exigirPerfil(ator: DesignacaoAtor, perfil: PerfilPaee): void {
  if (ator.perfil !== perfil) {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

export class DesignacaoService implements DesignacaoServicePort {
  constructor(private readonly designacoes: DesignacaoStore) {}

  async criar(
    ator: DesignacaoAtor,
    input: CriarDesignacaoInput,
  ): Promise<DesignacaoCriada> {
    exigirPerfil(ator, "COORDENADOR");
    const parsedInput = criarDesignacaoSchema.safeParse({
      aluno_id: input.alunoId,
      assistente_id: input.assistenteId,
      data_inicio: input.dataInicio,
      data_fim: input.dataFim,
    });
    if (!parsedInput.success) {
      throw new ApiError(
        400,
        "VALIDACAO_ERRO",
        "Os dados informados são inválidos.",
        parsedInput.error.issues.map((issue) => ({
          campo: issue.path.map(String).join(".") || "body",
          mensagem: issue.message,
        })),
      );
    }

    return this.designacoes.create(ator.id, {
      alunoId: parsedInput.data.aluno_id,
      assistenteId: parsedInput.data.assistente_id,
      dataInicio: parsedInput.data.data_inicio,
      ...(parsedInput.data.data_fim === undefined
        ? {}
        : { dataFim: parsedInput.data.data_fim }),
    });
  }

  listar(ator: DesignacaoAtor): Promise<DesignacaoListaItem[]> {
    exigirPerfil(ator, "COORDENADOR");
    return this.designacoes.listAll();
  }

  encerrar(
    ator: DesignacaoAtor,
    designacaoId: string,
  ): Promise<DesignacaoListaItem> {
    exigirPerfil(ator, "COORDENADOR");
    return this.designacoes.end(ator.id, designacaoId);
  }

  listarAlunos(ator: DesignacaoAtor): Promise<AlunoAdministrativo[]> {
    exigirPerfil(ator, "COORDENADOR");
    return this.designacoes.listStudents();
  }

  listarAlunosDesignados(
    ator: DesignacaoAtor,
  ): Promise<AlunoDesignado[]> {
    exigirPerfil(ator, "ASSISTENTE");
    return this.designacoes.listActiveStudentsForAssistant(ator.id);
  }
}
