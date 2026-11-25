import { apiRequest } from "./api.js";

export type StatusSolicitacao =
  | "ABERTA"
  | "EM_ANALISE"
  | "EM_PREENCHIMENTO"
  | "AGUARDANDO_ASSINATURAS"
  | "APROVADA"
  | "CONCLUIDA"
  | "INDEFERIDA";

const statusSolicitacaoValues: readonly StatusSolicitacao[] = [
  "ABERTA",
  "EM_ANALISE",
  "EM_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURAS",
  "APROVADA",
  "CONCLUIDA",
  "INDEFERIDA",
];

export function isStatusSolicitacao(
  value: string,
): value is StatusSolicitacao {
  return statusSolicitacaoValues.some((status) => status === value);
}

export interface SolicitacaoDto {
  id: string;
  aluno_id: string;
  aluno_nome: string;
  matricula: string;
  categoria_funcional: string;
  motivo: string;
  status: StatusSolicitacao;
  criado_em: string;
  atualizado_em: string;
}

export interface SolicitacaoDetalheDto extends SolicitacaoDto {
  formulario_id: string;
}

export interface SolicitacaoCriadaDto {
  id: string;
  formulario_id: string;
  status: StatusSolicitacao;
  criado_em: string;
}

export interface SolicitacaoStatusAtualizadoDto {
  id: string;
  status: StatusSolicitacao;
  atualizado_em: string;
}

export interface AlunoAdministrativoDto {
  id: string;
  matricula: string;
  nome: string;
  categoria_funcional: string;
  ativo: boolean;
}

export interface AlunoDesignadoDto {
  id: string;
  matricula: string;
  nome: string;
  categoria_funcional: string;
}

export interface UsuarioAdministrativoDto {
  id: string;
  nome: string;
  perfil: "ALUNO" | "PROFESSOR" | "ASSISTENTE" | "COORDENADOR";
  ativo: boolean;
}

export interface DesignacaoDto {
  id: string;
  aluno_id: string;
  aluno_nome: string;
  matricula: string;
  assistente_id: string;
  assistente_nome: string;
  data_inicio: string;
  data_fim: string | null;
  criado_em: string;
}

export interface CriarDesignacaoDto {
  aluno_id: string;
  assistente_id: string;
  data_inicio: string;
  data_fim: string | null;
}

export interface DesignacaoCriadaDto {
  id: string;
  aluno_id: string;
  assistente_id: string;
  data_inicio: string;
  data_fim: string | null;
  criado_em: string;
}

export async function criarSolicitacao(input: {
  motivo: string;
}): Promise<SolicitacaoCriadaDto> {
  return apiRequest<SolicitacaoCriadaDto>("/solicitacoes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listarSolicitacoes(): Promise<SolicitacaoDto[]> {
  return apiRequest<SolicitacaoDto[]>("/solicitacoes");
}

export function obterSolicitacao(id: string): Promise<SolicitacaoDetalheDto> {
  return apiRequest<SolicitacaoDetalheDto>(
    `/solicitacoes/${encodeURIComponent(id)}`,
  );
}

export function atualizarStatusSolicitacao(
  id: string,
  status: StatusSolicitacao,
): Promise<SolicitacaoStatusAtualizadoDto> {
  return apiRequest<SolicitacaoStatusAtualizadoDto>(
    `/solicitacoes/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
}

export function listarAlunos(): Promise<AlunoAdministrativoDto[]> {
  return apiRequest<AlunoAdministrativoDto[]>("/alunos");
}

export function listarAlunosDesignados(): Promise<AlunoDesignadoDto[]> {
  return apiRequest<AlunoDesignadoDto[]>("/alunos-designados");
}

export function listarUsuarios(): Promise<UsuarioAdministrativoDto[]> {
  return apiRequest<UsuarioAdministrativoDto[]>("/usuarios");
}

export function listarHistoricoAluno(
  alunoId: string,
): Promise<SolicitacaoDto[]> {
  return apiRequest<SolicitacaoDto[]>(
    `/alunos/${encodeURIComponent(alunoId)}/historico`,
  );
}

export function criarDesignacao(
  input: CriarDesignacaoDto,
): Promise<DesignacaoCriadaDto> {
  return apiRequest<DesignacaoCriadaDto>("/designacoes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listarDesignacoes(): Promise<DesignacaoDto[]> {
  return apiRequest<DesignacaoDto[]>("/designacoes");
}
