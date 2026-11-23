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
