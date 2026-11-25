export interface EstatisticaMensalRelatorio {
  mes: string;
  quantidadeRelatorios: number;
  media: number;
  mediasAspectos: Record<string, number>;
}

export interface EstatisticaRelatorio {
  materias: string[];
  estatisticasMensais: EstatisticaMensalRelatorio[];
}

export interface AspectoEstatisticaRelatorio {
  codigo: string;
  nome: string;
}

export interface AlunoEstatisticaRelatorio {
  id: string;
  matricula: string;
  nome: string;
  categoriaFuncional: string;
}

export interface EstatisticaRelatorioAluno extends EstatisticaRelatorio {
  aluno: AlunoEstatisticaRelatorio;
  aspectos: AspectoEstatisticaRelatorio[];
}
