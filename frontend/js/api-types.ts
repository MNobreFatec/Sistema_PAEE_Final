export interface ApiErrorDetail {
  campo: string;
  mensagem: string;
}

export interface ApiErrorEnvelope {
  erro: {
    codigo: string;
    mensagem: string;
    detalhes?: ApiErrorDetail[];
  };
}
