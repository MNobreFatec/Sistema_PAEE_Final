import { apiRequest, apiRequestBlob, apiRequestVoid } from "./api.js";

export type StatusSolicitacao =
  | "ABERTA"
  | "EM_ANALISE"
  | "EM_PREENCHIMENTO"
  | "AGUARDANDO_ASSINATURAS"
  | "APROVADA"
  | "CONCLUIDA"
  | "DEFERIDA"
  | "INDEFERIDA";

const statusSolicitacaoValues: readonly StatusSolicitacao[] = [
  "ABERTA",
  "EM_ANALISE",
  "EM_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURAS",
  "APROVADA",
  "CONCLUIDA",
  "DEFERIDA",
  "INDEFERIDA",
];

export function isStatusSolicitacao(
  value: string,
): value is StatusSolicitacao {
  return statusSolicitacaoValues.some((status) => status === value);
}

export interface SolicitacaoDto {
  id: string;
  tipo: "SOLICITACAO_PAEE";
  aluno_id: string;
  aluno_nome: string;
  matricula: string;
  categoria_funcional: string | null;
  motivo: string;
  status: StatusSolicitacao;
  criado_em: string;
  atualizado_em: string;
}

export interface SolicitacaoDetalheDto extends SolicitacaoDto {
  formulario_id: string;
  documentos_editaveis: boolean;
  deficiencia: string | null;
}

export interface SolicitacaoCriadaDto {
  id: string;
  tipo: "SOLICITACAO_PAEE";
  formulario_id: string;
  status: StatusSolicitacao;
  criado_em: string;
}

export interface SolicitacaoStatusAtualizadoDto {
  id: string;
  status: StatusSolicitacao;
  atualizado_em: string;
}

export interface ClassificarSolicitacaoInput {
  deficiencia: string;
  categoria_deficiencia: string;
}

export interface AnexoSolicitacaoDto {
  id: string;
  nome: string;
  content_type: "application/pdf";
  tamanho_bytes: number;
  enviado_em: string;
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
  encerrada_em: string | null;
  ativa: boolean;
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
  encerrada_em: string | null;
  ativa: boolean;
  criado_em: string;
}

export async function criarSolicitacao(input: {
  tipo: "SOLICITACAO_PAEE";
  motivo: string;
}): Promise<SolicitacaoCriadaDto> {
  return apiRequest<SolicitacaoCriadaDto>("/solicitacoes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listarAnexosSolicitacao(
  solicitacaoId: string,
): Promise<AnexoSolicitacaoDto[]> {
  return apiRequest<AnexoSolicitacaoDto[]>(
    `/solicitacoes/${encodeURIComponent(solicitacaoId)}/anexos`,
  );
}

export async function enviarAnexosSolicitacao(
  solicitacaoId: string,
  files: File[],
): Promise<AnexoSolicitacaoDto[]> {
  if (files.length === 0 || files.length > 10) {
    throw new TypeError("Selecione de 1 a 10 arquivos PDF.");
  }
  const formData = new FormData();
  files.forEach((file) => formData.append("arquivos", file));
  return apiRequest<AnexoSolicitacaoDto[]>(
    `/solicitacoes/${encodeURIComponent(solicitacaoId)}/anexos`,
    {
      method: "POST",
      body: formData,
    },
  );
}

export function baixarAnexoSolicitacao(
  solicitacaoId: string,
  anexoId: string,
): Promise<Blob> {
  return apiRequestBlob(
    `/solicitacoes/${encodeURIComponent(solicitacaoId)}/anexos/${encodeURIComponent(anexoId)}`,
  );
}

export function removerAnexoSolicitacao(
  solicitacaoId: string,
  anexoId: string,
): Promise<void> {
  return apiRequestVoid(
    `/solicitacoes/${encodeURIComponent(solicitacaoId)}/anexos/${encodeURIComponent(anexoId)}`,
    { method: "DELETE" },
  );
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

export function classificarSolicitacao(
  id: string,
  input: ClassificarSolicitacaoInput,
): Promise<{ id: string; deficiencia: string; categoria_deficiencia: string }> {
  return apiRequest(
    `/solicitacoes/${encodeURIComponent(id)}/classificacao`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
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

export function encerrarDesignacao(id: string): Promise<DesignacaoDto> {
  return apiRequest<DesignacaoDto>(
    `/designacoes/${encodeURIComponent(id)}/encerrar`,
    { method: "PATCH" },
  );
}
