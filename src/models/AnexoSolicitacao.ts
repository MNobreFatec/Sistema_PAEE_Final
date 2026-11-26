export interface AnexoSolicitacao {
  id: string;
  nomeOriginal: string;
  contentType: "application/pdf";
  tamanhoBytes: string;
  enviadoEm: string;
}

export interface AnexoSolicitacaoPersistido extends AnexoSolicitacao {
  solicitacaoId: string;
  enviadoPor: string;
  storageBucket: string;
  storagePath: string;
  sha256: string | null;
}
