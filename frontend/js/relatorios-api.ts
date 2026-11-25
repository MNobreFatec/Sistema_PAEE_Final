import { ApiClientError, apiRequest } from "./api.js";

export const TIPOS_RELATORIO = [
  "Atendimentos",
  "Chamados",
  "Acompanhamento",
  "Geral",
] as const;

export type TipoRelatorio = (typeof TIPOS_RELATORIO)[number];

export const SITUACOES_RELATORIO = [
  "Aberto",
  "Em andamento",
  "Concluído",
] as const;

export type SituacaoRelatorio = (typeof SITUACOES_RELATORIO)[number];
export type StatusEnvioRelatorio = "RASCUNHO" | "ENVIADO_COORDENACAO";

const ASPECTOS_RELATORIO = [
  "adaptacao_ambiente",
  "ferramentas_auxilio",
  "socializacao",
  "integracao_ambiente",
  "compreensao_conteudo",
  "comportamento_sala",
] as const;

export interface AvaliacaoRelatorioDto {
  nota: 1 | 2 | 3 | 4 | 5;
  comentario: string;
}

export interface RelatorioDto {
  id: string;
  aluno_id: string;
  categoria_funcional: string;
  data_relatorio: string;
  data_inicio: string;
  data_fim: string;
  materia: string;
  titulo: string;
  tipo: TipoRelatorio;
  descricao: string;
  observacao: string;
  situacao: SituacaoRelatorio;
  status_envio: StatusEnvioRelatorio;
  enviado_em: string | null;
  criado_em: string;
  avaliacoes: Record<string, AvaliacaoRelatorioDto>;
}

export interface CriarRelatorioInput {
  aluno_id: string;
  data_relatorio: string;
  data_inicio: string;
  data_fim: string;
  materia: string;
  titulo: string;
  tipo: "Acompanhamento";
  descricao: string;
  observacao?: string;
  situacao: SituacaoRelatorio;
  avaliacoes: Record<string, AvaliacaoRelatorioDto>;
}

export interface CursorPage<T> {
  items: T[];
  next_cursor: string | null;
}

export interface EstatisticaMensalDto {
  mes: string;
  quantidade_relatorios: number;
  media: number | null;
  medias_aspectos: Record<string, number | null>;
}

export interface EstatisticasGeraisDto {
  materias: string[];
  estatisticas_mensais: EstatisticaMensalDto[];
}

export interface EstatisticaAlunoDto extends EstatisticasGeraisDto {
  aluno: {
    id: string;
    matricula: string;
    nome: string;
    categoria_funcional: string;
  };
  aspectos: Array<{ codigo: string; nome: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isNonEmptyText(value: unknown): value is string {
  return isText(value) && value.trim().length > 0;
}

function invalidResponse(): never {
  throw new ApiClientError(
    "O servidor retornou dados incompatíveis com o contrato de relatórios.",
    200,
    "RESPOSTA_INVALIDA",
  );
}

function isTipo(value: unknown): value is TipoRelatorio {
  return typeof value === "string" &&
    TIPOS_RELATORIO.some((tipo) => tipo === value);
}

function isSituacao(value: unknown): value is SituacaoRelatorio {
  return typeof value === "string" &&
    SITUACOES_RELATORIO.some((situacao) => situacao === value);
}

function isStatusEnvio(value: unknown): value is StatusEnvioRelatorio {
  return value === "RASCUNHO" || value === "ENVIADO_COORDENACAO";
}

function parseAvaliacao(value: unknown): AvaliacaoRelatorioDto {
  if (
    !isRecord(value) ||
    typeof value.nota !== "number" ||
    !Number.isInteger(value.nota) ||
    value.nota < 1 ||
    value.nota > 5 ||
    !isText(value.comentario) ||
    value.comentario.length > 2000
  ) {
    return invalidResponse();
  }

  return {
    nota: value.nota as AvaliacaoRelatorioDto["nota"],
    comentario: value.comentario,
  };
}

function parseAvaliacoes(value: unknown): Record<string, AvaliacaoRelatorioDto> {
  if (!isRecord(value)) {
    return invalidResponse();
  }

  const entries = Object.entries(value);
  if (
    entries.length !== 2 ||
    entries.some(([aspecto]) =>
      !ASPECTOS_RELATORIO.some((valid) => valid === aspecto)
    )
  ) {
    return invalidResponse();
  }

  return Object.fromEntries(
    entries.map(([aspecto, avaliacao]) => [aspecto, parseAvaliacao(avaliacao)]),
  );
}

function parseRelatorio(value: unknown): RelatorioDto {
  if (
    !isRecord(value) ||
    !isNonEmptyText(value.id) ||
    !isNonEmptyText(value.aluno_id) ||
    !isNonEmptyText(value.categoria_funcional) ||
    !isNonEmptyText(value.data_relatorio) ||
    !isNonEmptyText(value.data_inicio) ||
    !isNonEmptyText(value.data_fim) ||
    !isNonEmptyText(value.materia) ||
    !isNonEmptyText(value.titulo) ||
    !isTipo(value.tipo) ||
    !isText(value.descricao) ||
    !isText(value.observacao) ||
    !isSituacao(value.situacao) ||
    !isStatusEnvio(value.status_envio) ||
    !(value.enviado_em === null || isNonEmptyText(value.enviado_em)) ||
    !isNonEmptyText(value.criado_em)
  ) {
    return invalidResponse();
  }

  return {
    id: value.id,
    aluno_id: value.aluno_id,
    categoria_funcional: value.categoria_funcional,
    data_relatorio: value.data_relatorio,
    data_inicio: value.data_inicio,
    data_fim: value.data_fim,
    materia: value.materia,
    titulo: value.titulo,
    tipo: value.tipo,
    descricao: value.descricao,
    observacao: value.observacao,
    situacao: value.situacao,
    status_envio: value.status_envio,
    enviado_em: value.enviado_em,
    criado_em: value.criado_em,
    avaliacoes: parseAvaliacoes(value.avaliacoes),
  };
}

function parseCursorPage<T>(
  value: unknown,
  parseItem: (item: unknown) => T,
): CursorPage<T> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    !(value.next_cursor === null || isNonEmptyText(value.next_cursor))
  ) {
    return invalidResponse();
  }

  return {
    items: value.items.map(parseItem),
    next_cursor: value.next_cursor,
  };
}

function parseStatisticValue(value: unknown): number | null {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 5
  ) {
    return invalidResponse();
  }
  return value;
}

function parseMonthlyStatistic(value: unknown): EstatisticaMensalDto {
  if (
    !isRecord(value) ||
    !isText(value.mes) ||
    !/^\d{4}-\d{2}$/.test(value.mes) ||
    typeof value.quantidade_relatorios !== "number" ||
    !Number.isSafeInteger(value.quantidade_relatorios) ||
    value.quantidade_relatorios < 0 ||
    !isRecord(value.medias_aspectos)
  ) {
    return invalidResponse();
  }

  const aspects = Object.fromEntries(
    Object.entries(value.medias_aspectos).map(([name, average]) => [
      name,
      parseStatisticValue(average),
    ]),
  );

  return {
    mes: value.mes,
    quantidade_relatorios: value.quantidade_relatorios,
    media: parseStatisticValue(value.media),
    medias_aspectos: aspects,
  };
}

function parseGeneralStatistics(value: unknown): EstatisticasGeraisDto {
  if (
    !isRecord(value) ||
    !Array.isArray(value.materias) ||
    !value.materias.every(isText) ||
    !Array.isArray(value.estatisticas_mensais)
  ) {
    return invalidResponse();
  }

  return {
    materias: value.materias,
    estatisticas_mensais: value.estatisticas_mensais.map(
      parseMonthlyStatistic,
    ),
  };
}

function parseStudentStatistics(value: unknown): EstatisticaAlunoDto {
  if (
    !isRecord(value) ||
    !isRecord(value.aluno) ||
    !isNonEmptyText(value.aluno.id) ||
    !isNonEmptyText(value.aluno.matricula) ||
    !isNonEmptyText(value.aluno.nome) ||
    !isNonEmptyText(value.aluno.categoria_funcional) ||
    !Array.isArray(value.aspectos) ||
    !value.aspectos.every(
      (aspect) =>
        isRecord(aspect) &&
        isNonEmptyText(aspect.codigo) &&
        isNonEmptyText(aspect.nome),
    )
  ) {
    return invalidResponse();
  }

  const general = parseGeneralStatistics(value);
  return {
    ...general,
    aluno: {
      id: value.aluno.id,
      matricula: value.aluno.matricula,
      nome: value.aluno.nome,
      categoria_funcional: value.aluno.categoria_funcional,
    },
    aspectos: value.aspectos,
  };
}

function assertCreateInput(input: CriarRelatorioInput): void {
  if (
    !/^alu_[0-9a-f-]{36}$/i.test(input.aluno_id) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.data_relatorio) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.data_inicio) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.data_fim) ||
    input.data_fim < input.data_inicio ||
    !input.materia.trim() ||
    input.materia.length > 120 ||
    !input.titulo.trim() ||
    input.titulo.length > 200 ||
    !input.descricao.trim() ||
    (input.observacao !== undefined && typeof input.observacao !== "string") ||
    input.tipo !== "Acompanhamento" ||
    !isSituacao(input.situacao)
  ) {
    throw new TypeError("Os dados do relatório são inválidos.");
  }

  const evaluations = Object.entries(input.avaliacoes);
  if (
    evaluations.length !== 2 ||
    evaluations.some(([aspect, evaluation]) => {
      if (
        !ASPECTOS_RELATORIO.some((valid) => valid === aspect) ||
        !evaluation ||
        typeof evaluation !== "object"
      ) {
        return true;
      }

      return typeof evaluation.nota !== "number" ||
        !Number.isInteger(evaluation.nota) ||
        evaluation.nota < 1 ||
        evaluation.nota > 5 ||
        typeof evaluation.comentario !== "string" ||
        evaluation.comentario.length > 2000;
    })
  ) {
    throw new TypeError("As avaliações do relatório são inválidas.");
  }
}

export async function criarRelatorio(
  input: CriarRelatorioInput,
): Promise<RelatorioDto> {
  assertCreateInput(input);
  const value: unknown = await apiRequest("/relatorios", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return parseRelatorio(value);
}

export async function atualizarRelatorio(
  id: string,
  input: CriarRelatorioInput,
): Promise<RelatorioDto> {
  assertCreateInput(input);
  const value: unknown = await apiRequest(
    `/relatorios/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
  return parseRelatorio(value);
}

export async function enviarRelatorio(id: string): Promise<RelatorioDto> {
  const value: unknown = await apiRequest(
    `/relatorios/${encodeURIComponent(id)}/enviar`,
    { method: "POST" },
  );
  return parseRelatorio(value);
}

export async function listarRelatorios(options: {
  limit?: number;
  cursor?: string | null;
} = {}): Promise<CursorPage<RelatorioDto>> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 50),
  });
  if (options.cursor) params.set("cursor", options.cursor);

  const value: unknown = await apiRequest(`/relatorios?${params}`);
  return parseCursorPage(value, parseRelatorio);
}

function statisticsPath(path: string, materia?: string): string {
  const params = new URLSearchParams();
  if (materia) params.set("materia", materia);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export async function obterEstatisticasGerais(
  materia?: string,
): Promise<EstatisticasGeraisDto> {
  const value: unknown = await apiRequest(
    statisticsPath("/relatorios/estatisticas", materia),
  );
  return parseGeneralStatistics(value);
}

export async function obterEstatisticasAluno(
  alunoId: string,
  materia?: string,
): Promise<EstatisticaAlunoDto> {
  const value: unknown = await apiRequest(
    statisticsPath(
      `/alunos/${encodeURIComponent(alunoId)}/estatisticas`,
      materia,
    ),
  );
  return parseStudentStatistics(value);
}
