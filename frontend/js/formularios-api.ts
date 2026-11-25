import { ApiClientError, apiRequest, apiRequestBlob } from "./api.js";

export const ASPECTOS_FORMULARIO = [
  "adaptacao_ambiente",
  "ferramentas_auxilio",
  "socializacao",
  "integracao_ambiente",
  "compreensao_conteudo",
  "comportamento_sala",
] as const;

export type AspectoFormulario = (typeof ASPECTOS_FORMULARIO)[number];

export const STATUS_FORMULARIO = [
  "RASCUNHO",
  "EM_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURAS",
  "APROVADO",
] as const;

export type StatusFormulario = (typeof STATUS_FORMULARIO)[number];

export interface FormularioResumo {
  id: string;
  solicitacao_id: string;
  status: StatusFormulario;
  criado_em: string;
  atualizado_em: string;
}

export interface SecaoFormulario {
  nome: AspectoFormulario;
  conteudo: {
    nota: 1 | 2 | 3 | 4 | 5;
    comentario: string;
  };
  atualizado_em: string;
}

export interface AssinaturaFormulario {
  id: string;
  usuario_id: string;
  papel: "COORDENADOR" | "ASSISTENTE";
  assinado_em: string;
}

export interface AnexoFormulario {
  id: string;
  nome: string;
  content_type: "application/pdf";
  tamanho_bytes: number;
  enviado_em: string;
}

export interface FormularioDetalhe {
  id: string;
  solicitacao_id: string;
  status: StatusFormulario;
  secoes: SecaoFormulario[];
  assinaturas: AssinaturaFormulario[];
  anexo: AnexoFormulario | null;
}

export interface ConteudoSecaoFormulario {
  nota: 1 | 2 | 3 | 4 | 5;
  comentario: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFormularioStatus(value: unknown): value is StatusFormulario {
  return typeof value === "string" &&
    STATUS_FORMULARIO.some((status) => status === value);
}

function isAspecto(value: unknown): value is AspectoFormulario {
  return typeof value === "string" &&
    ASPECTOS_FORMULARIO.some((aspecto) => aspecto === value);
}

function invalidResponse(): never {
  throw new ApiClientError(
    "O servidor retornou dados incompatíveis com o contrato de formulários.",
    200,
    "RESPOSTA_INVALIDA",
  );
}

function parseResumo(value: unknown): FormularioResumo {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.solicitacao_id) ||
    !isFormularioStatus(value.status) ||
    !isNonEmptyString(value.criado_em) ||
    !isNonEmptyString(value.atualizado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    solicitacao_id: value.solicitacao_id,
    status: value.status,
    criado_em: value.criado_em,
    atualizado_em: value.atualizado_em,
  };
}

function parseSecao(value: unknown): SecaoFormulario {
  if (
    !isRecord(value) ||
    !isAspecto(value.nome) ||
    !isRecord(value.conteudo) ||
    !Number.isInteger(value.conteudo.nota) ||
    typeof value.conteudo.nota !== "number" ||
    value.conteudo.nota < 1 ||
    value.conteudo.nota > 5 ||
    typeof value.conteudo.comentario !== "string" ||
    !isNonEmptyString(value.atualizado_em)
  ) {
    return invalidResponse();
  }

  return {
    nome: value.nome,
    conteudo: {
      nota: value.conteudo.nota as 1 | 2 | 3 | 4 | 5,
      comentario: value.conteudo.comentario,
    },
    atualizado_em: value.atualizado_em,
  };
}

function parseAssinatura(value: unknown): AssinaturaFormulario {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.usuario_id) ||
    (value.papel !== "COORDENADOR" && value.papel !== "ASSISTENTE") ||
    !isNonEmptyString(value.assinado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    usuario_id: value.usuario_id,
    papel: value.papel,
    assinado_em: value.assinado_em,
  };
}

function parseAnexo(value: unknown): AnexoFormulario | null {
  if (value === null) {
    return null;
  }
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.nome) ||
    value.content_type !== "application/pdf" ||
    typeof value.tamanho_bytes !== "number" ||
    !Number.isSafeInteger(value.tamanho_bytes) ||
    value.tamanho_bytes < 1 ||
    value.tamanho_bytes > 10 * 1024 * 1024 ||
    !isNonEmptyString(value.enviado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    nome: value.nome,
    content_type: value.content_type,
    tamanho_bytes: value.tamanho_bytes,
    enviado_em: value.enviado_em,
  };
}

function parseFormulario(value: unknown): FormularioDetalhe {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.solicitacao_id) ||
    !isFormularioStatus(value.status) ||
    !Array.isArray(value.secoes) ||
    !Array.isArray(value.assinaturas) ||
    !("anexo" in value)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    solicitacao_id: value.solicitacao_id,
    status: value.status,
    secoes: value.secoes.map(parseSecao),
    assinaturas: value.assinaturas.map(parseAssinatura),
    anexo: parseAnexo(value.anexo),
  };
}

export async function listarFormularios(): Promise<FormularioResumo[]> {
  const value: unknown = await apiRequest("/formularios");
  if (!Array.isArray(value)) {
    return invalidResponse();
  }
  return value.map(parseResumo);
}

export async function obterFormulario(
  formularioId: string,
): Promise<FormularioDetalhe> {
  const value: unknown = await apiRequest(
    `/formularios/${encodeURIComponent(formularioId)}`,
  );
  return parseFormulario(value);
}

export async function salvarSecaoFormulario(
  formularioId: string,
  nome: AspectoFormulario,
  conteudo: ConteudoSecaoFormulario,
): Promise<SecaoFormulario> {
  if (
    !Number.isInteger(conteudo.nota) ||
    conteudo.nota < 1 ||
    conteudo.nota > 5 ||
    typeof conteudo.comentario !== "string" ||
    conteudo.comentario.length > 2000
  ) {
    throw new TypeError("O conteúdo da seção do formulário é inválido.");
  }

  const value: unknown = await apiRequest(
    `/formularios/${encodeURIComponent(formularioId)}/secoes/${encodeURIComponent(nome)}`,
    {
      method: "PUT",
      body: JSON.stringify({ conteudo }),
    },
  );
  return parseSecao(value);
}

export async function assinarFormulario(
  formularioId: string,
): Promise<Pick<AssinaturaFormulario, "id" | "papel" | "assinado_em">> {
  const value: unknown = await apiRequest(
    `/formularios/${encodeURIComponent(formularioId)}/assinaturas`,
    { method: "POST" },
  );
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    (value.papel !== "COORDENADOR" && value.papel !== "ASSISTENTE") ||
    !isNonEmptyString(value.assinado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    papel: value.papel,
    assinado_em: value.assinado_em,
  };
}

export async function aprovarFormulario(
  formularioId: string,
): Promise<FormularioDetalhe> {
  const value: unknown = await apiRequest(
    `/formularios/${encodeURIComponent(formularioId)}/aprovacao`,
    { method: "POST" },
  );
  return parseFormulario(value);
}

export async function enviarAnexoFormulario(
  formularioId: string,
  file: File,
): Promise<AnexoFormulario> {
  if (
    file.size < 1 ||
    file.size > 10 * 1024 * 1024 ||
    file.type !== "application/pdf"
  ) {
    throw new TypeError("Selecione um PDF válido de até 10 MiB.");
  }

  const body = new FormData();
  body.append("arquivo", file);
  const value: unknown = await apiRequest(
    `/formularios/${encodeURIComponent(formularioId)}/anexos`,
    { method: "POST", body },
  );
  const attachment = parseAnexo(value);
  if (!attachment) {
    return invalidResponse();
  }
  return attachment;
}

export function baixarAnexoFormulario(
  formularioId: string,
  anexoId: string,
): Promise<Blob> {
  return apiRequestBlob(
    `/formularios/${encodeURIComponent(formularioId)}/anexos/${encodeURIComponent(anexoId)}`,
  );
}
