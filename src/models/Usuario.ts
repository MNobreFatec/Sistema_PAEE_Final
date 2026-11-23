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
  trocaSenhaObrigatoria: boolean;
}

export interface UsuarioPublico {
  id: string;
  email: string;
  nome: string;
  perfil: PerfilPaee;
  ativo: boolean;
}

export interface UsuarioAuthState extends UsuarioPublico {
  trocaSenhaObrigatoria: boolean;
}

export interface UsuarioAdministrativo extends UsuarioPublico {
  telefone?: string;
  matricula?: string;
  curso?: string;
  periodo?: string;
  categoria_deficiencia?: string;
}

export interface PerfilAluno {
  perfil: "ALUNO";
  dados: {
    matricula: string;
    nome: string;
    curso: string | null;
    periodo: string | null;
    categoria_deficiencia: string;
  };
}

export type PerfilUsuario = PerfilAluno;

interface UsuarioNovoBase {
  nome: string;
  email: string;
  senhaHash: string;
  telefone?: string;
}

export type UsuarioNovo =
  | (UsuarioNovoBase & {
      perfil: "ALUNO";
      matricula: string;
      categoria_deficiencia:
        | "CEGO"
        | "SURDO"
        | "AUTISMO"
        | "INTELECTUAL";
      curso?: string;
      periodo?: string;
    })
  | (UsuarioNovoBase & {
      perfil: Exclude<PerfilPaee, "ALUNO">;
    });

export interface UsuarioEdicao {
  nome?: string;
  email?: string;
  perfil?: PerfilPaee;
  matricula?: string;
  curso?: string;
  periodo?: string;
  telefone?: string;
  categoria_deficiencia?:
    | "CEGO"
    | "SURDO"
    | "AUTISMO"
    | "INTELECTUAL";
  senhaHash?: string;
}

export interface UsuarioAuthStore {
  findAuthRecordByEmail(email: string): Promise<UsuarioAuthRecord | null>;
  findAuthRecordById(id: string): Promise<UsuarioAuthRecord | null>;
  findAuthStateById(id: string): Promise<UsuarioAuthState | null>;
  findPublicById(id: string): Promise<UsuarioPublico | null>;
}

export interface UsuarioManagementStore extends UsuarioAuthStore {
  findProfileById(id: string): Promise<PerfilUsuario | null>;
  listUsers(): Promise<UsuarioAdministrativo[]>;
  createUser(
    input: UsuarioNovo,
    createdById: string,
  ): Promise<UsuarioAdministrativo>;
  changeInitialPassword(
    id: string,
    currentHash: string,
    newHash: string,
  ): Promise<void>;
  updateUser(
    id: string,
    input: UsuarioEdicao,
    actorId: string,
  ): Promise<UsuarioAdministrativo | null>;
  setUserActive(
    id: string,
    active: boolean,
    actorId: string,
  ): Promise<UsuarioAdministrativo | null>;
}
