export const ASSUNTOS_FEEDBACK = [
  "Atendimento",
  "Usabilidade do sistema",
  "Sugestão",
  "Outro",
] as const;

export type AssuntoFeedback = (typeof ASSUNTOS_FEEDBACK)[number];
export type AvaliacaoFeedback = 1 | 2 | 3 | 4 | 5;

export interface Feedback {
  id: string;
  usuarioId: string;
  nomeSnapshot: string;
  emailSnapshot: string;
  assunto: AssuntoFeedback;
  avaliacao: AvaliacaoFeedback;
  comentario: string;
  criadoEm: string;
}

export interface FeedbackAdministrativo {
  id: string;
  nomeSnapshot: string;
  emailSnapshot: string;
  assunto: AssuntoFeedback;
  avaliacao: AvaliacaoFeedback;
  comentario: string;
  criadoEm: string;
}
