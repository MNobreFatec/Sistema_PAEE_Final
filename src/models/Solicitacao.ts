export const STATUS_SOLICITACAO = [
  "ABERTA",
  "EM_ANALISE",
  "EM_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURAS",
  "APROVADA",
  "CONCLUIDA",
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
  EM_PREENCHIMENTO: ["AGUARDANDO_ASSINATURAS", "EM_ANALISE"],
  AGUARDANDO_ASSINATURAS: ["APROVADA", "EM_PREENCHIMENTO"],
  APROVADA: ["CONCLUIDA"],
  CONCLUIDA: [],
  INDEFERIDA: [],
};

export interface Solicitacao {
  id: string;
  alunoId: string;
  criadoPor: string;
  categoriaId: string;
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
  categoriaFuncional: string;
  motivo: string;
  status: StatusSolicitacao;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SolicitacaoDetalhe extends SolicitacaoListaItem {
  formularioId: string;
  documentosEditaveis: boolean;
}

export interface StatusSolicitacaoAtualizado {
  id: string;
  status: StatusSolicitacao;
  atualizadoEm: string;
}
