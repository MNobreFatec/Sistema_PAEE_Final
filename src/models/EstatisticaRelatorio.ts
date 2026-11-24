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
