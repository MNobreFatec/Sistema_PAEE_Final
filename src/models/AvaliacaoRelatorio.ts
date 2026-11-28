export type NotaRelatorio = 1 | 2 | 3 | 4 | 5;

export interface AvaliacaoRelatorio {
  aspectoCodigo: string;
  aspectoNome: string;
  nota: NotaRelatorio;
  comentario: string;
}
