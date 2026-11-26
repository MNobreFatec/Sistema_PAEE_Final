import type { AvaliacaoRelatorio } from "./AvaliacaoRelatorio.js";

export const TIPOS_RELATORIO = [
  "Atendimentos",
  "Chamados",
  "Acompanhamento",
  "Geral",
] as const;

export type TipoRelatorio = (typeof TIPOS_RELATORIO)[number];

export const SITUACOES_RELATORIO = [
  "Aberto",
  "Em andamento",
  "Concluído",
] as const;

export type SituacaoRelatorio = (typeof SITUACOES_RELATORIO)[number];

export type StatusEnvioRelatorio =
  | "RASCUNHO"
  | "ENVIADO_COORDENACAO"
  | "AGUARDANDO_ASSINATURA_ASSISTENTE"
  | "FINALIZADO";

export interface Relatorio {
  id: string;
  alunoId: string;
  assistenteAutorId: string;
  designacaoId: string | null;
  categoriaIdSnapshot: string;
  categoriaFuncional: string;
  dataRelatorio: string;
  materia: string;
  titulo: string;
  tipo: TipoRelatorio;
  descricao: string;
  observacao: string;
  camposEspecificos: Record<string, unknown>;
  situacao: SituacaoRelatorio;
  statusEnvio: StatusEnvioRelatorio;
  enviadoEm: string | null;
  coordenadorRevisorId: string | null;
  coordenadorRevisouEm: string | null;
  parecerCoordenacao: string | null;
  assistenteAssinouEm: string | null;
  criadoEm: string;
  avaliacoes: AvaliacaoRelatorio[];
}
