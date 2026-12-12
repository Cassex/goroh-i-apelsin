import { authService } from '../services/auth';
import { spawnSparkles } from '../animations/flip';
import type { AuthState } from '../types/auth';

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

export interface AuthUIController {
  openModal(): void;
  closeModal(): void;
  showToast(message: string): void;
}

interface AuthUIOptions {
  onAddPhotoClick?: () => void;
}

export function initAuthUI(options: AuthUIOptions = {}): AuthUIController {
  const openBtn = requireElement<HTMLButtonElement>('authOpenBtn');
  const editorControls = requireElement<HTMLDivElement>('authEditorControls');
  const logoutBtn = requireElement<HTMLButtonElement>('authLogoutBtn');
  const addPhotoBtn = requireElement<HTMLButtonElement>('editorAddPhotoBtn');

  const modal = requireElement<HTMLDivElement>('authModal');
  const backdrop = requireElement<HTMLDivElement>('authModalBackdrop');
  const card = requireElement<HTMLDivElement>('authModalCard');
  const closeBtn = requireElement<HTMLButtonElement>('authModalClose');
  const form = requireElement<HTMLFormElement>('authForm');
  const input = requireElement<HTMLInputElement>('authCodeInput');
  const toggleVisBtn = requireElement<HTMLButtonElement>('authToggleVis');
  const errorEl = requireElement<HTMLParagraphElement>('authError');
  const submitBtn = requireElement<HTMLButtonElement>('authSubmitBtn');
  const modeNote = requireElement<HTMLParagraphElement>('authModeNote');
  const toastEl = requireElement<HTMLDivElement>('toast');

  let isModalOpen = false;
  let toastTimer: number | null = null;

  function showToast(message: string): void {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      toastTimer = null;
    }, 3200);
  }

  function applyAuthState(state: AuthState): void {
    const isEditor = state.role === 'editor';
    document.body.classList.toggle('is-editor-mode', isEditor);

    openBtn.hidden = isEditor;
    editorControls.hidden = !isEditor;
    addPhotoBtn.hidden = !isEditor;

    modeNote.textContent =
      state.mode === 'supabase-edge'
        ? 'Проверка кода выполняется защищённо на сервере Supabase.'
        : 'Локальный режим проверки кода (SHA-256). Для продакшена подключи Supabase Edge Function.';
  }

  function openModal(): void {
    if (isModalOpen) return;
    isModalOpen = true;
    errorEl.textContent = '';
    input.value = '';
    input.type = 'password';
    toggleVisBtn.setAttribute('aria-pressed', 'false');

    modal.hidden = false;
    document.body.classList.add('is-modal-open');

    requestAnimationFrame(() => {
      modal.classList.add('is-open');
      input.focus({ preventScroll: true });
    });
  }

  function closeModal(): void {
    if (!isModalOpen) return;
    isModalOpen = false;
    modal.classList.remove('is-open');

    window.setTimeout(() => {
      if (!isModalOpen) {
        modal.hidden = true;
        // Снимаем блокировку скролла только если лайтбокс не открыт
        const lightbox = document.getElementById('lightbox');
        if (!lightbox || lightbox.hidden) {
          document.body.classList.remove('is-modal-open');
        }
      }
    }, 260);
  }

  function triggerShake(): void {
    card.classList.remove('is-shaking');
    void card.offsetWidth;
    card.classList.add('is-shaking');
  }

  openBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', closeModal);

  toggleVisBtn.addEventListener('click', () => {
    const nextVisible = input.type === 'password';
    input.type = nextVisible ? 'text' : 'password';
    toggleVisBtn.setAttribute('aria-pressed', nextVisible ? 'true' : 'false');
    input.focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    submitBtn.disabled = true;
    const prevLabel = submitBtn.textContent;
    submitBtn.textContent = 'Проверяем...';

    const result = await authService.signInWithCode(input.value);

    submitBtn.disabled = false;
    submitBtn.textContent = prevLabel;

    if (result.ok) {
      spawnSparkles(submitBtn);
      closeModal();
      showToast('Режим редактора включён ✦');
    } else {
      errorEl.textContent = result.error ?? 'Неверный секретный код.';
      triggerShake();
      input.select();
    }
  });

  logoutBtn.addEventListener('click', () => {
    authService.signOut();
    showToast('Режим редактора отключён — только просмотр');
  });

  addPhotoBtn.addEventListener('click', () => {
    if (options.onAddPhotoClick) {
      options.onAddPhotoClick();
    } else {
      showToast('Форма загрузки новых фото в Supabase — следующий шаг ✦');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isModalOpen) {
      event.preventDefault();
      closeModal();
    }
  });

  authService.subscribe(applyAuthState);

  return { openModal, closeModal, showToast };
}
