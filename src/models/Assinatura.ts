export type PapelAssinante = "COORDENADOR" | "ASSISTENTE";

export interface AssinaturaFormulario {
  id: string;
  formularioId: string;
  usuarioId: string;
  papel: PapelAssinante;
  assinadoEm: string;
}
