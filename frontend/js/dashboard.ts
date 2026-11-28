import { listarAlunos, listarSolicitacoes } from './solicitacoes-api.js';
import type {
  AlunoAdministrativoDto,
  SolicitacaoDto,
} from './solicitacoes-api.js';
import { obterEstatisticasGerais } from './relatorios-api.js';
import type { EstatisticaMensalDto } from './relatorios-api.js';

const statusNames: Record<string, string> = {
  ABERTA: 'Aberta',
  EM_ANALISE: 'Em análise',
  EM_PREENCHIMENTO: 'Em preenchimento',
  AGUARDANDO_ASSINATURAS: 'Aguardando assinaturas',
  APROVADA: 'Aprovada',
  CONCLUIDA: 'Concluída',
  DEFERIDA: 'Deferida',
  INDEFERIDA: 'Indeferida',
};

const dashboardChart = document.getElementById('chamadosPorMes');
const recentActivities = document.getElementById('atividadesRecentes');
const statusSummary = document.getElementById('statusResumo');
const reportStatistics = document.getElementById('estatisticasRelatoriosDashboard');
const dashboardMetrics = document.querySelectorAll<HTMLElement>('.cards .metric strong');

function statusName(status: string): string {
  return statusNames[status] || status;
}

function formatDate(value: string | null): string {
  if (!value) return 'Data indisponível';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Data indisponível' : date.toLocaleDateString('pt-BR');
}

function setMetrics(rows: readonly SolicitacaoDto[]): void {
  const count = (status: string) => rows.filter(row => row.status === status).length;
  const open = count('ABERTA');
  const inProgress = [
    'EM_ANALISE',
    'EM_PREENCHIMENTO',
    'AGUARDANDO_ASSINATURAS',
    'APROVADA',
  ].reduce((total, status) => total + count(status), 0);
  const completed = count('CONCLUIDA') + count('DEFERIDA');

  [rows.length, open, inProgress, completed].forEach((value, index) => {
    const metric = dashboardMetrics[index];
    if (metric) metric.textContent = String(value);
  });
}

function renderStatusSummary(rows: readonly SolicitacaoDto[]): void {
  if (!statusSummary) return;

  const count = (status: string) => rows.filter(row => row.status === status).length;
  const groups: Array<[string, number]> = [
    ['Concluídos', count('CONCLUIDA') + count('DEFERIDA')],
    ['Em andamento', ['EM_ANALISE', 'EM_PREENCHIMENTO', 'AGUARDANDO_ASSINATURAS', 'APROVADA']
      .reduce((total, status) => total + count(status), 0)],
    ['Abertos', count('ABERTA')],
  ];
  const total = Math.max(rows.length, 1);
  const fragment = document.createDocumentFragment();

  groups.forEach(([label, value]) => {
    const group = document.createElement('div');
    const text = document.createElement('span');
    const progress = document.createElement('div');
    const bar = document.createElement('div');
    const percentage = Math.round(value / total * 100);

    text.textContent = `${label} — ${value} (${percentage}%)`;
    progress.className = 'progress';
    bar.style.width = `${percentage}%`;
    progress.append(bar);
    group.append(text, progress);
    fragment.append(group);
  });

  statusSummary.replaceChildren(fragment);
  const note = document.querySelector<HTMLElement>('.note');
  if (note) {
    note.textContent = `Indicadores atualizados com ${rows.length} solicitação(ões) registrada(s) neste ambiente.`;
  }
}

function renderMonthlyChart(rows: readonly SolicitacaoDto[]): void {
  if (!dashboardChart) return;

  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return {
      year: month.getFullYear(),
      month: month.getMonth(),
      label: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(month),
      count: 0,
    };
  });

  rows.forEach(row => {
    if (!row.criado_em) return;
    const created = new Date(row.criado_em);
    if (Number.isNaN(created.getTime())) return;
    const month = months.find(item =>
      item.year === created.getFullYear() && item.month === created.getMonth()
    );
    if (month) month.count += 1;
  });

  const highest = Math.max(...months.map(month => month.count), 1);
  const groups = months.map(month => {
    const group = document.createElement('div');
    const count = document.createElement('strong');
    const bar = document.createElement('div');
    const label = document.createElement('span');
    const height = Math.max(Math.round(month.count / highest * 150), month.count ? 8 : 0);

    group.className = 'bar-group';
    group.setAttribute('aria-label', `${month.label}: ${month.count} solicitação(ões)`);
    count.textContent = String(month.count);
    bar.className = 'bar';
    bar.style.height = `${height}px`;
    label.textContent = month.label;
    group.append(count, bar, label);
    return group;
  });

  dashboardChart.replaceChildren(...groups);
}

function renderRecentActivities(rows: readonly SolicitacaoDto[]): void {
  if (!recentActivities) return;

  const recent = [...rows]
    .sort((left, right) => {
      const leftDate = left.criado_em ? new Date(left.criado_em).getTime() : 0;
      const rightDate = right.criado_em ? new Date(right.criado_em).getTime() : 0;
      return rightDate - leftDate;
    })
    .slice(0, 5);

  if (recent.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'Nenhuma solicitação cadastrada.';
    recentActivities.replaceChildren(empty);
    return;
  }

  const items = recent.map(row => {
    const item = document.createElement('div');
    const description = document.createElement('span');
    const status = document.createElement('span');

    item.className = 'item';
    description.textContent = `Solicitação ${row.id} — ${row.motivo}`;
    status.className = 'status';
    status.textContent = `${statusName(row.status)} · ${formatDate(row.criado_em)}`;
    item.append(description, status);
    return item;
  });

  recentActivities.replaceChildren(...items);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

async function carregarResumoVisual(): Promise<void> {
  if (!dashboardChart && !recentActivities && !statusSummary && !dashboardMetrics.length && !reportStatistics) return;
  if (
    dashboardMetrics.length > 0
    && [...dashboardMetrics].every(metric => metric.closest('[hidden]') !== null)
    && (!recentActivities || recentActivities.closest('[hidden]') !== null)
    && (!reportStatistics || reportStatistics.closest('[hidden]') !== null)
  ) return;

  void carregarEstatisticasRelatorios();
  try {
    const rows = await listarSolicitacoes();
    setMetrics(rows);
    renderStatusSummary(rows);
    renderMonthlyChart(rows);
    renderRecentActivities(rows);
  } catch (error) {
    const message = `Não foi possível carregar os dados: ${errorText(error)}`;
    dashboardMetrics.forEach(metric => { metric.textContent = '—'; });
    if (dashboardChart) dashboardChart.textContent = message;
    if (recentActivities) recentActivities.textContent = message;
    if (statusSummary) statusSummary.textContent = message;
    const note = document.querySelector<HTMLElement>('.note');
    if (note) note.textContent = 'Os indicadores não foram atualizados.';
  }
}

function renderMonthlyReportStatistics(
  output: HTMLElement,
  months: EstatisticaMensalDto[],
): void {
  if (months.length === 0) {
    output.textContent = 'Ainda não há avaliações para exibir.';
    return;
  }

  const fragment = document.createDocumentFragment();
  months.forEach(month => {
    const group = document.createElement('div');
    const average = document.createElement('strong');
    const bar = document.createElement('div');
    const label = document.createElement('span');
    const summary = document.createElement('small');
    const averageText = month.media === null ? '—' : month.media.toFixed(2);
    const height = month.media === null ? 0 : Math.round(month.media / 5 * 150);
    const aspects = Object.entries(month.medias_aspectos)
      .map(([name, value]) => `${name}: ${value === null ? '—' : value.toFixed(2)}`)
      .join(' · ');

    group.className = 'bar-group';
    group.setAttribute('aria-label', `${month.mes}: média ${averageText} de 5`);
    average.textContent = averageText;
    bar.className = 'bar';
    bar.style.height = `${height}px`;
    label.textContent = month.mes;
    summary.textContent = `${month.quantidade_relatorios} relatório(s)${aspects ? ` · ${aspects}` : ''}`;
    group.append(average, bar, label, summary);
    fragment.append(group);
  });

  output.replaceChildren(fragment);
}

async function carregarEstatisticasRelatorios(): Promise<void> {
  if (!reportStatistics) return;
  reportStatistics.textContent = 'Carregando estatísticas de relatórios...';
  try {
    const result = await obterEstatisticasGerais();
    renderMonthlyReportStatistics(
      reportStatistics,
      result.estatisticas_mensais,
    );
  } catch (error) {
    reportStatistics.textContent = `Não foi possível carregar as estatísticas: ${errorText(error)}`;
  }
}

window.carregarResumoVisual = carregarResumoVisual;
document.addEventListener('paee:session-ready', () => {
  void carregarResumoVisual();
}, { once: true });

const searchStudentForm = document.getElementById('pesquisaAlunoDashboard');
const searchStudentInput = document.getElementById('buscaAlunoDashboard');
const searchStudentMessage = document.getElementById('pesquisaAlunoMensagem');

async function setupStudentDashboardSearch(): Promise<void> {
  if (!(searchStudentForm instanceof HTMLFormElement)
    || !(searchStudentInput instanceof HTMLInputElement)) return;

  let students: AlunoAdministrativoDto[];
  try {
    students = await listarAlunos();
  } catch (error) {
    if (searchStudentMessage) searchStudentMessage.textContent = errorText(error);
    return;
  }

  searchStudentForm.addEventListener('submit', event => {
    event.preventDefault();
    const query = searchStudentInput.value.trim().toLocaleLowerCase('pt-BR');
    const matches = students.filter(student =>
      `${student.nome || ''} ${student.matricula}`.toLocaleLowerCase('pt-BR').includes(query)
    );
    if (matches.length !== 1) {
      if (searchStudentMessage) {
        searchStudentMessage.textContent = matches.length
          ? 'Há mais de um aluno correspondente. Refine a pesquisa pelo nome ou matrícula.'
          : 'Nenhum aluno encontrado.';
      }
      return;
    }

    const [student] = matches;
    if (student) {
      window.location.assign(`estatisticas_aluno.html?alunoId=${encodeURIComponent(student.id)}`);
    }
  });
}

document.addEventListener('paee:session-ready', () => {
  void setupStudentDashboardSearch();
}, { once: true });
