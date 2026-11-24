import type { AnexoFormulario } from "./Anexo.js";
import type { AssinaturaFormulario } from "./Assinatura.js";

export const STATUS_FORMULARIO = [
  "RASCUNHO",
  "EM_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURAS",
  "APROVADO",
] as const;

export type StatusFormulario = (typeof STATUS_FORMULARIO)[number];

export function isStatusFormulario(value: string): value is StatusFormulario {
  return STATUS_FORMULARIO.some((status) => status === value);
}

export const TRANSICOES_FORMULARIO: Record<
  StatusFormulario,
  readonly StatusFormulario[]
> = {
  RASCUNHO: ["EM_PREENCHIMENTO"],
  EM_PREENCHIMENTO: ["AGUARDANDO_ASSINATURAS"],
  AGUARDANDO_ASSINATURAS: ["EM_PREENCHIMENTO", "APROVADO"],
  APROVADO: [],
};

export function isTransicaoFormularioValida(
  atual: StatusFormulario,
  proximo: StatusFormulario,
): boolean {
  return TRANSICOES_FORMULARIO[atual].includes(proximo);
}

export const CATEGORIAS_DEFICIENCIA = [
  "CEGO",
  "SURDO",
  "INTELECTUAL",
  "AUTISMO",
] as const;

export type CategoriaDeficiencia = (typeof CATEGORIAS_DEFICIENCIA)[number];

export function isCategoriaDeficiencia(
  value: string,
): value is CategoriaDeficiencia {
  return CATEGORIAS_DEFICIENCIA.some((category) => category === value);
}

export const ASPECTOS_AVALIACAO = [
  "adaptacao_ambiente",
  "ferramentas_auxilio",
  "socializacao",
  "integracao_ambiente",
  "compreensao_conteudo",
  "comportamento_sala",
] as const;

export type AspectoAvaliacao = (typeof ASPECTOS_AVALIACAO)[number];

export const ASPECTOS_AVALIACAO_POR_CATEGORIA = {
  CEGO: ["adaptacao_ambiente", "ferramentas_auxilio"],
  SURDO: ["adaptacao_ambiente", "ferramentas_auxilio"],
  INTELECTUAL: ["compreensao_conteudo", "comportamento_sala"],
  AUTISMO: ["socializacao", "integracao_ambiente"],
} as const satisfies Record<CategoriaDeficiencia, readonly AspectoAvaliacao[]>;

export type NotaAvaliacao = 1 | 2 | 3 | 4 | 5;

export interface ConteudoAvaliacaoAspecto {
  nota: NotaAvaliacao;
  comentario: string;
}

export interface Formulario {
  id: string;
  solicitacaoId: string;
  assistenteAutorId: string | null;
  status: StatusFormulario;
  criadoEm: string;
  atualizadoEm: string;
}

export interface FormularioListaItem {
  id: string;
  solicitacaoId: string;
  status: StatusFormulario;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SecaoFormulario {
  nome: AspectoAvaliacao;
  conteudo: ConteudoAvaliacaoAspecto;
  atualizadoPor: string | null;
  atualizadoEm: string;
}

export interface FormularioDetalhe extends Formulario {
  secoes: SecaoFormulario[];
  assinaturas: AssinaturaFormulario[];
  anexo: AnexoFormulario | null;
}
