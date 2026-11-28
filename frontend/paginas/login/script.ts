import { togglePasswordVisibility } from '../../js/telas';
import {
  changeInitialPassword,
  login,
  redirectToPortal,
  resumeSession,
} from '../../js/auth';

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

function showInitialPasswordForm(): void {
  const loginForm = document.getElementById('loginForm');
  const initialPasswordForm = document.getElementById('initialPasswordForm');
  if (!loginForm || !initialPasswordForm) {
    showLoginMessage('Não foi possível carregar o formulário de troca de senha.', true);
    return;
  }
  loginForm.classList.add('hidden');
  document.getElementById('loginHelp')?.classList.add('hidden');
  initialPasswordForm.classList.remove('hidden');
  showLoginMessage('Altere a senha inicial para continuar.');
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
    const result = await login(email, senha);
    localStorage.removeItem('paee_email');
    if (result.troca_senha_obrigatoria) {
      showInitialPasswordForm();
      return;
    }

    redirectToPortal();
  } catch (error) {
    showLoginMessage(errorMessage(error), true);
  } finally {
    submitButton.disabled = false;
    buttonText.textContent = 'Entrar no Portal';
    spinner.classList.add('hidden');
    if (password) password.value = '';
  }
}

async function handleInitialPasswordChange(form: HTMLFormElement): Promise<void> {
  const currentPassword = form.querySelector<HTMLInputElement>('#initialPasswordCurrent');
  const newPassword = form.querySelector<HTMLInputElement>('#initialPasswordNew');
  const confirmPassword = form.querySelector<HTMLInputElement>('#initialPasswordConfirm');
  const submitButton = document.getElementById('changeInitialPasswordBtn');
  const buttonText = document.getElementById('changePasswordBtnText');
  const spinner = document.getElementById('changePasswordSpinner');

  if (!currentPassword || !newPassword || !confirmPassword) {
    showLoginMessage('O formulário de troca de senha está incompleto.', true);
    return;
  }
  if (!(submitButton instanceof HTMLButtonElement) || !buttonText || !spinner) {
    showLoginMessage('Não foi possível iniciar a troca de senha.', true);
    return;
  }
  if (!form.reportValidity()) return;

  const current = currentPassword.value;
  const next = newPassword.value;
  const codePointLength = [...next].length;
  const byteLength = new TextEncoder().encode(next).length;
  if (codePointLength < 12 || byteLength > 72) {
    showLoginMessage('A nova senha deve ter ao menos 12 caracteres e no máximo 72 bytes.', true);
    return;
  }
  if (next !== confirmPassword.value) {
    showLoginMessage('A confirmação não corresponde à nova senha.', true);
    return;
  }
  if (next === current) {
    showLoginMessage('A nova senha deve ser diferente da senha inicial.', true);
    return;
  }

  hideMessage();
  submitButton.disabled = true;
  buttonText.textContent = 'Salvando...';
  spinner.classList.remove('hidden');
  showLoginMessage('Atualizando sua senha...');

  try {
    await changeInitialPassword(current, next);
    redirectToPortal();
  } catch (error) {
    showLoginMessage(errorMessage(error), true);
  } finally {
    submitButton.disabled = false;
    buttonText.textContent = 'Salvar nova senha';
    spinner.classList.add('hidden');
    currentPassword.value = '';
    newPassword.value = '';
    confirmPassword.value = '';
  }
}

document.querySelector<HTMLFormElement>('#loginForm')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form instanceof HTMLFormElement) void handleLogin(form);
});

document.querySelector<HTMLFormElement>('#initialPasswordForm')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form instanceof HTMLFormElement) void handleInitialPasswordChange(form);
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

void resumeSession().then(state => {
  if (state === 'authenticated') {
    redirectToPortal();
  } else if (state === 'initial-password-change') {
    showInitialPasswordForm();
  }
}).catch(error => {
  showLoginMessage(errorMessage(error), true);
});
