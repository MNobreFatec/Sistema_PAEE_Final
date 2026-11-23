import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { AppEnv } from "../config/env.js";
import { ApiError } from "../errors/ApiError.js";
import type {
  PerfilPaee,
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
  troca_senha_obrigatoria: boolean;
}

export interface AuthenticatedUser {
  id: string;
  perfil: PerfilPaee;
  trocaSenhaObrigatoria: boolean;
}

export interface TokenAuthenticator {
  authenticateToken(token: string): Promise<AuthenticatedUser>;
}

const invalidUserPasswordHash =
  "$2b$12$RAIOj5fm57zmgeQNSsA2uemhJynB4FbUiT3YwaIerhR0EKCcE1832";

type TokenConfig = Pick<
  AppEnv,
  "AUTH_JWT_SECRET" | "AUTH_JWT_ISSUER" | "AUTH_JWT_AUDIENCE"
>;

export async function resolveAuthenticatedUser(
  token: string,
  users: UsuarioAuthStore,
  env: TokenConfig,
): Promise<AuthenticatedUser> {
  let subject: string;

  try {
    const verified = jwt.verify(token, env.AUTH_JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: env.AUTH_JWT_ISSUER,
      audience: env.AUTH_JWT_AUDIENCE,
    });

    if (
      typeof verified === "string" ||
      typeof verified.sub !== "string" ||
      typeof verified.exp !== "number"
    ) {
      throw new Error("JWT sem subject ou expiração.");
    }

    subject = verified.sub;
  } catch {
    throw new ApiError(
      401,
      "TOKEN_INVALIDO",
      "Token inválido ou expirado.",
    );
  }

  const user = await users.findAuthStateById(subject);
  if (!user || !user.ativo) {
    throw new ApiError(
      401,
      "TOKEN_INVALIDO",
      "Token inválido ou expirado.",
    );
  }

  return {
    id: user.id,
    perfil: user.perfil,
    trocaSenhaObrigatoria: user.trocaSenhaObrigatoria,
  };
}

export function toUsuarioPublico(user: UsuarioAuthRecord): UsuarioPublico {
  return {
    id: user.id,
    email: user.email,
    nome: user.nome,
    perfil: user.perfil,
    ativo: user.ativo,
  };
}

export class AuthService implements TokenAuthenticator {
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
      troca_senha_obrigatoria: user.trocaSenhaObrigatoria,
    };
  }

  async authenticateToken(token: string): Promise<AuthenticatedUser> {
    return resolveAuthenticatedUser(token, this.users, this.env);
  }
}
