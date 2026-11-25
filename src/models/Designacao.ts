export interface Designacao {
  id: string;
  alunoId: string;
  assistenteId: string;
  criadoPor: string;
  dataInicio: string;
  dataFim: string | null;
  encerradaEm: string | null;
  ativa: boolean;
  criadoEm: string;
}

export interface CriarDesignacaoInput {
  alunoId: string;
  assistenteId: string;
  dataInicio: string;
  dataFim?: string | null;
}

export type DesignacaoCriada = Omit<Designacao, "criadoPor">;

export interface DesignacaoListaItem extends DesignacaoCriada {
  alunoNome: string;
  matricula: string;
  assistenteNome: string;
}

export interface AlunoDesignado {
  id: string;
  matricula: string;
  nome: string;
  categoriaFuncional: string;
}

export interface AlunoAdministrativo {
  id: string;
  matricula: string;
  nome: string;
  categoriaFuncional: string;
  ativo: boolean;
}
