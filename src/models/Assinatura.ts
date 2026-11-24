export const PAPEIS_ASSINANTES = ["COORDENADOR", "ASSISTENTE"] as const;

export type PapelAssinante = (typeof PAPEIS_ASSINANTES)[number];

export function isPapelAssinante(value: string): value is PapelAssinante {
  return PAPEIS_ASSINANTES.some((role) => role === value);
}

export interface AssinaturaFormulario {
  id: string;
  formularioId: string;
  usuarioId: string;
  papel: PapelAssinante;
  assinadoEm: string;
}
