import bcrypt from "bcrypt";
import { ApiError } from "../errors/ApiError.js";
import type {
  UsuarioManagementStore,
  UsuarioEdicao,
  UsuarioPublico,
} from "../models/Usuario.js";
import type {
  AtualizarUsuarioInput,
  CriarUsuarioInput,
  TrocarSenhaInicialInput,
} from "../schemas/usuario.schema.js";
import type { AuthenticatedUser } from "./auth.service.js";

const bcryptSaltRounds = 12;

export class UsuarioService {
  constructor(private readonly users: UsuarioManagementStore) {}

  async getMe(id: string): Promise<UsuarioPublico> {
    const user = await this.users.findPublicById(id);
    if (!user) {
      throw new ApiError(
        404,
        "USUARIO_NAO_ENCONTRADO",
        "Usuário não encontrado.",
      );
    }

    return user;
  }

  async getProfile(id: string) {
    const profile = await this.users.findProfileById(id);
    if (!profile) {
      throw new ApiError(
        404,
        "PERFIL_NAO_ENCONTRADO",
        "Perfil relacionado não encontrado.",
      );
    }

    return profile;
  }

  async changeInitialPassword(
    id: string,
    input: TrocarSenhaInicialInput,
  ): Promise<void> {
    const user = await this.users.findAuthRecordById(id);
    if (!user || !user.ativo) {
      throw new ApiError(
        401,
        "TOKEN_INVALIDO",
        "Token inválido ou expirado.",
      );
    }
    if (!user.trocaSenhaObrigatoria) {
      throw new ApiError(
        409,
        "TROCA_SENHA_NAO_NECESSARIA",
        "A conta não exige troca da senha inicial.",
      );
    }

    const passwordMatches = await bcrypt.compare(
      input.senha_atual,
      user.senhaHash,
    );
    if (!passwordMatches) {
      throw new ApiError(
        400,
        "SENHA_ATUAL_INVALIDA",
        "A senha temporária informada está incorreta.",
      );
    }

    const newHash = await bcrypt.hash(input.nova_senha, bcryptSaltRounds);
    await this.users.changeInitialPassword(id, user.senhaHash, newHash);
  }

  async listUsers() {
    return this.users.listUsers();
  }

  async createUser(
    input: CriarUsuarioInput,
    actor: AuthenticatedUser,
  ) {
    const senhaHash = await bcrypt.hash(input.senha, bcryptSaltRounds);
    const common = {
      nome: input.nome,
      email: input.email,
      senhaHash,
      ...(input.telefone === undefined ? {} : { telefone: input.telefone }),
    };

    if (input.perfil === "ALUNO") {
      return this.users.createUser(
        {
          ...common,
          perfil: "ALUNO",
          matricula: input.matricula,
          categoria_deficiencia: input.categoria_deficiencia,
          ...(input.curso === undefined ? {} : { curso: input.curso }),
          ...(input.periodo === undefined ? {} : { periodo: input.periodo }),
        },
        actor.id,
      );
    }

    return this.users.createUser(
      { ...common, perfil: input.perfil },
      actor.id,
    );
  }

  async updateUser(
    id: string,
    input: AtualizarUsuarioInput,
    actor: AuthenticatedUser,
  ) {
    if (
      actor.id === id &&
      input.perfil !== undefined &&
      input.perfil !== actor.perfil
    ) {
      throw new ApiError(
        403,
        "PERMISSAO_NEGADA",
        "Não é permitido alterar o próprio perfil.",
      );
    }

    const fields: UsuarioEdicao = {};
    if (input.nome !== undefined) fields.nome = input.nome;
    if (input.email !== undefined) fields.email = input.email;
    if (input.perfil !== undefined) fields.perfil = input.perfil;
    if (input.matricula !== undefined) fields.matricula = input.matricula;
    if (input.curso !== undefined) fields.curso = input.curso;
    if (input.periodo !== undefined) fields.periodo = input.periodo;
    if (input.telefone !== undefined) fields.telefone = input.telefone;
    if (input.categoria_deficiencia !== undefined) {
      fields.categoria_deficiencia = input.categoria_deficiencia;
    }
    if (input.senha !== undefined) {
      fields.senhaHash = await bcrypt.hash(input.senha, bcryptSaltRounds);
    }

    const updated = await this.users.updateUser(
      id,
      fields,
      actor.id,
    );
    if (!updated) {
      throw new ApiError(
        404,
        "USUARIO_NAO_ENCONTRADO",
        "Usuário não encontrado.",
      );
    }

    return updated;
  }

  async setUserActive(
    id: string,
    active: boolean,
    actor: AuthenticatedUser,
  ) {
    const updated = await this.users.setUserActive(id, active, actor.id);
    if (!updated) {
      throw new ApiError(
        404,
        "USUARIO_NAO_ENCONTRADO",
        "Usuário não encontrado.",
      );
    }

    return updated;
  }
}
