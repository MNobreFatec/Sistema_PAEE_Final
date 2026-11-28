import { ApiClientError, apiRequest, clearSession } from './api.js';
import {
  atualizarStatusSolicitacao,
  baixarAnexoSolicitacao,
  criarDesignacao,
  encerrarDesignacao,
  criarSolicitacao,
  classificarSolicitacao,
  enviarAnexosSolicitacao,
  listarAlunos,
  listarAlunosDesignados,
  listarDesignacoes,
  listarHistoricoAluno,
  listarAnexosSolicitacao,
  listarSolicitacoes,
  listarUsuarios,
  isStatusSolicitacao,
  obterSolicitacao,
  removerAnexoSolicitacao,
} from './solicitacoes-api.js';
import type {
  AlunoAdministrativoDto,
  AlunoDesignadoDto,
  StatusSolicitacao,
} from './solicitacoes-api.js';
import {
  atualizarRelatorio,
  criarRelatorio,
  enviarRelatorio,
  finalizarRelatorio,
  baixarAnexoRelatorio,
  enviarAnexoRelatorio,
  listarRelatorios,
  listarRelatoriosHistoricoAluno,
  obterAnexoRelatorio,
  obterEstatisticasAluno,
  revisarRelatorio,
} from './relatorios-api.js';
import type {
  AnexoRelatorioDto,
  EstatisticaAlunoDto,
  RelatorioDto,
  SituacaoRelatorio,
} from './relatorios-api.js';
import {
  ASSUNTOS_FEEDBACK,
  enviarFeedback,
  listarFeedback,
} from './feedback-api.js';
import type {
  AssuntoFeedback,
  FeedbackAdministrativo,
} from './feedback-api.js';
import {
  assinarFormulario,
  baixarAnexoFormulario,
  enviarAnexoFormulario,
  listarFormularios,
  obterFormulario,
} from './formularios-api.js';
import type {
  FormularioDetalhe,
} from './formularios-api.js';
import {
  getCurrentUser,
  logout as endSession,
  redirectToLogin,
  redirectToPortal,
} from './auth';
import type { SessionUser } from './auth';

/* Interface PAEE. A API, e não esta camada visual, aplica a autorização. */
type UserRole = 'ALUNO' | 'ASSISTENTE' | 'PROFESSOR' | 'COORDENADOR';

interface AdminUser {
  id: string;
  nome: string;
  email: string;
  perfil: UserRole;
  ativo: boolean;
  matricula?: string;
  deficiencia?: string;
  categoria_deficiencia?: string | null;
  curso?: string;
  periodo?: string;
  telefone?: string;
}

interface AuditEvent {
  ocorrido_em?: string | null;
  ator_id_usuario: number;
  ator_papel: string;
  acao: string;
  entidade: string;
  alvo_id: number | string;
}

declare global {
  interface Window {
    PAEE_API_URL?: string;
    carregarResumoVisual?: () => Promise<void>;
  }
}

const API = window.PAEE_API_URL || '';
const token = () => sessionStorage.getItem('paee_token') || '';
let currentUser: SessionUser | null = null;
let cachedReports: RelatorioDto[] = [];
let reportNextCursor: string | null = null;
let reportsLoading = false;
let editingReportId: string | null = null;
let feedbackNextCursor: string | null = null;
let feedbackLoading = false;
let selectedFormId: string | null = null;
let selectedForm: FormularioDetalhe | null = null;
let selectedSigningReportId: string | null = null;
let signingReports: RelatorioDto[] = [];
let signingAttachment: AnexoRelatorioDto | null = null;
let signingAttachmentRequest = 0;
const allowedTransitions: Record<StatusSolicitacao, StatusSolicitacao[]> = {
  ABERTA: ['EM_ANALISE', 'INDEFERIDA'],
  EM_ANALISE: ['EM_PREENCHIMENTO', 'INDEFERIDA'],
  EM_PREENCHIMENTO: [],
  AGUARDANDO_ASSINATURAS: ['DEFERIDA'],
  APROVADA: ['CONCLUIDA'],
  CONCLUIDA: [],
  DEFERIDA: [],
  INDEFERIDA: [],
};
const labels: Record<string, string> = {
  ABERTA: 'Aberta',
  EM_ANALISE: 'Em análise',
  EM_PREENCHIMENTO: 'Em preenchimento',
  AGUARDANDO_ASSINATURAS: 'Aguardando assinaturas',
  ENVIADO_COORDENACAO: 'Aguardando revisão da coordenação',
  AGUARDANDO_ASSINATURA_ASSISTENTE: 'Aguardando assinatura do assistente',
  AGUARDANDO_APROVACAO: 'Aguardando aprovação final',
  APROVADA: 'Aprovada',
  CONCLUIDA: 'Concluída',
  DEFERIDA: 'Deferida',
  INDEFERIDA: 'Indeferida',
  RASCUNHO: 'Rascunho',
  FINALIZADO: 'Finalizado',
  APROVADO: 'Aprovado',
};
const categoryFields: Record<string, Array<[string, string]>> = {
  CEGO: [
    ['adaptacao_ambiente', 'Adaptação ao ambiente'],
    ['ferramentas_auxilio', 'Ferramentas de auxílio'],
  ],
  SURDO: [
    ['adaptacao_ambiente', 'Adaptação ao ambiente'],
    ['ferramentas_auxilio', 'Ferramentas de auxílio'],
  ],
  AUTISMO: [
    ['socializacao', 'Socialização'],
    ['integracao_ambiente', 'Integração ao ambiente'],
  ],
  INTELECTUAL: [
    ['compreensao_conteudo', 'Compreensão do conteúdo'],
    ['comportamento_sala', 'Comportamento em sala'],
  ],
};
const categoryLabels: Record<string, string> = {
  CEGO: 'Cego',
  SURDO: 'Surdo',
  INTELECTUAL: 'Intelectual',
  AUTISMO: 'Autismo',
};

function getElement<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function getValue(id: string): string {
  const element = document.getElementById(id);
  return element instanceof HTMLInputElement
    || element instanceof HTMLSelectElement
    || element instanceof HTMLTextAreaElement
    ? element.value
    : '';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token()) headers.set('Authorization', `Bearer ${token()}`);

  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('Não foi possível conectar ao servidor. Inicie o backend conforme o README_EXECUCAO.md.');
  }
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) {
    clearSession();
    redirectToLogin();
    throw new Error('Sessão encerrada. Entre novamente.');
  }
  if (!response.ok) {
    const detail = isRecord(result) && typeof result.detail === 'string' ? result.detail : null;
    const message = isRecord(result) && typeof result.message === 'string' ? result.message : null;
    throw new Error(detail || message || `Erro HTTP ${response.status}`);
  }
  return result as T;
}

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] ?? char);
}
function dateText(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? esc(value) : parsed.toLocaleString('pt-BR');
}
function statusLabel(status: string | null | undefined): string {
  return status ? labels[status] || status : '—';
}

function formMessage(form: HTMLFormElement | null, text: string): void {
  const target = form?.querySelector('.message');
  if (target) target.textContent = text;
}
function reportWorkflowError(
  output: HTMLElement,
  button: HTMLButtonElement,
  error: unknown,
): void {
  button.disabled = false;
  let message = output.querySelector<HTMLElement>('[data-report-workflow-error]');
  if (!message) {
    message = document.createElement('p');
    message.className = 'message';
    message.dataset.reportWorkflowError = 'true';
    output.prepend(message);
  }
  message.textContent = errorMessage(error);
}
async function once(form: HTMLFormElement, action: () => Promise<void>): Promise<void> {
  if (form.dataset.enviando === 'true' || !form.reportValidity()) return;
  form.dataset.enviando = 'true';
  const buttons = [...form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')];
  buttons.forEach(button => { button.disabled = true; });
  try { await action(); } finally {
    delete form.dataset.enviando;
    buttons.forEach(button => { button.disabled = false; });
  }
}
function can(role: UserRole, roles: readonly UserRole[]): boolean {
  return roles.includes(role);
}

const dateElement = document.getElementById('date');
if (dateElement) dateElement.textContent = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date());

function parseRoles(value: string | undefined): UserRole[] {
  const validRoles: UserRole[] = ['ALUNO', 'ASSISTENTE', 'PROFESSOR', 'COORDENADOR'];
  const validRoleSet = new Set<string>(validRoles);
  return (value || '').split(',').filter((role): role is UserRole => validRoleSet.has(role));
}

function setupRoleUI(user: SessionUser): boolean {
  const role = user.perfil;
  const routeRoles: Record<string, UserRole[]> = {
    'lista_chamados.html': ['ALUNO', 'COORDENADOR'],
    'dashboard.html': ['COORDENADOR'],
    'estatisticas_aluno.html': ['COORDENADOR'],
    'historico.html': ['COORDENADOR'],
    'designacao_assistente.html': ['COORDENADOR'],
    'assinaturas.html': ['COORDENADOR', 'ASSISTENTE'],
    'criar_relatorio.html': ['ASSISTENTE', 'COORDENADOR'],
    'usuarios.html': ['COORDENADOR'],
    'feedback.html': ['ALUNO', 'COORDENADOR'],
  };
  const page = window.location.pathname.split('/').pop() || '';
  const navRoles: Record<string, UserRole[]> = { ...routeRoles };
  document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach(link => {
    const target = link.getAttribute('href')?.split('/').pop();
    const roles = target ? navRoles[target] : undefined;
    if (roles) link.hidden = !can(role, roles);
  });
  if (role === 'COORDENADOR' && !document.querySelector('.side-links a[href="usuarios.html"]')) {
    const link = document.createElement('a');
    link.href = 'usuarios.html';
    link.textContent = 'Usuários e auditoria';
    document.querySelector('.side-links')?.appendChild(link);
  }
  document.querySelectorAll<HTMLElement>('[data-role-only]').forEach(element => {
    element.hidden = !can(role, parseRoles(element.dataset.roleOnly));
  });
  document.querySelectorAll<HTMLElement>('[data-role-hide]').forEach(element => {
    if (can(role, parseRoles(element.dataset.roleHide))) element.hidden = true;
  });
  const allowedRoles = routeRoles[page];
  if (allowedRoles && !can(role, allowedRoles)) {
    if (page === 'feedback.html') {
      redirectToPortal();
      return false;
    }
    document.querySelector('.content')?.replaceChildren(Object.assign(document.createElement('section'), {
      className: 'panel',
      textContent: 'Seu perfil não tem acesso a esta tela.',
    }));
    return false;
  }
  if (role === 'ALUNO') {
    const matricula = document.getElementById('matricula');
    if (matricula instanceof HTMLInputElement || matricula instanceof HTMLSelectElement) {
      matricula.value = user.matricula || '';
      if (matricula instanceof HTMLInputElement) matricula.readOnly = true;
    }
  }
  const footer = document.querySelector('.sidebar-footer');
  if (footer) {
    const identity = document.createElement('p');
    identity.textContent = `${user.nome || user.email} · ${role}`;
    footer.prepend(identity);
    const logout = document.createElement('button');
    logout.type = 'button';
    logout.className = 'btn secondary';
    logout.textContent = 'Sair';
    logout.addEventListener('click', endSession);
    footer.appendChild(logout);
  }
  return true;
}

async function iniciarSessao() {
  if (!token()) {
    redirectToLogin();
    return;
  }
  try {
    currentUser = await getCurrentUser();
    if (!setupRoleUI(currentUser)) return;
    initializePage();
    document.dispatchEvent(new Event('paee:session-ready'));
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      error.code === 'TROCA_SENHA_OBRIGATORIA'
    ) {
      redirectToLogin();
      return;
    }
    if (error instanceof ApiClientError && error.status === 401) return;
    const content = document.querySelector('.content');
    if (content) content.textContent = errorMessage(error);
  }
}

function initializePage() {
  setupRequestForm();
  setupDesignations();
  setupReports();
  setupFeedback();
  setupFormsAndSignatures();
  setupHistory();
  setupTickets();
  setupUsers();
  setupStudentStatistics();
  loadDesignations();
  loadReports();
  if (currentUser?.perfil === 'COORDENADOR') loadForms();
  loadTickets();
  loadUsers();
  if (currentUser?.perfil === 'COORDENADOR') loadAudit();
  if (currentUser?.perfil === 'COORDENADOR') loadFeedback();
}

function setupRequestForm() {
  const form = getElement<HTMLFormElement>('solicitacaoForm');
  if (!form) return;
  form.addEventListener('submit', event => {
    event.preventDefault();
    void once(form, async () => {
      try {
        const data = await criarSolicitacao({
          tipo: 'SOLICITACAO_PAEE',
          motivo: getValue('motivo').trim(),
        });
        const files = Array.from(
          getElement<HTMLInputElement>('documentosSolicitacao')?.files || [],
        );
        if (files.length > 0) {
          try {
            await enviarAnexosSolicitacao(data.id, files);
          } catch (error) {
            form.reset();
            const matricula = getElement<HTMLInputElement>('matricula');
            if (currentUser?.matricula && matricula) {
              matricula.value = currentUser.matricula;
            }
            formMessage(
              form,
              `Solicitação ${data.id} criada, mas os documentos não foram anexados: ${errorMessage(error)}. Você pode tentar novamente em Detalhes enquanto a solicitação estiver aberta ou em análise.`,
            );
            await loadTickets();
            return;
          }
        }
        formMessage(
          form,
          `Solicitação PAEE ${data.id} criada. Status: ${statusLabel(data.status)}.`,
        );
        form.reset();
        const matricula = getElement<HTMLInputElement>('matricula');
        if (currentUser?.matricula && matricula) matricula.value = currentUser.matricula;
        await loadTickets();
        await window.carregarResumoVisual?.();
      } catch (error) { formMessage(form, errorMessage(error)); }
    });
  });
}

function setupDesignations() {
  const form = getElement<HTMLFormElement>('designacaoForm');
  if (!form) return;
  void loadDesignationOptions(form);
  getElement<HTMLElement>('designacoesResultado')?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('.encerrar-designacao');
    const id = button?.dataset.id;
    if (!id || !window.confirm('Encerrar agora esta designação? O histórico será mantido.')) return;
    button.disabled = true;
    void encerrarDesignacao(id).then(async () => {
      const output = getElement<HTMLElement>('designacoesResultado');
      if (output) output.dataset.message = 'Designação encerrada; o histórico foi preservado.';
      await loadDesignations();
    }).catch(error => {
      const output = getElement<HTMLElement>('designacoesResultado');
      if (output) output.textContent = errorMessage(error);
    }).finally(() => {
      button.disabled = false;
    });
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    void once(form, async () => {
      try {
        await criarDesignacao({
          aluno_id: getValue('alunoDesignacao'),
          assistente_id: getValue('assistenteDesignacao'),
          data_inicio: getValue('inicio'),
          data_fim: getValue('fim') || null,
        });
        formMessage(form, 'Designação registrada.');
        form.reset();
        await loadDesignations();
      } catch (error) { formMessage(form, errorMessage(error)); }
    });
  });
}

async function loadDesignationOptions(form: HTMLFormElement) {
  const studentSelect = getElement<HTMLSelectElement>('alunoDesignacao');
  const assistantSelect = getElement<HTMLSelectElement>('assistenteDesignacao');
  if (!studentSelect || !assistantSelect) return;

  studentSelect.replaceChildren(new Option('Carregando alunos...', ''));
  assistantSelect.replaceChildren(new Option('Carregando assistentes...', ''));
  try {
    const [students, users] = await Promise.all([listarAlunos(), listarUsuarios()]);
    const activeStudents = students.filter(student => student.ativo);
    const activeAssistants = users.filter(
      user => user.perfil === 'ASSISTENTE' && user.ativo,
    );

    studentSelect.replaceChildren(new Option(
      activeStudents.length ? 'Selecione um aluno' : 'Nenhum aluno ativo disponível',
      '',
    ));
    activeStudents.forEach(student => {
      studentSelect.add(new Option(
        `${student.matricula} — ${student.nome}`,
        student.id,
      ));
    });

    assistantSelect.replaceChildren(new Option(
      activeAssistants.length
        ? 'Selecione um assistente'
        : 'Nenhum assistente ativo disponível',
      '',
    ));
    activeAssistants.forEach(assistant => {
      assistantSelect.add(new Option(assistant.nome, assistant.id));
    });
  } catch (error) {
    studentSelect.replaceChildren(new Option('Falha ao carregar alunos', ''));
    assistantSelect.replaceChildren(new Option('Falha ao carregar assistentes', ''));
    formMessage(form, errorMessage(error));
  }
}

async function loadDesignations() {
  const out = getElement<HTMLElement>('designacoesResultado');
  if (!out) return;
  out.textContent = 'Carregando designações...';
  try {
    const rows = await listarDesignacoes();
    out.innerHTML = rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Aluno</th><th>Matrícula</th><th>Assistente</th><th>Início</th><th>Fim previsto</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${rows.map(row => `<tr><td>${esc(row.id)}</td><td>${esc(row.aluno_nome)}</td><td>${esc(row.matricula)}</td><td>${esc(row.assistente_nome)}</td><td>${civilDateText(row.data_inicio)}</td><td>${civilDateText(row.data_fim)}</td><td>${row.ativa ? 'Ativa' : row.encerrada_em ? `Encerrada em ${dateText(row.encerrada_em)}` : 'Fora do período'}</td><td>${row.ativa ? `<button type="button" class="btn secondary encerrar-designacao" data-id="${esc(row.id)}">Encerrar</button>` : '—'}</td></tr>`).join('')}</tbody></table></div>${esc(out.dataset.message || '')}`
      : '<p class="muted">Nenhuma designação registrada.</p>';
  } catch (error) { out.textContent = errorMessage(error); }
}

function civilDateText(value: string | null | undefined): string {
  if (!value) return 'Em andamento';
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`
    : value;
}

function renderCategoryFields() {
  const category = getElement<HTMLSelectElement>('alunoRelatorio')?.selectedOptions[0]?.dataset.category;
  const container = getElement<HTMLElement>('camposEspecificos');
  if (!container) return;
  const fields = categoryFields[category || ''] || [];
  container.innerHTML = fields.map(([name, label]) => (
    `<fieldset class="field"><legend>${esc(label)}</legend><span id="nota-label-${name}" class="evaluation-prompt">Avaliação obrigatória — selecione uma nota de 1 a 5</span><div class="evaluation-options" role="radiogroup" aria-labelledby="nota-label-${name}">${[1, 2, 3, 4, 5].map(score => `<label for="nota-${name}-${score}"><input id="nota-${name}-${score}" name="nota-${name}" type="radio" value="${score}" data-evaluation-score="${name}" required><span>${score}</span></label>`).join('')}</div><label for="comentario-${name}">Comentário (opcional)</label><textarea id="comentario-${name}" data-evaluation-comment="${name}" maxlength="2000"></textarea></fieldset>`
  )).join('');
}
async function loadDesignatedReportStudents() {
  const select = getElement<HTMLSelectElement>('alunoRelatorio');
  if (!select || currentUser?.perfil !== 'ASSISTENTE') return;
  try {
    const students: AlunoDesignadoDto[] = await listarAlunosDesignados();
    select.replaceChildren(new Option('Selecione o aluno', ''));
    students.forEach(student => {
      const option = new Option(`${student.matricula} — ${student.nome}`, student.id);
      option.dataset.category = student.categoria_funcional;
      select.add(option);
    });
    if (!students.length) select.replaceChildren(new Option('Nenhum aluno designado', ''));
    select.dispatchEvent(new Event('change'));
  } catch (error) {
    select.replaceChildren(new Option('Não foi possível carregar os alunos', ''));
    formMessage(getElement<HTMLFormElement>('relatorioForm'), errorMessage(error));
  }
}
function setupReports() {
  if (currentUser?.perfil === 'COORDENADOR') {
    const heading = getElement<HTMLElement>('novoRelatorioTitulo');
    const instruction = getElement<HTMLElement>('relatorioInstrucao');
    const listHeading = getElement<HTMLElement>('relatoriosListaTitulo');
    if (heading) heading.textContent = 'Relatórios encaminhados';
    if (instruction) instruction.textContent = 'Revise os relatórios enviados pelos assistentes. Assine para encaminhar à assinatura final ou devolva com um parecer para correção.';
    if (listHeading) listHeading.textContent = 'Relatórios aguardando revisão';
  }
  const studentSelect = getElement<HTMLSelectElement>('alunoRelatorio');
  const reportDate = getElement<HTMLInputElement>('dataRelatorio');
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (reportDate && !reportDate.value) reportDate.value = today;
  studentSelect?.addEventListener('change', () => {
    const category = studentSelect.selectedOptions[0]?.dataset.category || '';
    const categoryField = getElement<HTMLInputElement | HTMLSelectElement>('categoriaDeficienciaRelatorio');
    if (categoryField) {
      categoryField.value = !studentSelect.value
        ? 'Selecione um aluno'
        : categoryLabels[category] || 'Deficiência não cadastrada';
    }
    renderCategoryFields();
  });
  if (currentUser?.perfil === 'ASSISTENTE') void loadDesignatedReportStudents();
  const form = getElement<HTMLFormElement>('relatorioForm');
  form?.addEventListener('reset', () => {
    window.setTimeout(() => {
      editingReportId = null;
      const student = getElement<HTMLSelectElement>('alunoRelatorio');
      if (student) student.disabled = false;
      const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submit) submit.textContent = 'Salvar rascunho';
    }, 0);
  });
  form?.addEventListener('submit', event => {
    event.preventDefault();
    void once(form, async () => {
      const read = (id: string) => getValue(id).trim();
      const reportType = read('tipo') === 'Acompanhamento' ? 'Acompanhamento' : null;
      const reportSituation = parseReportSituation(read('situacao'));
      if (!reportType || !reportSituation) {
        formMessage(form, 'Selecione o tipo e a situação do relatório.');
        return;
      }
      const evaluations: RelatorioDto['avaliacoes'] = {};
      form.querySelectorAll<HTMLInputElement>('[data-evaluation-score]:checked').forEach(field => {
        const key = field.dataset.evaluationScore;
        const score = parseReportRating(field.value);
        if (!key || score === null) return;
        evaluations[key] = {
          nota: score,
          comentario: getElement<HTMLTextAreaElement>(`comentario-${key}`)?.value.trim() || '',
        };
      });
      if (Object.keys(evaluations).length !== 2) {
        formMessage(form, 'Informe as duas avaliações da categoria do aluno.');
        return;
      }
      try {
        const input = {
          aluno_id: read('alunoRelatorio'),
          data_relatorio: read('dataRelatorio'),
          materia: read('materia'),
          titulo: read('titulo'),
          tipo: reportType,
          descricao: read('descricao'),
          situacao: reportSituation,
          avaliacoes: evaluations,
        } as const;
        const saved = editingReportId
          ? await atualizarRelatorio(editingReportId, input)
          : await criarRelatorio(input);
        formMessage(form, editingReportId
          ? `Rascunho ${saved.id} atualizado.`
          : `Relatório ${saved.id} salvo como rascunho.`);
        editingReportId = null;
        const student = getElement<HTMLSelectElement>('alunoRelatorio');
        if (student) student.disabled = false;
        const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
        if (submit) submit.textContent = 'Salvar rascunho';
        form.reset();
        if (reportDate) reportDate.value = today;
        studentSelect?.dispatchEvent(new Event('change'));
        await loadReports();
      } catch (error) {
        formMessage(
          form,
          error instanceof ApiClientError && error.status === 0
            ? 'Não foi possível confirmar o envio. Consulte os relatórios antes de tentar novamente.'
            : errorMessage(error),
        );
      }
    });
  });
  getElement<HTMLButtonElement>('exportarRelatorios')?.addEventListener('click', exportReports);
  const reportOutput = getElement<HTMLElement>('relatoriosResultado');
  reportOutput?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('.carregar-mais-relatorios')) {
      void loadReports(true);
      return;
    }
    const downloadButton = event.target.closest<HTMLButtonElement>(
      '.baixar-relatorio-finalizado',
    );
    if (downloadButton && reportOutput) {
      const report = cachedReports.find(row => row.id === downloadButton.dataset.id);
      if (
        !report ||
        currentUser?.perfil !== 'ASSISTENTE' ||
        report.status_envio !== 'FINALIZADO'
      ) return;
      downloadButton.disabled = true;
      void obterAnexoRelatorio(report.id).then(attachment => {
        if (!attachment) {
          throw new Error('O relatório finalizado não possui um PDF disponível.');
        }
        return downloadReportFile(report.id, attachment.nome);
      }).catch(error => {
        reportWorkflowError(reportOutput, downloadButton, error);
      }).finally(() => {
        if (downloadButton.isConnected) downloadButton.disabled = false;
      });
      return;
    }
    const sendButton = event.target.closest<HTMLButtonElement>('.enviar-relatorio');
    const sendId = sendButton?.dataset.id;
    if (sendButton && sendId && reportOutput) {
      if (!window.confirm('Enviar este relatório à coordenação? Depois disso, não será possível editá-lo.')) return;
      sendButton.disabled = true;
      void enviarRelatorio(sendId)
        .then(() => loadReports())
        .catch(error => reportWorkflowError(reportOutput, sendButton, error));
      return;
    }
    const editButton = event.target.closest<HTMLButtonElement>('.editar-relatorio');
    const editReport = cachedReports.find(row => row.id === editButton?.dataset.id);
    if (editReport && editReport.status_envio === 'RASCUNHO' && form) {
      const student = getElement<HTMLSelectElement>('alunoRelatorio');
      if (!student) return;
      let option = [...student.options].find(item => item.value === editReport.aluno_id);
      if (!option) {
        option = new Option(`${editReport.aluno_id} (relatório salvo)`, editReport.aluno_id);
        option.dataset.category = editReport.categoria_funcional;
        student.add(option);
      }
      student.value = editReport.aluno_id;
      student.dispatchEvent(new Event('change'));
      student.disabled = true;
      getElement<HTMLInputElement>('titulo')!.value = editReport.titulo;
      getElement<HTMLInputElement>('materia')!.value = editReport.materia;
      getElement<HTMLInputElement>('dataRelatorio')!.value = editReport.data_relatorio;
      getElement<HTMLSelectElement>('situacao')!.value = editReport.situacao;
      getElement<HTMLTextAreaElement>('descricao')!.value = editReport.descricao;
      for (const [aspect, evaluation] of Object.entries(editReport.avaliacoes)) {
        const radio = form.querySelector<HTMLInputElement>(
          `[data-evaluation-score="${aspect}"][value="${evaluation.nota}"]`,
        );
        if (radio) radio.checked = true;
        const comment = form.querySelector<HTMLTextAreaElement>(
          `[data-evaluation-comment="${aspect}"]`,
        );
        if (comment) comment.value = evaluation.comentario;
      }
      editingReportId = editReport.id;
      const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submit) submit.textContent = 'Atualizar rascunho';
      formMessage(form, `Editando rascunho ${editReport.id}.`);
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const button = event.target.closest<HTMLButtonElement>('.ver-relatorio');
    if (!button) return;
    const report = cachedReports.find(row => row.id === button.dataset.id);
    const panel = getElement<HTMLElement>('detalhesRelatorio');
    const content = getElement<HTMLElement>('detalhesRelatorioConteudo');
    if (!report || !panel || !content) return;
    const aspects = categoryFields[report.categoria_funcional] || [];
    const evaluations = aspects.map(([key, label]) => {
      const value = report.avaliacoes[key];
      return `<dt>${esc(label)}</dt><dd>Nota: ${esc(value?.nota ?? '—')} · Comentário: ${esc(value?.comentario || '—')}</dd>`;
    }).join('');
    content.innerHTML = `<dl class="detail-list"><dt>ID do aluno</dt><dd>${esc(report.aluno_id)}</dd><dt>Categoria</dt><dd>${esc(categoryLabels[report.categoria_funcional] || report.categoria_funcional)}</dd><dt>Matéria</dt><dd>${esc(report.materia || '—')}</dd><dt>Data do relatório</dt><dd>${esc(report.data_relatorio || '—')}</dd>${evaluations}<dt>Descrição</dt><dd>${esc(report.descricao || '—')}</dd>${report.parecer_coordenacao ? `<dt>Parecer da coordenação</dt><dd>${esc(report.parecer_coordenacao)}</dd>` : ''}</dl>`;
    panel.hidden = false;
  });
  getElement<HTMLButtonElement>('fecharDetalhesRelatorio')?.addEventListener('click', () => {
    const panel = getElement<HTMLElement>('detalhesRelatorio');
    if (panel) panel.hidden = true;
  });
  getElement<HTMLButtonElement>('imprimirRelatorio')?.addEventListener('click', () => window.print());
}

function setupReportWorkflow(outputId: string) {
  const output = getElement<HTMLElement>(outputId);
  if (!output) return;

  output.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('.carregar-mais-relatorios')) {
      void loadReports(true, outputId, true);
      return;
    }

    const sendButton = event.target.closest<HTMLButtonElement>('.enviar-relatorio');
    const sendId = sendButton?.dataset.id;
    if (sendId) {
      if (!window.confirm('Enviar este relatório à coordenação? Depois disso, não será possível editá-lo.')) return;
      sendButton.disabled = true;
      void enviarRelatorio(sendId)
        .then(() => loadReports(false, outputId, true))
        .catch(error => reportWorkflowError(output, sendButton, error));
      return;
    }

    const reviewButton = event.target.closest<HTMLButtonElement>('.revisar-relatorio');
    const reviewId = reviewButton?.dataset.id;
    if (reviewId) {
      if (!window.confirm('Assinar este relatório e encaminhá-lo para a assinatura final do assistente?')) return;
      reviewButton.disabled = true;
      void revisarRelatorio(reviewId, { decisao: 'ASSINAR' })
        .then(() => loadReports(false, outputId, true))
        .catch(error => reportWorkflowError(output, reviewButton, error));
      return;
    }

    const rejectButton = event.target.closest<HTMLButtonElement>('.rejeitar-relatorio');
    const rejectId = rejectButton?.dataset.id;
    if (rejectId) {
      const parecer = window.prompt('Informe o que o assistente deve corrigir antes de reenviar:');
      if (!parecer?.trim()) return;
      rejectButton.disabled = true;
      void revisarRelatorio(rejectId, { decisao: 'REJEITAR', parecer })
        .then(() => loadReports(false, outputId, true))
        .catch(error => reportWorkflowError(output, rejectButton, error));
      return;
    }

    const finalizeButton = event.target.closest<HTMLButtonElement>('.finalizar-relatorio');
    const finalizeId = finalizeButton?.dataset.id;
    if (finalizeId) {
      if (!window.confirm('Registrar sua assinatura final e concluir este relatório?')) return;
      finalizeButton.disabled = true;
      void finalizarRelatorio(finalizeId)
        .then(() => loadReports(false, outputId, true))
        .catch(error => reportWorkflowError(output, finalizeButton, error));
    }
  });

  void loadReports(false, outputId, true);
}

function parseReportRating(value: string): 1 | 2 | 3 | 4 | 5 | null {
  switch (value) {
    case '1': return 1;
    case '2': return 2;
    case '3': return 3;
    case '4': return 4;
    case '5': return 5;
    default: return null;
  }
}

function parseReportSituation(value: string): SituacaoRelatorio | null {
  switch (value) {
    case 'Aberto': return 'Aberto';
    case 'Em andamento': return 'Em andamento';
    case 'Concluído': return 'Concluído';
    default: return null;
  }
}
function setupStudentStatistics() {
  const form = getElement<HTMLFormElement>('estatisticasBusca');
  const search = getElement<HTMLInputElement>('buscarAluno');
  const select = getElement<HTMLSelectElement>('alunoSelecionado');
  const subject = getElement<HTMLSelectElement>('materiaEstatisticas');
  const chart = getElement<HTMLElement>('estatisticasMensais');
  const title = getElement<HTMLElement>('alunoEstatisticasTitulo');
  const message = getElement<HTMLElement>('estatisticasMensagem');
  if (!form || !search || !select || !subject || !chart) return;

  let students: AlunoAdministrativoDto[] = [];
  let availableSubjects: string[] = [];
  const refreshOptions = () => {
    const filter = search.value.trim().toLocaleLowerCase('pt-BR');
    const current = select.value;
    const filtered = students.filter(student =>
      `${student.nome || ''} ${student.matricula || ''}`.toLocaleLowerCase('pt-BR').includes(filter)
    );
    select.replaceChildren(new Option('Selecione um aluno', ''));
    filtered.forEach(student => {
      select.add(new Option(`${student.nome} — ${student.matricula}`, student.id));
    });
    if (filtered.some(student => student.id === current)) select.value = current;
  };
  const renderStats = (data: EstatisticaAlunoDto) => {
    const months = data.estatisticas_mensais;
    chart.innerHTML = months.length
      ? months.map(month => {
        const average = month.media;
        const averageLabel = average === null ? '—' : average.toFixed(2);
        const height = average === null ? 0 : Math.round(average / 5 * 150);
        const aspects = data.aspectos.map(aspect => {
          const value = month.medias_aspectos[aspect.codigo];
          return `<span>${esc(aspect.nome)}: ${value == null ? '—' : value.toFixed(2)}</span>`;
        }).join(' · ');
        return `<div class="bar-group" aria-label="${esc(month.mes)}: média ${averageLabel} de 5"><strong>${averageLabel}</strong><div class="bar" style="height:${height}px"></div><span>${esc(month.mes)}</span><small>${month.quantidade_relatorios} relatório(s)${aspects ? `<br>${aspects}` : ''}</small></div>`;
      }).join('')
      : '<p class="muted">Não há avaliações para o aluno e matéria selecionados.</p>';
    if (title) title.textContent = `${data.aluno.nome} — ${categoryLabels[data.aluno.categoria_funcional] || 'categoria não informada'}`;
  };
  const renderSubjects = () => {
    const selected = subject.value;
    subject.replaceChildren(new Option('Todas as matérias', ''));
    availableSubjects.forEach(value => subject.add(new Option(value, value)));
    if (availableSubjects.includes(selected)) subject.value = selected;
  };
  const loadStudentStatistics = async (alunoId: string, selectedSubject = '') => {
    if (!alunoId) {
      if (message) message.textContent = 'Selecione um aluno.';
      return;
    }
    if (message) message.textContent = 'Carregando avaliações...';
    chart.textContent = 'Carregando avaliações...';
    try {
      const filter = selectedSubject || undefined;
      const data = await obterEstatisticasAluno(alunoId, filter);
      if (!selectedSubject || !availableSubjects.length) {
        availableSubjects = data.materias;
        renderSubjects();
      }
      subject.value = selectedSubject;
      renderStats(data);
      if (message) message.textContent = '';
    } catch (error) {
      chart.textContent = errorMessage(error);
      if (message) message.textContent = errorMessage(error);
    }
  };

  search.addEventListener('input', refreshOptions);
  form.addEventListener('submit', event => {
    event.preventDefault();
    void loadStudentStatistics(select.value, subject.value);
  });
  subject.addEventListener('change', () => {
    if (select.value) void loadStudentStatistics(select.value, subject.value);
  });
  select.addEventListener('change', () => {
    availableSubjects = [];
    subject.replaceChildren(new Option('Todas as matérias', ''));
    chart.textContent = 'Selecione uma matéria ou abra as estatísticas.';
  });
  listarAlunos().then(rows => {
    students = rows;
    refreshOptions();
    const alunoId = new URLSearchParams(window.location.search).get('alunoId') || '';
    if (alunoId && students.some(student => student.id === alunoId)) {
      refreshOptions();
      select.value = alunoId;
      void loadStudentStatistics(alunoId);
    }
  }).catch(error => {
    if (message) message.textContent = errorMessage(error);
  });
}
async function loadReports(
  append = false,
  outputId = 'relatoriosResultado',
  workflowActions = false,
) {
  const out = getElement<HTMLElement>(outputId);
  if (!out || reportsLoading || (append && !reportNextCursor)) return;
  reportsLoading = true;
  if (!append) {
    cachedReports = [];
    reportNextCursor = null;
    out.textContent = 'Carregando relatórios...';
  }
  try {
    const page = await listarRelatorios({
      limit: 50,
      cursor: append ? reportNextCursor : null,
    });
    cachedReports = append
      ? [...cachedReports, ...page.items]
      : page.items;
    reportNextCursor = page.next_cursor;
    out.innerHTML = cachedReports.length
      ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>ID do aluno</th><th>Categoria</th><th>Matéria</th><th>Data do relatório</th><th>Título</th><th>Status</th><th>Ações</th></tr></thead><tbody>${cachedReports.map(row => {
        const status = row.status_envio === 'RASCUNHO'
          ? (row.parecer_coordenacao ? 'Devolvido para correção' : 'Rascunho')
          : row.status_envio === 'ENVIADO_COORDENACAO'
            ? 'Aguardando revisão da coordenação'
            : row.status_envio === 'AGUARDANDO_ASSINATURA_ASSISTENTE'
              ? 'Aguardando assinatura final do assistente'
              : 'Finalizado';
        const actions = workflowActions
          ? currentUser?.perfil === 'COORDENADOR' && row.status_envio === 'ENVIADO_COORDENACAO'
            ? ` <button type="button" class="btn secondary revisar-relatorio" data-id="${esc(row.id)}">Assinar e aceitar</button> <button type="button" class="btn secondary rejeitar-relatorio" data-id="${esc(row.id)}">Devolver para correção</button>`
            : currentUser?.perfil === 'ASSISTENTE' && row.status_envio === 'RASCUNHO'
              ? ` <button type="button" class="btn secondary enviar-relatorio" data-id="${esc(row.id)}">Enviar à coordenação</button>`
              : currentUser?.perfil === 'ASSISTENTE' && row.status_envio === 'AGUARDANDO_ASSINATURA_ASSISTENTE'
                ? ` <button type="button" class="btn secondary finalizar-relatorio" data-id="${esc(row.id)}">Assinar e finalizar</button>`
                : ''
          : currentUser?.perfil === 'ASSISTENTE' && row.status_envio === 'RASCUNHO'
            ? ` <button type="button" class="btn secondary editar-relatorio" data-id="${esc(row.id)}">Editar</button>`
            : '';
        const draftSendAction =
          !workflowActions &&
          outputId === 'relatoriosResultado' &&
          currentUser?.perfil === 'ASSISTENTE' &&
          row.status_envio === 'RASCUNHO'
            ? ` <button type="button" class="btn secondary enviar-relatorio" data-id="${esc(row.id)}">Enviar à coordenação</button>`
            : '';
        const finalizedDownloadAction =
          currentUser?.perfil === 'ASSISTENTE' &&
          row.status_envio === 'FINALIZADO'
            ? ` <button type="button" class="btn secondary baixar-relatorio-finalizado" data-id="${esc(row.id)}">Baixar PDF final</button>`
            : '';
        const details = outputId === 'relatoriosResultado'
          ? `<button type="button" class="btn secondary ver-relatorio" data-id="${esc(row.id)}">Detalhes</button>`
          : '';
        return `<tr><td>${esc(row.id)}</td><td>${esc(row.aluno_id)}</td><td>${esc(categoryLabels[row.categoria_funcional] || row.categoria_funcional)}</td><td>${esc(row.materia || '—')}</td><td>${esc(row.data_relatorio || '—')}</td><td>${esc(row.titulo || 'Relatório PAEE')}</td><td>${esc(status)}${row.parecer_coordenacao && row.status_envio === 'RASCUNHO' ? `<br><small>${esc(row.parecer_coordenacao)}</small>` : ''}</td><td>${details}${actions}${draftSendAction}${finalizedDownloadAction}</td></tr>`;
      }).join('')}</tbody></table></div>${reportNextCursor ? '<button type="button" class="btn secondary carregar-mais-relatorios">Carregar mais relatórios</button>' : ''}`
      : '<p class="muted">Nenhum relatório salvo.</p>';
  } catch (error) {
    if (append && cachedReports.length) {
      const message = document.createElement('p');
      message.className = 'message';
      message.textContent = errorMessage(error);
      out.append(message);
    } else {
      out.textContent = errorMessage(error);
    }
  } finally {
    reportsLoading = false;
  }
}
function setupFeedback() {
  const out = getElement<HTMLElement>('feedbacksResultado');
  out?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('.carregar-mais-feedback')) {
      void loadFeedback(true);
    }
  });
  const form = getElement<HTMLFormElement>('feedbackForm');
  if (currentUser?.perfil !== 'ALUNO') return;
  form?.addEventListener('submit', event => {
    event.preventDefault();
    void once(form, async () => {
      const assunto = parseAssuntoFeedback(getValue('assunto'));
      const avaliacao = parseFeedbackRating(getValue('avaliacao'));
      const comentario = getValue('comentario').trim();
      if (!assunto || avaliacao === null || !comentario) {
        formMessage(form, 'Informe assunto, nota de 1 a 5 e comentário.');
        return;
      }
      try {
        await enviarFeedback({ assunto, avaliacao, comentario });
        formMessage(form, 'Feedback registrado. Obrigado!');
        form.reset();
      } catch (error) { formMessage(form, errorMessage(error)); }
    });
  });
}
export function togglePasswordVisibility(): void {
  const password = getElement<HTMLInputElement>('password');
  const icon = getElement<HTMLElement>('passwordEyeIcon');
  const button = getElement<HTMLButtonElement>('togglePasswordBtn');
  if (!password || !icon || !button) return;
  const visible = password.type === 'password';
  password.type = visible ? 'text' : 'password';
  icon.classList.toggle('fa-eye', !visible);
  icon.classList.toggle('fa-eye-slash', visible);
  button.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
}

async function loadFeedback(append = false) {
  const out = getElement<HTMLElement>('feedbacksResultado');
  if (
    !out ||
    currentUser?.perfil !== 'COORDENADOR' ||
    feedbackLoading ||
    (append && !feedbackNextCursor)
  ) return;
  feedbackLoading = true;
  if (!append) {
    feedbackNextCursor = null;
    out.textContent = 'Carregando feedbacks...';
  }
  try {
    const page = await listarFeedback({
      limit: 50,
      cursor: append ? feedbackNextCursor : null,
    });
    feedbackNextCursor = page.next_cursor;
    renderFeedbackPage(out, page.items, append, feedbackNextCursor);
  } catch (error) {
    if (append && out.querySelector('.table-wrap')) {
      const message = document.createElement('p');
      message.className = 'message';
      message.textContent = errorMessage(error);
      out.append(message);
    } else {
      out.textContent = errorMessage(error);
    }
  } finally {
    feedbackLoading = false;
  }
}

function renderFeedbackPage(
  output: HTMLElement,
  feedback: FeedbackAdministrativo[],
  append: boolean,
  nextCursor: string | null,
): void {
  let body = append
    ? output.querySelector<HTMLTableSectionElement>('tbody')
    : null;
  if (!body) {
    output.replaceChildren();
    if (feedback.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Nenhum feedback recebido.';
      output.append(empty);
    } else {
      const wrapper = document.createElement('div');
      const table = document.createElement('table');
      const head = document.createElement('thead');
      const headerRow = document.createElement('tr');
      body = document.createElement('tbody');
      wrapper.className = 'table-wrap';
      ['Data', 'Usuário', 'Assunto', 'Avaliação', 'Comentário'].forEach(label => {
        const cell = document.createElement('th');
        cell.textContent = label;
        headerRow.append(cell);
      });
      head.append(headerRow);
      table.append(head, body);
      wrapper.append(table);
      output.append(wrapper);
    }
  }

  if (body) {
    feedback.forEach(item => {
      const row = document.createElement('tr');
      const createdAt = new Date(item.criado_em);
      [
        Number.isNaN(createdAt.getTime())
          ? item.criado_em
          : createdAt.toLocaleString('pt-BR'),
        item.nome_snapshot,
        item.assunto,
        String(item.avaliacao),
        item.comentario,
      ].forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      body?.append(row);
    });
  }

  output.querySelector('.carregar-mais-feedback')?.remove();
  output.querySelector('.message')?.remove();
  if (nextCursor) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn secondary carregar-mais-feedback';
    button.textContent = 'Carregar mais feedbacks';
    output.append(button);
  }
}

function parseFeedbackRating(value: string): 1 | 2 | 3 | 4 | 5 | null {
  switch (value) {
    case '1': return 1;
    case '2': return 2;
    case '3': return 3;
    case '4': return 4;
    case '5': return 5;
    default: return null;
  }
}

function parseAssuntoFeedback(value: string): AssuntoFeedback | null {
  return ASSUNTOS_FEEDBACK.find(assunto => assunto === value) ?? null;
}

function renderSigningReportDetails() {
  const selector = getElement<HTMLSelectElement>('relatorioSelecionado');
  const output = getElement<HTMLElement>('relatorioAssinaturaDetalhes');
  const button = getElement<HTMLButtonElement>('assinarRelatorioSelecionado');
  if (!selector || !output || !button) return;

  const report = signingReports.find(item => item.id === selectedSigningReportId);
  if (!report) {
    output.textContent = signingReports.length
      ? 'Selecione um relatório disponível para assinatura.'
      : selector.options[0]?.textContent || 'Nenhum relatório disponível.';
    button.disabled = true;
    const printOutput = getElement<HTMLElement>('relatorioImpressao');
    if (printOutput) printOutput.replaceChildren();
    return;
  }

  const isCoordinator = currentUser?.perfil === 'COORDENADOR';
  const canSign = isCoordinator
    ? report.status_envio === 'ENVIADO_COORDENACAO'
    : currentUser?.perfil === 'ASSISTENTE' &&
      report.status_envio === 'AGUARDANDO_ASSINATURA_ASSISTENTE';
  const attachmentMatchesStage =
    signingAttachment?.etapa === report.status_envio;
  const attachmentDetails = signingAttachment
    ? `<p class="muted">PDF anexado: ${esc(signingAttachment.nome)} (${Math.ceil(signingAttachment.tamanho_bytes / 1024)} KiB) — ${signingAttachment.etapa === report.status_envio ? 'válido para esta etapa' : 'enviado na etapa anterior; anexe o PDF desta etapa'}</p><button type="button" class="btn secondary baixar-pdf-relatorio" ${canSign ? '' : 'disabled'}>Baixar PDF anexado</button>`
    : '<p class="muted">Nenhum PDF anexado nesta etapa.</p>';
  output.innerHTML = `<dl class="detail-list"><dt>Relatório</dt><dd>${esc(report.titulo)}</dd><dt>Aluno</dt><dd>${esc(report.aluno_id)}</dd><dt>Categoria</dt><dd>${esc(report.categoria_funcional)}</dd><dt>Matéria</dt><dd>${esc(report.materia || '—')}</dd><dt>Data</dt><dd>${esc(report.data_relatorio)}</dd><dt>Status</dt><dd>${esc(statusLabel(report.status_envio))}</dd><dt>Descrição</dt><dd>${esc(report.descricao)}</dd><dt>Observação</dt><dd>${esc(report.observacao || '—')}</dd></dl><div class="report-signing-controls"><button type="button" class="btn secondary imprimir-relatorio">Imprimir acompanhamento</button>${attachmentDetails}<label for="arquivoRelatorioAssinatura">PDF assinado nesta etapa (obrigatório)</label><input id="arquivoRelatorioAssinatura" type="file" accept="application/pdf,.pdf" ${canSign ? '' : 'disabled'}><button type="button" class="btn secondary enviar-pdf-relatorio" ${canSign ? '' : 'disabled'}>Enviar/substituir PDF assinado</button><p class="message" id="arquivoRelatorioMensagem" role="status"></p></div>`;
  button.textContent = isCoordinator
    ? 'Assinar e encaminhar ao assistente'
    : 'Assinar e finalizar relatório';
  button.disabled = !canSign || !attachmentMatchesStage;
}

function printSigningReport(report: RelatorioDto): void {
  const printOutput = getElement<HTMLElement>('relatorioImpressao');
  if (!printOutput) return;
  const evaluations = Object.entries(report.avaliacoes).map(([aspect, value]) =>
    `<tr><th>${esc(aspect.replaceAll('_', ' '))}</th><td>${value.nota}/5</td><td>${esc(value.comentario || '—')}</td></tr>`,
  ).join('');
  printOutput.innerHTML = `<header><h1>Sistema PAEE — Relatório de acompanhamento</h1><p>Documento para impressão e assinatura manual</p></header><dl><dt>Aluno</dt><dd>${esc(report.aluno_id)}</dd><dt>Categoria</dt><dd>${esc(report.categoria_funcional)}</dd><dt>Relatório</dt><dd>${esc(report.titulo)}</dd><dt>Matéria</dt><dd>${esc(report.materia || '—')}</dd><dt>Data</dt><dd>${esc(report.data_relatorio)}</dd><dt>Situação</dt><dd>${esc(report.situacao)}</dd></dl><h2>Descrição</h2><p>${esc(report.descricao)}</p><h2>Observações</h2><p>${esc(report.observacao || '—')}</p><h2>Avaliações</h2><table><thead><tr><th>Aspecto</th><th>Nota</th><th>Comentário</th></tr></thead><tbody>${evaluations}</tbody></table><footer><p>Assinatura da coordenação: ___________________________________</p><p>Assinatura do assistente: _____________________________________</p></footer>`;
  document.body.classList.add('printing-report');
  window.print();
}

function downloadReportFile(reportId: string, filename: string): Promise<void> {
  return baixarAnexoRelatorio(reportId).then(blob => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  });
}

async function loadSigningReports() {
  const selector = getElement<HTMLSelectElement>('relatorioSelecionado');
  const output = getElement<HTMLElement>('relatorioAssinaturaDetalhes');
  if (!selector || !output) return;

  selector.disabled = true;
  selector.replaceChildren(new Option('Carregando relatórios...', ''));
  output.textContent = 'Carregando relatórios...';
  try {
    const reports: RelatorioDto[] = [];
    let cursor: string | null = null;
    do {
      const page = await listarRelatorios({ limit: 100, cursor });
      reports.push(...page.items);
      cursor = page.next_cursor;
    } while (cursor);

    signingReports = reports.filter(report =>
      currentUser?.perfil === 'COORDENADOR'
        ? report.status_envio === 'ENVIADO_COORDENACAO'
        : currentUser?.perfil === 'ASSISTENTE' &&
          report.status_envio === 'AGUARDANDO_ASSINATURA_ASSISTENTE',
    );
    selector.replaceChildren(new Option(
      signingReports.length
        ? 'Selecione um relatório'
        : currentUser?.perfil === 'COORDENADOR'
          ? 'Nenhum relatório aguardando revisão'
          : 'Nenhum relatório aguardando sua assinatura final',
      '',
    ));
    signingReports.forEach(report => {
      selector.add(new Option(`${report.titulo} — ${report.aluno_id}`, report.id));
    });
    selector.disabled = false;
    if (!signingReports.some(report => report.id === selectedSigningReportId)) {
      selectedSigningReportId = null;
    }
    selector.value = selectedSigningReportId ?? '';
    signingAttachment = null;
    renderSigningReportDetails();
    if (selectedSigningReportId) {
      void loadSigningAttachment(selectedSigningReportId);
    }
  } catch (error) {
    signingReports = [];
    selectedSigningReportId = null;
    signingAttachment = null;
    selector.replaceChildren(new Option('Falha ao carregar relatórios', ''));
    selector.disabled = true;
    output.textContent = errorMessage(error);
    const button = getElement<HTMLButtonElement>('assinarRelatorioSelecionado');
    if (button) button.disabled = true;
  }
}

async function loadSigningAttachment(reportId: string): Promise<void> {
  const requestId = ++signingAttachmentRequest;
  signingAttachment = null;
  renderSigningReportDetails();
  try {
    const attachment = await obterAnexoRelatorio(reportId);
    if (
      requestId !== signingAttachmentRequest ||
      selectedSigningReportId !== reportId
    ) return;
    signingAttachment = attachment;
    renderSigningReportDetails();
  } catch (error) {
    if (
      requestId !== signingAttachmentRequest ||
      selectedSigningReportId !== reportId
    ) return;
    const message = getElement<HTMLElement>('relatorioAssinaturaMensagem');
    if (message) message.textContent = errorMessage(error);
    const button = getElement<HTMLButtonElement>('assinarRelatorioSelecionado');
    if (button) button.disabled = true;
  }
}

function setupSigningReportSelector() {
  const form = getElement<HTMLFormElement>('relatorioAssinaturaForm');
  const selector = getElement<HTMLSelectElement>('relatorioSelecionado');
  const message = getElement<HTMLElement>('relatorioAssinaturaMensagem');
  if (!form || !selector) return;

  selector.addEventListener('change', () => {
    selectedSigningReportId = selector.value || null;
    signingAttachment = null;
    if (selectedSigningReportId) {
      void loadSigningAttachment(selectedSigningReportId);
    } else {
      renderSigningReportDetails();
    }
  });
  getElement<HTMLButtonElement>('atualizarRelatoriosAssinatura')
    ?.addEventListener('click', () => void loadSigningReports());
  form.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const report = signingReports.find(
      item => item.id === selectedSigningReportId,
    );
    if (!report) return;
    if (event.target.closest('.imprimir-relatorio')) {
      printSigningReport(report);
      return;
    }
    if (event.target.closest('.enviar-pdf-relatorio')) {
      const input = getElement<HTMLInputElement>('arquivoRelatorioAssinatura');
      const file = input?.files?.[0];
      const message = getElement<HTMLElement>('arquivoRelatorioMensagem');
      if (!file) {
        if (message) message.textContent = 'Selecione um arquivo PDF assinado.';
        return;
      }
      const uploadButton = event.target.closest<HTMLButtonElement>(
        '.enviar-pdf-relatorio',
      );
      if (!uploadButton || uploadButton.disabled) return;
      uploadButton.disabled = true;
      void enviarAnexoRelatorio(report.id, file).then(attachment => {
        if (selectedSigningReportId !== report.id) return;
        signingAttachment = attachment;
        if (message) {
          message.textContent =
            'PDF anexado. A assinatura desta etapa foi liberada.';
        }
        renderSigningReportDetails();
      }).catch(error => {
        if (message) message.textContent = errorMessage(error);
      }).finally(() => {
        if (uploadButton.isConnected) uploadButton.disabled = false;
      });
      return;
    }
    if (event.target.closest('.baixar-pdf-relatorio')) {
      const downloadButton = event.target.closest<HTMLButtonElement>(
        '.baixar-pdf-relatorio',
      );
      if (!downloadButton || downloadButton.disabled || !signingAttachment) {
        return;
      }
      downloadButton.disabled = true;
      void downloadReportFile(report.id, signingAttachment.nome).catch(error => {
        const message = getElement<HTMLElement>('arquivoRelatorioMensagem');
        if (message) message.textContent = errorMessage(error);
      }).finally(() => {
        if (downloadButton.isConnected) downloadButton.disabled = false;
      });
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    void once(form, async () => {
      const report = signingReports.find(
        item => item.id === selectedSigningReportId,
      );
      if (!report) {
        formMessage(form, 'Selecione um relatório disponível para assinatura.');
        return;
      }
      if (signingAttachment?.etapa !== report.status_envio) {
        formMessage(
          form,
          'Anexe o PDF assinado nesta etapa antes de registrar a assinatura.',
        );
        return;
      }

      try {
        if (currentUser?.perfil === 'COORDENADOR') {
          await revisarRelatorio(report.id, { decisao: 'ASSINAR' });
          if (message) {
            message.textContent =
              'Relatório assinado e encaminhado ao assistente autor.';
          }
        } else if (currentUser?.perfil === 'ASSISTENTE') {
          await finalizarRelatorio(report.id);
          if (message) {
            message.textContent =
              'Relatório assinado e finalizado. O PDF está no histórico do aluno.';
          }
        }
        selectedSigningReportId = null;
        signingAttachment = null;
        await loadSigningReports();
        await loadReports(false, 'relatoriosAssinaturaResultado', true);
      } catch (error) {
        formMessage(form, errorMessage(error));
      }
    }).then(() => renderSigningReportDetails());
  });
  void loadSigningReports();
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-report');
  });
}

function setupFormsAndSignatures() {
  setupReportWorkflow('relatoriosAssinaturaResultado');
  setupSigningReportSelector();
  if (currentUser?.perfil !== 'COORDENADOR') return;
  const signButton = getElement<HTMLButtonElement>('assinarFormulario');
  const downloadButton = getElement<HTMLButtonElement>('baixarAnexo');
  const uploadButton = getElement<HTMLButtonElement>('enviarAnexo');
  if (signButton) signButton.disabled = true;
  if (downloadButton) downloadButton.disabled = true;

  const signatureForm = getElement<HTMLFormElement>('assinaturaForm');
  getElement<HTMLButtonElement>('atualizarFormularios')?.addEventListener(
    'click',
    () => void loadForms(),
  );
  signatureForm?.addEventListener('submit', event => {
    event.preventDefault();
    void once(signatureForm, async () => {
      const id = selectedFormId;
      if (!id) {
        formMessage(signatureForm, 'Selecione um formulário.');
        return;
      }
      try {
        await assinarFormulario(id);
        formMessage(signatureForm, 'Assinatura da coordenação registrada. A solicitação foi deferida.');
        await refreshFormData(id);
      } catch (error) {
        await handleFormMutationError(error, signatureForm);
      }
    }).then(() => {
      if (!signButton) return;
      const canCoordinatorSign =
        currentUser?.perfil === 'COORDENADOR' &&
        (selectedForm?.status === 'EM_PREENCHIMENTO' ||
          selectedForm?.status === 'AGUARDANDO_ASSINATURAS') &&
        selectedForm.assinaturas.length === 0;
      signButton.disabled = !canCoordinatorSign;
    });
  });

  uploadButton?.addEventListener('click', async () => {
    const output = getElement<HTMLElement>('anexoMensagem');
    const id = selectedFormId;
    const file = getElement<HTMLInputElement>('arquivoPdf')?.files?.[0];
    if (!id) {
      if (output) output.textContent = 'Selecione um formulário.';
      return;
    }
    if (!file) {
      if (output) output.textContent = 'Selecione o PDF assinado para enviar ou substituir o arquivo atual.';
      return;
    }
    uploadButton.disabled = true;
    try {
      await enviarAnexoFormulario(id, file);
      if (output) output.textContent = 'PDF substituído. O arquivo fica em armazenamento privado.';
      signatureForm?.reset();
      const selector = getElement<HTMLSelectElement>('formulario');
      if (selector) selector.value = id;
      selectedFormId = id;
      await refreshFormData(id);
    } catch (error) {
      if (output) output.textContent = errorMessage(error);
    } finally {
      uploadButton.disabled = !selectedFormId;
    }
  });

  getElement<HTMLSelectElement>('formulario')?.addEventListener('change', event => {
    const selector = event.currentTarget;
    if (!(selector instanceof HTMLSelectElement)) return;
    if (selector.value) selectForm(selector.value);
    else clearSelectedForm();
  });

  getElement<HTMLButtonElement>('baixarAnexo')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    const output = getElement<HTMLElement>('anexoMensagem');
    const form = selectedForm;
    if (!selectedFormId || !form?.anexo) {
      if (output) output.textContent = 'Selecione um formulário com anexo.';
      return;
    }

    if (button instanceof HTMLButtonElement) button.disabled = true;
    try {
      const blob = await baixarAnexoFormulario(selectedFormId, form.anexo.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = form.anexo.nome;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) {
      if (output) output.textContent = errorMessage(error);
    } finally {
      if (button instanceof HTMLButtonElement) button.disabled = !selectedForm?.anexo;
    }
  });

  getElement<HTMLElement>('formulariosResultado')?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('.escolher-formulario');
    if (!button?.dataset.id) return;
    selectForm(button.dataset.id);
  });
}

function selectForm(id: string) {
  selectedFormId = id;
  selectedForm = null;
  const selector = getElement<HTMLSelectElement>('formulario');
  if (selector) selector.value = id;
  const signButton = getElement<HTMLButtonElement>('assinarFormulario');
  const uploadButton = getElement<HTMLButtonElement>('enviarAnexo');
  const downloadButton = getElement<HTMLButtonElement>('baixarAnexo');
  if (signButton) signButton.disabled = true;
  if (uploadButton) uploadButton.disabled = false;
  if (downloadButton) downloadButton.disabled = true;
  const attachmentMessage = getElement<HTMLElement>('anexoMensagem');
  if (attachmentMessage) attachmentMessage.textContent = '';
  void loadFormDetails(id);
}

function clearSelectedForm() {
  selectedFormId = null;
  selectedForm = null;
  const details = getElement<HTMLElement>('formularioDetalhes');
  if (details) details.textContent = '';
  const selector = getElement<HTMLSelectElement>('formulario');
  if (selector) selector.value = '';
  const signButton = getElement<HTMLButtonElement>('assinarFormulario');
  const uploadButton = getElement<HTMLButtonElement>('enviarAnexo');
  const downloadButton = getElement<HTMLButtonElement>('baixarAnexo');
  if (signButton) signButton.disabled = true;
  if (uploadButton) uploadButton.disabled = true;
  if (downloadButton) downloadButton.disabled = true;
}

function renderFormDetails(formulario: FormularioDetalhe) {
  const output = getElement<HTMLElement>('formularioDetalhes');
  const signButton = getElement<HTMLButtonElement>('assinarFormulario');
  const downloadButton = getElement<HTMLButtonElement>('baixarAnexo');
  if (!output) return;

  const sectionLabels: Record<string, string> = {
    adaptacao_ambiente: 'Adaptação ao ambiente',
    ferramentas_auxilio: 'Ferramentas de auxílio',
    socializacao: 'Socialização',
    integracao_ambiente: 'Integração ao ambiente',
    compreensao_conteudo: 'Compreensão do conteúdo',
    comportamento_sala: 'Comportamento em sala',
  };
  const sections = formulario.secoes.length
    ? formulario.secoes.map(section =>
      `<li><strong>${esc(sectionLabels[section.nome] || section.nome)}</strong> — nota ${section.conteudo.nota}: ${esc(section.conteudo.comentario)}</li>`,
    ).join('')
    : '<li>Nenhuma seção preenchida.</li>';
  const signatures = formulario.assinaturas.length
    ? formulario.assinaturas.map(signature =>
      `<li>${esc(signature.papel)} — ${esc(dateText(signature.assinado_em))}</li>`,
    ).join('')
    : '<li>Nenhuma assinatura registrada.</li>';
  const attachment = formulario.anexo
    ? `${esc(formulario.anexo.nome)} (${esc(formulario.anexo.tamanho_bytes)} bytes)`
    : 'Nenhum anexo enviado.';
  const canCoordinatorSign =
    currentUser?.perfil === 'COORDENADOR' &&
    (formulario.status === 'EM_PREENCHIMENTO' ||
      formulario.status === 'AGUARDANDO_ASSINATURAS') &&
    formulario.assinaturas.length === 0;

  output.innerHTML = `<dl class="detail-list"><dt>Formulário</dt><dd>${esc(formulario.id)}</dd><dt>Status</dt><dd>${esc(statusLabel(formulario.status))}</dd><dt>Seções</dt><dd><ul>${sections}</ul></dd><dt>Assinaturas</dt><dd><ul>${signatures}</ul></dd><dt>Anexo</dt><dd>${attachment}</dd></dl>`;
  if (signButton) {
    signButton.textContent = canCoordinatorSign
      ? 'Assinar e deferir solicitação'
      : 'Assinatura exclusiva da coordenação';
    signButton.disabled = !canCoordinatorSign;
  }
  if (downloadButton) downloadButton.disabled = !formulario.anexo;
}

async function loadFormDetails(id: string) {
  const output = getElement<HTMLElement>('formularioDetalhes');
  if (output) output.textContent = 'Carregando formulário...';
  try {
    const formulario = await obterFormulario(id);
    if (selectedFormId !== id) return;
    selectedForm = formulario;
    renderFormDetails(formulario);
  } catch (error) {
    if (selectedFormId !== id) return;
    selectedForm = null;
    if (output) output.textContent = errorMessage(error);
    const signButton = getElement<HTMLButtonElement>('assinarFormulario');
    const downloadButton = getElement<HTMLButtonElement>('baixarAnexo');
    if (signButton) signButton.disabled = true;
    if (downloadButton) downloadButton.disabled = true;
  }
}

async function loadForms() {
  const output = getElement<HTMLElement>('formulariosResultado');
  const selector = getElement<HTMLSelectElement>('formulario');
  if (!output) return;
  if (currentUser?.perfil !== 'COORDENADOR') {
    clearSelectedForm();
    return;
  }
  output.textContent = 'Carregando formulários...';
  if (selector) {
    selector.disabled = true;
    selector.replaceChildren(new Option('Carregando formulários...', ''));
  }
  try {
    const forms = await listarFormularios();
    const selectedId = selectedFormId;
    const signingStatuses = currentUser?.perfil === 'COORDENADOR'
      ? new Set(['EM_PREENCHIMENTO', 'AGUARDANDO_ASSINATURAS'])
      : new Set(['EM_PREENCHIMENTO']);
    const orderedForms = [...forms].sort((a, b) =>
      Number(signingStatuses.has(b.status)) - Number(signingStatuses.has(a.status)) ||
      b.atualizado_em.localeCompare(a.atualizado_em),
    );
    if (selector) {
      selector.replaceChildren(new Option(
        orderedForms.length
          ? 'Selecione um formulário'
          : 'Nenhum formulário disponível',
        '',
      ));
      orderedForms.forEach(form => {
        selector.add(new Option(`${form.id} — ${statusLabel(form.status)}`, form.id));
      });
      selector.disabled = false;
      selector.value = selectedId && forms.some(form => form.id === selectedId)
        ? selectedId
        : '';
    }
    if (selectedId && !forms.some(form => form.id === selectedId)) {
      clearSelectedForm();
    }
    output.innerHTML = orderedForms.length
      ? `<div class="table-wrap"><table><thead><tr><th>Formulário</th><th>Solicitação</th><th>Status</th><th>Atualizado em</th><th>Ação</th></tr></thead><tbody>${orderedForms.map(form => `<tr><td>${esc(form.id)}</td><td>${esc(form.solicitacao_id)}</td><td>${esc(statusLabel(form.status))}</td><td>${esc(dateText(form.atualizado_em))}</td><td><button type="button" class="btn secondary escolher-formulario" data-id="${esc(form.id)}">Selecionar</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Nenhum formulário disponível. Um formulário é criado quando um aluno envia uma solicitação PAEE.</p>';
  } catch (error) {
    clearSelectedForm();
    if (selector) {
      selector.replaceChildren(new Option('Falha ao carregar formulários', ''));
      selector.disabled = true;
    }
    output.textContent = errorMessage(error);
  }
}

async function refreshFormData(id: string) {
  await loadForms();
  if (selectedFormId === id) await loadFormDetails(id);
}

async function handleFormMutationError(
  error: unknown,
  form: HTMLFormElement,
) {
  if (error instanceof ApiClientError && error.status === 409) {
    formMessage(form, 'O formulário foi alterado por outra pessoa. Os dados foram atualizados.');
    if (selectedFormId) await refreshFormData(selectedFormId);
    return;
  }
  formMessage(form, errorMessage(error));
}
function setupHistory() {
  const select = getElement<HTMLSelectElement>('alunoHistorico');
  const out = getElement<HTMLElement>('historicoResultado');
  if (select) {
    select.replaceChildren(new Option('Carregando alunos...', ''));
    void listarAlunos().then(students => {
      select.replaceChildren(new Option(
        students.length ? 'Selecione um aluno' : 'Nenhum aluno cadastrado',
        '',
      ));
      students.forEach(student => {
        select.add(new Option(
          `${student.matricula} — ${student.nome}`,
          student.id,
        ));
      });
    }).catch(error => {
      select.replaceChildren(new Option('Falha ao carregar alunos', ''));
      if (out) out.textContent = errorMessage(error);
    });
  }
  getElement<HTMLButtonElement>('buscarHistorico')?.addEventListener('click', () => {
    const alunoId = getValue('alunoHistorico');
    if (!alunoId) {
      if (out) out.textContent = 'Selecione um aluno para consultar o histórico.';
      return;
    }
    void loadHistory(alunoId);
  });
  out?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>(
      '.baixar-relatorio-historico',
    );
    if (!button?.dataset.id) return;
    button.disabled = true;
    void downloadReportFile(
      button.dataset.id,
      button.dataset.name || 'relatorio-assinado.pdf',
    ).catch(error => {
      out.insertAdjacentText('beforeend', ` ${errorMessage(error)}`);
    }).finally(() => {
      if (button.isConnected) button.disabled = false;
    });
  });
}
async function loadHistory(alunoId: string): Promise<void> {
  const out = getElement<HTMLElement>('historicoResultado');
  if (!out) return;
  out.textContent = 'Carregando histórico...';
  try {
    const [rows, reports] = await Promise.all([
      listarHistoricoAluno(alunoId),
      listarRelatoriosHistoricoAluno(alunoId),
    ]);
    const solicitationsHtml = rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Motivo</th><th>Status</th><th>Criação</th><th>Atualização</th></tr></thead><tbody>${rows.map(row => `<tr><td>${esc(row.id)}</td><td>${esc(row.motivo)}</td><td>${esc(statusLabel(row.status))}</td><td>${dateText(row.criado_em)}</td><td>${dateText(row.atualizado_em)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Nenhuma solicitação encontrada.</p>';
    const reportsHtml = reports.length
      ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Relatório</th><th>PDF assinado final</th><th>Ação</th></tr></thead><tbody>${reports.map(report => `<tr><td>${esc(report.data_relatorio)}</td><td>${esc(report.titulo)}</td><td>${esc(report.anexo.nome)} (${Math.ceil(report.anexo.tamanho_bytes / 1024)} KiB)</td><td><button type="button" class="btn secondary baixar-relatorio-historico" data-id="${esc(report.id)}" data-name="${esc(report.anexo.nome)}">Baixar PDF</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Nenhum relatório assinado finalizado.</p>';
    out.innerHTML = `<h4>Solicitações PAEE</h4>${solicitationsHtml}<h4>Relatórios de acompanhamento assinados</h4>${reportsHtml}`;
  } catch (error) { out.textContent = errorMessage(error); }
}

function setupTickets() {
  let selectedSolicitationId: string | null = null;
  let previewUrl: string | null = null;
  const panel = getElement<HTMLElement>('detalhesChamado');
  const out = getElement<HTMLElement>('detalhesChamadoConteudo');
  const showDetails = async (id: string) => {
    if (!panel || !out) return;
    selectedSolicitationId = id;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    panel.hidden = false;
    out.textContent = 'Carregando detalhes e documentos...';
    try {
      const [row, attachments] = await Promise.all([
        obterSolicitacao(id),
        listarAnexosSolicitacao(id),
      ]);
      const canChangeDocuments =
        currentUser?.perfil === 'ALUNO' &&
        row.documentos_editaveis;
      const attachmentList = attachments.length
        ? `<ul>${attachments.map(file => `<li>${esc(file.nome)} (${Math.ceil(file.tamanho_bytes / 1024)} KiB) <button class="btn secondary preview-solicitation-document" type="button" data-id="${esc(file.id)}" data-name="${esc(file.nome)}">Visualizar</button> <button class="btn secondary download-solicitation-document" type="button" data-id="${esc(file.id)}" data-name="${esc(file.nome)}">Baixar</button> ${canChangeDocuments ? `<button class="btn secondary remove-solicitation-document" type="button" data-id="${esc(file.id)}">Remover</button>` : ''}</li>`).join('')}</ul>`
        : '<p class="muted">Nenhum documento anexado.</p>';
      const uploadForm = canChangeDocuments
        ? `<form class="solicitation-documents-form" data-id="${esc(row.id)}"><label for="documentosAdicionais">Adicionar documentos PDF (opcional)</label><input id="documentosAdicionais" type="file" accept="application/pdf,.pdf" multiple><small>Até 10 arquivos por envio, 10 MiB cada. A coleta encerra quando a solicitação passa para “Em preenchimento”.</small><button class="btn secondary" type="submit">Enviar documentos</button><p class="message" role="status"></p></form>`
        : '<p class="muted">A coleta de documentos está encerrada.</p>';
      const canClassify =
        currentUser?.perfil === 'COORDENADOR' &&
        ['ABERTA', 'EM_ANALISE'].includes(row.status);
      const classificationForm = canClassify
        ? `<form class="solicitation-classification-form" data-id="${esc(row.id)}"><label for="deficienciaSolicitacao">Deficiência do aluno (texto livre)</label><textarea id="deficienciaSolicitacao" name="deficiencia" maxlength="240" required>${esc(row.deficiencia || '')}</textarea><label for="categoriaSolicitacao">Categoria interna para formulários e relatórios</label><select id="categoriaSolicitacao" name="categoria_deficiencia" required><option value="">Selecione</option>${Object.entries(categoryLabels).map(([code, label]) => `<option value="${esc(code)}" ${row.categoria_funcional === code ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select><small>Defina a descrição e a categoria antes de iniciar o preenchimento do formulário.</small><button class="btn secondary" type="submit">Salvar classificação</button><p class="message" role="status"></p></form>`
        : '';
      out.innerHTML = `<dl class="detail-list"><dt>Tipo</dt><dd>Solicitação PAEE</dd><dt>Solicitação</dt><dd>${esc(row.id)}</dd><dt>Aluno</dt><dd>${esc(row.aluno_nome)} (${esc(row.matricula)})</dd><dt>Motivo</dt><dd>${esc(row.motivo)}</dd><dt>Status</dt><dd>${esc(statusLabel(row.status))}</dd><dt>Deficiência</dt><dd>${esc(row.deficiencia || 'Ainda não definida')}</dd><dt>Categoria interna</dt><dd>${esc(categoryLabels[row.categoria_funcional || ''] || row.categoria_funcional || 'Pendente')}</dd><dt>Criado em</dt><dd>${dateText(row.criado_em)}</dd><dt>Formulário</dt><dd>${esc(row.formulario_id)}</dd></dl>${classificationForm}<h4>Documentos anexados</h4>${attachmentList}<div id="solicitacaoArquivoPreview" class="solicitation-document-preview" hidden></div>${uploadForm}`;
    } catch (error) {
      out.textContent = errorMessage(error);
    }
  };

  getElement<HTMLInputElement>('search')?.addEventListener('input', filterTickets);
  getElement<HTMLSelectElement>('filter')?.addEventListener('change', filterTickets);
  getElement<HTMLElement>('tickets')?.addEventListener('click', async event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('.details-ticket');
    if (!button) return;
    const id = button.dataset.id;
    if (id) await showDetails(id);
  });
  panel?.addEventListener('click', async event => {
    if (!(event.target instanceof Element) || !selectedSolicitationId) return;
    const downloadButton = event.target.closest<HTMLButtonElement>(
      '.download-solicitation-document',
    );
    if (downloadButton?.dataset.id) {
      downloadButton.disabled = true;
      try {
        const blob = await baixarAnexoSolicitacao(
          selectedSolicitationId,
          downloadButton.dataset.id,
        );
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = downloadButton.dataset.name || 'documento.pdf';
        link.hidden = true;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (error) {
        if (out) out.insertAdjacentText('beforeend', ` ${errorMessage(error)}`);
      } finally {
        downloadButton.disabled = false;
      }
      return;
    }

    const previewButton = event.target.closest<HTMLButtonElement>(
      '.preview-solicitation-document',
    );
    if (previewButton?.dataset.id) {
      previewButton.disabled = true;
      try {
        const blob = await baixarAnexoSolicitacao(
          selectedSolicitationId,
          previewButton.dataset.id,
        );
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(blob);
        const viewer = getElement<HTMLDivElement>('solicitacaoArquivoPreview');
        if (!viewer) return;
        const title = document.createElement('p');
        title.textContent = previewButton.dataset.name || 'Documento enviado';
        const frame = document.createElement('iframe');
        frame.className = 'solicitation-document-viewer';
        frame.title = `Visualização de ${title.textContent}`;
        frame.src = previewUrl;
        viewer.replaceChildren(title, frame);
        viewer.hidden = false;
        viewer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (error) {
        if (out) out.insertAdjacentText('beforeend', ` ${errorMessage(error)}`);
      } finally {
        previewButton.disabled = false;
      }
      return;
    }

    const removeButton = event.target.closest<HTMLButtonElement>(
      '.remove-solicitation-document',
    );
    if (removeButton?.dataset.id) {
      removeButton.disabled = true;
      try {
        await removerAnexoSolicitacao(
          selectedSolicitationId,
          removeButton.dataset.id,
        );
        await showDetails(selectedSolicitationId);
      } catch (error) {
        if (out) out.insertAdjacentText('beforeend', ` ${errorMessage(error)}`);
        removeButton.disabled = false;
      }
    }
  });
  panel?.addEventListener('submit', event => {
    if (!(event.target instanceof HTMLFormElement) ||
      !event.target.matches('.solicitation-classification-form')) return;
    event.preventDefault();
    const form = event.target;
    const id = form.dataset.id;
    const deficiencia = form.querySelector<HTMLTextAreaElement>(
      '[name="deficiencia"]',
    )?.value.trim();
    const categoriaDeficiencia = form.querySelector<HTMLSelectElement>(
      '[name="categoria_deficiencia"]',
    )?.value;
    if (!id || !deficiencia || !categoriaDeficiencia) {
      formMessage(form, 'Informe a deficiência e selecione a categoria interna.');
      return;
    }
    void once(form, async () => {
      try {
        await classificarSolicitacao(id, {
          deficiencia,
          categoria_deficiencia: categoriaDeficiencia,
        });
        const message = getElement<HTMLElement>('statusMessageTickets');
        if (message) message.textContent = 'Classificação do aluno salva.';
        await loadTickets();
        await showDetails(id);
      } catch (error) {
        formMessage(form, errorMessage(error));
      }
    });
    return;
  });
  panel?.addEventListener('submit', event => {
    if (!(event.target instanceof HTMLFormElement) ||
      !event.target.matches('.solicitation-documents-form')) return;
    event.preventDefault();
    const form = event.target;
    const id = form.dataset.id;
    const files = Array.from(
      form.querySelector<HTMLInputElement>('input[type="file"]')?.files || [],
    );
    if (!id || files.length === 0) {
      formMessage(form, 'Selecione ao menos um PDF para enviar.');
      return;
    }
    void once(form, async () => {
      try {
        await enviarAnexosSolicitacao(id, files);
        await showDetails(id);
      } catch (error) {
        formMessage(form, errorMessage(error));
      }
    });
  });
  getElement<HTMLElement>('tickets')?.addEventListener('change', async event => {
    if (!(event.target instanceof Element)) return;
    const select = event.target.closest<HTMLSelectElement>('.status-ticket');
    if (!select || !select.value) return;
    const id = select.dataset.id;
    if (!id) return;
    if (!isStatusSolicitacao(select.value)) {
      select.value = '';
      const message = getElement<HTMLElement>('statusMessageTickets');
      if (message) message.textContent = 'O status selecionado não é válido.';
      return;
    }
    select.disabled = true;
    try {
      await atualizarStatusSolicitacao(id, select.value);
      const message = getElement<HTMLElement>('statusMessageTickets');
      if (message) message.textContent = 'Status atualizado.';
      await loadTickets();
      await window.carregarResumoVisual?.();
    } catch (error) {
      const message = getElement<HTMLElement>('statusMessageTickets');
      if (error instanceof ApiClientError && error.status === 409) {
        if (message) {
          message.textContent = 'O status foi alterado por outra pessoa. A lista foi atualizada.';
        }
        await loadTickets();
      } else {
        if (message) message.textContent = errorMessage(error);
        select.value = '';
      }
    } finally {
      select.disabled = false;
    }
  });
  getElement<HTMLButtonElement>('fecharDetalhesChamado')?.addEventListener('click', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    const panel = getElement<HTMLElement>('detalhesChamado');
    if (panel) panel.hidden = true;
  });
}
function filterTickets() {
  const query = getValue('search').toLowerCase();
  const status = getValue('filter');
  document.querySelectorAll<HTMLTableRowElement>('#ticketsBody tr[data-row-id]').forEach(row => {
    const matchSearch = (row.textContent || '').toLowerCase().includes(query);
    const matchStatus = !status || row.dataset.status === status;
    row.hidden = !(matchSearch && matchStatus);
  });
}
async function loadTickets() {
  const tbody = getElement<HTMLTableSectionElement>('ticketsBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6">Carregando solicitações...</td></tr>';
  try {
    const rows = await listarSolicitacoes();
    const metrics = document.querySelectorAll('.cards .metric strong');
    const count = (status: string) => rows.filter(row => row.status === status).length;
    [rows.length, count('ABERTA'), rows.filter(row => ['EM_ANALISE', 'EM_PREENCHIMENTO', 'AGUARDANDO_ASSINATURAS', 'APROVADA'].includes(row.status)).length, count('CONCLUIDA') + count('DEFERIDA')].forEach((value, index) => {
      if (metrics[index]) metrics[index].textContent = String(value);
    });
    tbody.innerHTML = rows.length
      ? rows.map(row => {
        const transitions = (allowedTransitions[row.status] || [])
          .filter(next => next !== 'EM_PREENCHIMENTO' ||
            row.categoria_funcional !== null);
        return `<tr data-row-id="${esc(row.id)}" data-status="${esc(row.status)}"><td>${esc(row.id)}</td><td>${esc(row.motivo)}</td><td>${esc(row.aluno_nome)} (${esc(row.matricula)})</td><td>${dateText(row.criado_em)}</td><td><span class="status">${esc(statusLabel(row.status))}</span></td><td><button class="btn secondary details-ticket" data-id="${esc(row.id)}" type="button">Detalhes</button> ${currentUser?.perfil === 'COORDENADOR' ? `<select class="status-ticket" aria-label="Novo status" data-id="${esc(row.id)}"><option value="">Alterar status…</option>${transitions.map(next => `<option value="${next}">${esc(statusLabel(next))}</option>`).join('')}</select>` : ''}</td></tr>`;
      }).join('')
      : '<tr><td colspan="6">Nenhuma solicitação disponível.</td></tr>';
    filterTickets();
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="6">${esc(errorMessage(error))}</td></tr>`;
  }
}

function setupUsers() {
  const createForm = getElement<HTMLFormElement>('usuarioForm');
  const setStudentRequirements = (roleId: string, matriculaId: string) => {
    const role = getElement<HTMLSelectElement>(roleId);
    const matricula = getElement<HTMLInputElement>(matriculaId);
    if (!role || !matricula) return;
    const update = () => {
      const isStudent = role.value === 'ALUNO';
      matricula.required = isStudent;
    };
    role.addEventListener('change', update);
    update();
  };
  setStudentRequirements('novoPapel', 'novaMatricula');
  setStudentRequirements('editarPapel', 'editarMatricula');
  createForm?.addEventListener('submit', event => {
    event.preventDefault();
    void once(createForm, async () => {
      const perfil = getValue('novoPapel');
      const payload: Record<string, string> = {
        nome: getValue('novoNome'),
        email: getValue('novoEmail'),
        senha: getValue('novaSenha'),
        perfil,
        telefone: getValue('novoTelefone'),
      };
      if (perfil === 'ALUNO') {
        payload.matricula = getValue('novaMatricula');
        payload.curso = getValue('novoCurso');
        payload.periodo = getValue('novoPeriodo');
      }
      try {
        await apiRequest('/usuarios', { method: 'POST', body: JSON.stringify(payload) });
        formMessage(createForm, 'Usuário criado.');
        createForm.reset();
        await loadUsers();
        await loadAudit();
      } catch (error) { formMessage(createForm, errorMessage(error)); }
    });
  });
  getElement<HTMLElement>('usuariosResultado')?.addEventListener('click', async event => {
    if (!(event.target instanceof Element)) return;
    const editButton = event.target.closest<HTMLButtonElement>('.editar-usuario');
    const toggleButton = event.target.closest<HTMLButtonElement>('.alternar-usuario');
    if (editButton) {
      const encodedUser = editButton.dataset.user;
      if (!encodedUser) return;
      const user = JSON.parse(decodeURIComponent(encodedUser)) as AdminUser;
      const values: Array<[string, string]> = [
        ['editarUsuarioId', user.id],
        ['editarNome', user.nome || ''],
        ['editarEmail', user.email || ''],
        ['editarPapel', user.perfil || ''],
        ['editarMatricula', user.matricula || ''],
        ['editarCurso', user.curso || ''],
        ['editarPeriodo', user.periodo || ''],
        ['editarTelefone', user.telefone || ''],
      ];
      values.forEach(([id, value]) => {
        const input = getElement<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id);
        if (input) input.value = value;
      });
      const isStudent = user.perfil === 'ALUNO';
      const matricula = getElement<HTMLInputElement>('editarMatricula');
      if (matricula) matricula.required = isStudent;
      return;
    }
    if (!toggleButton) return;
    const userId = toggleButton.dataset.id;
    if (!userId) return;
    try {
      const action = toggleButton.dataset.active === 'true' ? 'desativar' : 'reativar';
      await apiRequest(`/usuarios/${encodeURIComponent(userId)}/${action}`, { method: 'POST' });
      await loadUsers();
      await loadAudit();
    } catch (error) {
      const output = getElement<HTMLElement>('usuarioMensagem');
      if (output) output.textContent = errorMessage(error);
    }
  });
  getElement<HTMLFormElement>('editarUsuarioForm')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    void once(form, async () => {
      const perfil = getValue('editarPapel');
      const payload: Record<string, string | null> = {
        nome: getValue('editarNome'),
        email: getValue('editarEmail'),
        perfil,
        telefone: getValue('editarTelefone'),
      };
      if (perfil === 'ALUNO') {
        payload.matricula = getValue('editarMatricula');
        payload.curso = getValue('editarCurso');
        payload.periodo = getValue('editarPeriodo');
      }
      const password = getValue('editarSenha');
      if (password) payload.senha = password;
      try {
        await apiRequest(`/usuarios/${encodeURIComponent(getValue('editarUsuarioId'))}`, { method: 'PATCH', body: JSON.stringify(payload) });
        formMessage(form, 'Usuário atualizado.');
        form.reset();
        await loadUsers();
        await loadAudit();
      } catch (error) { formMessage(form, errorMessage(error)); }
    });
  });
}
async function loadUsers() {
  const out = getElement<HTMLElement>('usuariosResultado');
  if (!out || currentUser?.perfil !== 'COORDENADOR') return;
  try {
    const rows = await apiRequest<AdminUser[]>('/usuarios');
    out.innerHTML = rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Matrícula</th><th>Deficiência informada</th><th>Categoria interna</th><th>Estado</th><th>Ações</th></tr></thead><tbody>${rows.map(user => `<tr><td>${esc(user.id)}</td><td>${esc(user.nome)}</td><td>${esc(user.email)}</td><td>${esc(user.perfil)}</td><td>${esc(user.matricula || '—')}</td><td>${esc(user.deficiencia || '—')}</td><td>${esc(categoryLabels[user.categoria_deficiencia || ''] || user.categoria_deficiencia || '—')}</td><td>${user.ativo ? 'Ativo' : 'Inativo'}</td><td><button class="btn secondary editar-usuario" type="button" data-user="${encodeURIComponent(JSON.stringify(user))}">Editar</button> <button class="btn secondary alternar-usuario" type="button" data-id="${esc(user.id)}" data-active="${Boolean(user.ativo)}">${user.ativo ? 'Desativar' : 'Reativar'}</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Nenhum usuário cadastrado.</p>';
  } catch (error) { out.textContent = errorMessage(error); }
}
async function loadAudit() {
  const out = getElement<HTMLElement>('auditoriaResultado');
  if (!out || currentUser?.perfil !== 'COORDENADOR') return;
  try {
    const rows = await api<AuditEvent[]>('/api/auditoria');
    out.innerHTML = rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Ator</th><th>Perfil</th><th>Ação</th><th>Registro</th></tr></thead><tbody>${rows.map(row => `<tr><td>${dateText(row.ocorrido_em)}</td><td>#${row.ator_id_usuario}</td><td>${esc(row.ator_papel)}</td><td>${esc(row.acao)}</td><td>${esc(row.entidade)} #${esc(row.alvo_id)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Nenhum evento registrado.</p>';
  } catch (error) { out.textContent = errorMessage(error); }
}
async function exportReports() {
  const button = getElement<HTMLButtonElement>('exportarRelatorios');
  if (!button) return;
  button.disabled = true;
  try {
    const columns: Array<{ key: keyof RelatorioDto; label: string }> = [
      { key: 'id', label: 'ID' },
      { key: 'aluno_id', label: 'ID do aluno' },
      { key: 'categoria_funcional', label: 'Categoria funcional' },
      { key: 'materia', label: 'Matéria' },
      { key: 'data_relatorio', label: 'Data do relatório' },
      { key: 'titulo', label: 'Título' },
      { key: 'avaliacoes', label: 'Avaliações' },
      { key: 'descricao', label: 'Descrição' },
    ];
    const cell = (value: unknown) => `"${String(value && typeof value === 'object' ? JSON.stringify(value) : value ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [columns.map(column => cell(column.label)).join(';')];
    let cursor: string | null = null;
    do {
      const page = await listarRelatorios({ limit: 100, cursor });
      lines.push(...page.items.map(row =>
        columns.map(column => cell(row[column.key])).join(';')
      ));
      cursor = page.next_cursor;
    } while (cursor);
    if (lines.length === 1) throw new Error('Não há relatórios para exportar.');
    const csv = '\uFEFF' + lines.join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'relatorios_paee.csv';
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  } catch (error) {
    const out = getElement<HTMLElement>('relatoriosResultado');
    if (out) {
      const message = document.createElement('p');
      message.className = 'message';
      message.textContent = errorMessage(error);
      out.append(message);
    }
  } finally { button.disabled = false; }
}

if (document.body.classList.contains('portal')) void iniciarSessao();
