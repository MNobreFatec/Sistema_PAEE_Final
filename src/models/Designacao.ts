export interface Designacao {
  id: string;
  alunoId: string;
  assistenteId: string;
  criadoPor: string;
  dataInicio: string;
  dataFim: string | null;
  criadoEm: string;
}

export interface CriarDesignacaoInput {
  alunoId: string;
  assistenteId: string;
  dataInicio: string;
  dataFim?: string | null;
}
