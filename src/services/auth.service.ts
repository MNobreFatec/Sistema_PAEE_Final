import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { AppEnv } from "../config/env.js";
import { ApiError } from "../errors/ApiError.js";
import type {
  UsuarioAuthRecord,
  UsuarioAuthStore,
  UsuarioPublico,
} from "../models/Usuario.js";

type AuthConfig = Pick<
  AppEnv,
  | "AUTH_JWT_SECRET"
  | "AUTH_JWT_ISSUER"
  | "AUTH_JWT_AUDIENCE"
  | "AUTH_JWT_EXPIRES_IN_SECONDS"
>;

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  usuario: UsuarioPublico;
}

const invalidUserPasswordHash =
  "$2b$12$RAIOj5fm57zmgeQNSsA2uemhJynB4FbUiT3YwaIerhR0EKCcE1832";

export function toUsuarioPublico(user: UsuarioAuthRecord): UsuarioPublico {
  return {
    id: user.id,
    email: user.email,
    nome: user.nome,
    perfil: user.perfil,
    ativo: user.ativo,
  };
}

export class AuthService {
  constructor(
    private readonly users: UsuarioAuthStore,
    private readonly env: AuthConfig,
  ) {}

  async login(email: string, senha: string): Promise<LoginResponse> {
    const user = await this.users.findAuthRecordByEmail(email);
    const passwordMatches = await bcrypt.compare(
      senha,
      user?.senhaHash ?? invalidUserPasswordHash,
    );

    if (!user || !user.ativo || !passwordMatches) {
      throw new ApiError(
        401,
        "CREDENCIAIS_INVALIDAS",
        "E-mail ou senha inválidos.",
      );
    }

    const accessToken = jwt.sign({}, this.env.AUTH_JWT_SECRET, {
      algorithm: "HS256",
      subject: user.id,
      issuer: this.env.AUTH_JWT_ISSUER,
      audience: this.env.AUTH_JWT_AUDIENCE,
      expiresIn: this.env.AUTH_JWT_EXPIRES_IN_SECONDS,
    });

    return {
      access_token: accessToken,
      token_type: "bearer",
      usuario: toUsuarioPublico(user),
    };
  }
}
