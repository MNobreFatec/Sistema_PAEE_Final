export const PERFIS_PAEE = [
  "ALUNO",
  "PROFESSOR",
  "ASSISTENTE",
  "COORDENADOR",
] as const;

export type PerfilPaee = (typeof PERFIS_PAEE)[number];

export interface UsuarioAuthRecord {
  id: string;
  email: string;
  nome: string;
  perfil: PerfilPaee;
  ativo: boolean;
  senhaHash: string;
}

export interface UsuarioPublico {
  id: string;
  email: string;
  nome: string;
  perfil: PerfilPaee;
  ativo: boolean;
}

export interface UsuarioAuthStore {
  findAuthRecordByEmail(email: string): Promise<UsuarioAuthRecord | null>;
  findPublicById(id: string): Promise<UsuarioPublico | null>;
}
