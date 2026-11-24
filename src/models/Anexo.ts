export interface AnexoFormulario {
  id: string;
  nomeOriginal: string;
  contentType: "application/pdf";
  tamanhoBytes: string;
  enviadoEm: string;
}

export interface AnexoFormularioPersistido extends AnexoFormulario {
  formularioId: string;
  enviadoPor: string;
  storageBucket: string;
  storagePath: string;
  sha256: string | null;
}
