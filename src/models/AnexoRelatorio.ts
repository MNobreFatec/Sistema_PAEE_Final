import type { StatusEnvioRelatorio } from "./Relatorio.js";

export interface AnexoRelatorio {
  nomeOriginal: string;
  tamanhoBytes: string;
  enviadoEm: string;
  etapa: Extract<
    StatusEnvioRelatorio,
    | "RASCUNHO"
    | "ENVIADO_COORDENACAO"
    | "AGUARDANDO_ASSINATURA_ASSISTENTE"
  >;
}

export interface AnexoRelatorioPersistido extends AnexoRelatorio {
  relatorioId: string;
  enviadoPor: string | null;
  storageBucket: string;
  storagePath: string;
  sha256: string | null;
}

export interface RelatorioHistoricoArquivo {
  id: string;
  titulo: string;
  dataRelatorio: string;
  anexo: AnexoRelatorio;
}
