import { togglePasswordVisibility } from '../../js/telas';

interface LoginResponse {
  access_token: string;
  detail?: string;
}

const API_URL = window.PAEE_API_URL || window.location.origin;

function isLoginResponse(value: unknown): value is LoginResponse {
  return typeof value === 'object'
    && value !== null
    && 'access_token' in value
    && typeof value.access_token === 'string';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Não foi possível entrar.';
}

function showInfoModal(title: string, content: string): void {
  const titleElement = document.getElementById('modalTitle');
  const contentElement = document.getElementById('modalContent');
  const modal = document.getElementById('infoModal');
  if (!titleElement || !contentElement || !modal) return;
  titleElement.textContent = title;
  contentElement.textContent = content;
  modal.classList.remove('hidden');
}

function closeInfoModal(): void {
  document.getElementById('infoModal')?.classList.add('hidden');
}

function hideMessage(): void {
  const panel = document.getElementById('statusMessage');
  panel?.classList.add('hidden');
  panel?.classList.remove('flex');
}

function showLoginMessage(message: string, isError = false): void {
  const panel = document.getElementById('statusMessage');
  const icon = document.getElementById('statusIcon');
  const text = document.getElementById('statusText');
  if (!panel || !icon || !text) return;
  panel.classList.remove('hidden', 'bg-red-50', 'text-red-700', 'bg-gray-50', 'text-gray-700');
  panel.classList.add('flex', isError ? 'bg-red-50' : 'bg-gray-50', isError ? 'text-red-700' : 'text-gray-700');
  icon.className = isError
    ? 'fa-solid fa-circle-exclamation'
    : 'fa-solid fa-circle-notch fa-spin';
  text.textContent = message;
}

async function handleLogin(form: HTMLFormElement): Promise<void> {
  const identifier = form.querySelector<HTMLInputElement>('#identifier');
  const password = form.querySelector<HTMLInputElement>('#password');
  const submitButton = document.getElementById('submitBtn');
  const buttonText = document.getElementById('btnText');
  const spinner = document.getElementById('btnSpinner');
  const email = identifier?.value.trim();
  const senha = password?.value;

  if (!email || !senha) {
    showLoginMessage('Informe e-mail e senha.', true);
    return;
  }
  if (!(submitButton instanceof HTMLButtonElement) || !buttonText || !spinner) return;

  hideMessage();
  submitButton.disabled = true;
  buttonText.textContent = 'Entrando...';
  spinner.classList.remove('hidden');
  showLoginMessage('Verificando credenciais...');

  try {
    const response = await fetch(`${API_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: email, password: senha }),
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = typeof result === 'object' && result !== null && 'detail' in result
        && typeof result.detail === 'string'
        ? result.detail
        : 'Não foi possível entrar.';
      throw new Error(detail);
    }
    if (!isLoginResponse(result)) {
      throw new Error('A resposta do servidor não contém um token de acesso válido.');
    }

    sessionStorage.setItem('paee_token', result.access_token);
    sessionStorage.removeItem('paee_usuario');
    localStorage.removeItem('paee_email');
    window.location.assign('/frontend/paginas/tela_inicial.html');
  } catch (error) {
    showLoginMessage(errorMessage(error), true);
  } finally {
    submitButton.disabled = false;
    buttonText.textContent = 'Entrar no Portal';
    spinner.classList.add('hidden');
  }
}

document.querySelector<HTMLFormElement>('#loginForm')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form instanceof HTMLFormElement) void handleLogin(form);
});

document.querySelector<HTMLButtonElement>('#togglePasswordBtn')
  ?.addEventListener('click', togglePasswordVisibility);

document.querySelectorAll<HTMLElement>('[data-action="hide-message"]').forEach(button => {
  button.addEventListener('click', hideMessage);
});
document.querySelectorAll<HTMLElement>('[data-action="forgot-password"]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    showInfoModal(
      'Recuperação de senha',
      'A recuperação de senha não está disponível no modo local. Entre em contato com o suporte da instituição.',
    );
  });
});
document.querySelectorAll<HTMLElement>('[data-action="close-modal"]').forEach(button => {
  button.addEventListener('click', closeInfoModal);
});
document.querySelectorAll<HTMLElement>('[data-modal-title][data-modal-content]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    const title = link.dataset.modalTitle;
    const content = link.dataset.modalContent;
    if (title && content) showInfoModal(title, content);
  });
});
document.querySelectorAll<HTMLImageElement>('img[data-fallback-src]').forEach(image => {
  image.addEventListener('error', () => {
    const fallback = image.dataset.fallbackSrc;
    if (fallback) image.src = fallback;
    image.removeAttribute('data-fallback-src');
  }, { once: true });
});
