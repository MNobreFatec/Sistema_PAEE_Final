export const STATUS_SOLICITACAO = [
  "ABERTA",
  "EM_ANALISE",
  "EM_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURAS",
  "APROVADA",
  "CONCLUIDA",
  "DEFERIDA",
  "INDEFERIDA",
] as const;

export type StatusSolicitacao = (typeof STATUS_SOLICITACAO)[number];

export function isStatusSolicitacao(value: string): value is StatusSolicitacao {
  return STATUS_SOLICITACAO.some((status) => status === value);
}

export const TRANSICOES_SOLICITACAO: Record<
  StatusSolicitacao,
  readonly StatusSolicitacao[]
> = {
  ABERTA: ["EM_ANALISE", "INDEFERIDA"],
  EM_ANALISE: ["EM_PREENCHIMENTO", "INDEFERIDA"],
  EM_PREENCHIMENTO: [],
  AGUARDANDO_ASSINATURAS: ["DEFERIDA"],
  APROVADA: ["CONCLUIDA"],
  CONCLUIDA: [],
  DEFERIDA: [],
  INDEFERIDA: [],
};

export interface Solicitacao {
  id: string;
  alunoId: string;
  criadoPor: string;
  categoriaId: string | null;
  motivo: string;
  status: StatusSolicitacao;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SolicitacaoListaItem {
  id: string;
  alunoId: string;
  alunoNome: string;
  matricula: string;
  categoriaFuncional: string | null;
  motivo: string;
  status: StatusSolicitacao;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SolicitacaoDetalhe extends SolicitacaoListaItem {
  formularioId: string;
  documentosEditaveis: boolean;
  deficiencia: string | null;
}

export interface StatusSolicitacaoAtualizado {
  id: string;
  status: StatusSolicitacao;
  atualizadoEm: string;
}
