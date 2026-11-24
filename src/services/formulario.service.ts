import type { ZodError } from "zod";
import { ApiError } from "../errors/ApiError.js";
import type {
  CategoriaDeficiencia,
  FormularioDetalhe,
  FormularioListaItem,
  SecaoFormulario,
} from "../models/Formulario.js";
import type { AssinaturaFormulario } from "../models/Assinatura.js";
import type { PerfilPaee } from "../models/Usuario.js";
import type { FormularioStore } from "../repositories/formulario.repository.js";
import { secaoFormularioSchemaPorCategoria } from "../schemas/formulario.schema.js";
import type { AssinaturaServicePort } from "./assinatura.service.js";

export interface FormularioAtor {
  id: string;
  perfil: PerfilPaee;
}

export interface FormularioServicePort {
  listar(ator: FormularioAtor): Promise<FormularioListaItem[]>;
  obter(formularioId: string, ator: FormularioAtor): Promise<FormularioDetalhe>;
  listarSecoes(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<SecaoFormulario[]>;
  salvarSecao(
    formularioId: string,
    nome: string,
    conteudo: unknown,
    ator: FormularioAtor,
  ): Promise<SecaoFormulario>;
  assinar(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<AssinaturaFormulario>;
  aprovar(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<FormularioDetalhe>;
}

function validationError(error: ZodError): ApiError {
  return new ApiError(
    400,
    "VALIDACAO_ERRO",
    "Os dados informados são inválidos.",
    error.issues.map((issue) => ({
      campo: issue.path.map(String).join(".") || "body",
      mensagem: issue.message,
    })),
  );
}

function exigirConsulta(ator: FormularioAtor): void {
  if (ator.perfil !== "COORDENADOR" && ator.perfil !== "ASSISTENTE") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

function exigirAssistente(ator: FormularioAtor): void {
  if (ator.perfil !== "ASSISTENTE") {
    throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
  }
}

function formularioNaoEncontrado(): ApiError {
  return new ApiError(
    404,
    "FORMULARIO_NAO_ENCONTRADO",
    "Formulário não encontrado.",
  );
}

export class FormularioService implements FormularioServicePort {
  constructor(
    private readonly formularios: FormularioStore,
    private readonly assinaturas: AssinaturaServicePort,
  ) {}

  listar(ator: FormularioAtor): Promise<FormularioListaItem[]> {
    exigirConsulta(ator);
    return this.formularios.listForUser(ator.id, ator.perfil);
  }

  async obter(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<FormularioDetalhe> {
    exigirConsulta(ator);
    const formulario = await this.formularios.findById(
      formularioId,
      ator.id,
      ator.perfil,
    );
    if (!formulario) {
      throw formularioNaoEncontrado();
    }

    return formulario;
  }

  async listarSecoes(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<SecaoFormulario[]> {
    const formulario = await this.obter(formularioId, ator);
    return formulario.secoes;
  }

  async salvarSecao(
    formularioId: string,
    nome: string,
    conteudo: unknown,
    ator: FormularioAtor,
  ): Promise<SecaoFormulario> {
    exigirAssistente(ator);

    const context = await this.formularios.findAccessContext(
      formularioId,
      ator.id,
      ator.perfil,
    );
    if (!context) {
      throw formularioNaoEncontrado();
    }
    if (
      context.status !== "RASCUNHO" &&
      context.status !== "EM_PREENCHIMENTO"
    ) {
      throw new ApiError(
        409,
        "FORMULARIO_BLOQUEADO",
        "O formulário não pode ser alterado após uma assinatura.",
      );
    }

    const category: CategoriaDeficiencia = context.categoriaDeficiencia;
    const section = secaoFormularioSchemaPorCategoria[category].safeParse({
      nome,
      conteudo,
    });
    if (!section.success) {
      throw validationError(section.error);
    }

    return this.formularios.saveSection(
      formularioId,
      ator.id,
      category,
      section.data,
    );
  }

  assinar(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<AssinaturaFormulario> {
    if (ator.perfil !== "COORDENADOR" && ator.perfil !== "ASSISTENTE") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }

    return this.assinaturas.assinar(formularioId, {
      id: ator.id,
      perfil: ator.perfil,
    });
  }

  async aprovar(
    formularioId: string,
    ator: FormularioAtor,
  ): Promise<FormularioDetalhe> {
    if (ator.perfil !== "COORDENADOR") {
      throw new ApiError(403, "PERMISSAO_NEGADA", "Acesso não permitido.");
    }

    await this.assinaturas.aprovar(formularioId, ator.id);
    return this.obter(formularioId, ator);
  }
}
