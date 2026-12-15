import { ALBUMS } from '../data/albums';
import { spawnSparkles } from '../animations/flip';
import { authService } from '../services/auth';
import {
  createPetFact,
  deletePetFact,
  getPetScopeShortLabel,
  updatePetFact,
} from '../services/petFacts';
import type { AlbumId, PetFact } from '../types/album';

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

function syncBodyModalState(): void {
  const modalIds = ['lightbox', 'authModal', 'uploadModal', 'petFactModal'];
  const anyOpen = modalIds.some((id) => {
    const el = document.getElementById(id);
    return Boolean(el && !el.hidden);
  });
  document.body.classList.toggle('is-modal-open', anyOpen);
}

type PetScopeFilter = 'all' | AlbumId;

export interface PetFactsModalController {
  open(defaultPetScope?: AlbumId): void;
  close(): void;
  setPetFacts(items: readonly PetFact[], isFallback: boolean): void;
}

interface PetFactsModalOptions {
  isPetFactDiscovered: (petFactId: string) => boolean;
  onPetFactCreated?: (fact: PetFact) => void;
  onPetFactsChanged: (items: PetFact[]) => void;
  onToast?: (message: string) => void;
}

export function initPetFactsModal(options: PetFactsModalOptions): PetFactsModalController {
  const modal = requireElement<HTMLDivElement>('petFactModal');
  const backdrop = requireElement<HTMLDivElement>('petFactModalBackdrop');
  const closeBtn = requireElement<HTMLButtonElement>('petFactModalClose');

  const form = requireElement<HTMLFormElement>('petFactForm');
  const formHeading = requireElement<HTMLHeadingElement>('petFactFormHeading');
  const cancelEditBtn = requireElement<HTMLButtonElement>('petFactCancelEditBtn');
  const scopePillsWrap = requireElement<HTMLDivElement>('petFactScopePills');
  const titleInput = requireElement<HTMLInputElement>('petFactTitleInput');
  const textInput = requireElement<HTMLTextAreaElement>('petFactTextInput');
  const formError = requireElement<HTMLParagraphElement>('petFactFormError');
  const submitBtn = requireElement<HTMLButtonElement>('petFactSubmitBtn');

  const listCount = requireElement<HTMLSpanElement>('petFactListCount');
  const filterPillsWrap = requireElement<HTMLDivElement>('petFactFilterPills');
  const fallbackNote = requireElement<HTMLParagraphElement>('petFactFallbackNote');
  const listEl = requireElement<HTMLDivElement>('petFactList');

  let isOpen = false;
  let isSaving = false;
  let deletingId: string | null = null;
  let confirmingDeleteId: string | null = null;
  let editingId: string | null = null;
  let selectedScope: AlbumId = 'goroh';
  let activeFilter: PetScopeFilter = 'all';
  let items: PetFact[] = [];
  let isFallbackMode = false;

  function showFormError(message: string): void {
    formError.textContent = message;
    formError.hidden = !message;
  }

  function renderScopePills(): void {
    scopePillsWrap.innerHTML = '';
    const fragment = document.createDocumentFragment();

    ALBUMS.forEach((album) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pet-facts-scope-pill pet-facts-scope-pill--${album.id}`;
      btn.dataset.scope = album.id;
      btn.textContent = album.name;
      btn.classList.toggle('is-active', album.id === selectedScope);
      btn.setAttribute('aria-pressed', album.id === selectedScope ? 'true' : 'false');
      btn.addEventListener('click', () => {
        if (isSaving) return;
        selectedScope = album.id;
        syncScopePills();
      });
      fragment.appendChild(btn);
    });

    scopePillsWrap.appendChild(fragment);
  }

  function syncScopePills(): void {
    scopePillsWrap.querySelectorAll<HTMLButtonElement>('.pet-facts-scope-pill').forEach((btn) => {
      const active = btn.dataset.scope === selectedScope;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderFilterPills(): void {
    filterPillsWrap.innerHTML = '';
    const filters: ReadonlyArray<{ id: PetScopeFilter; label: string }> = [
      { id: 'all', label: 'Все' },
      { id: 'goroh', label: 'Горох' },
      { id: 'apelsin', label: 'Апельсин' },
      { id: 'both', label: 'Оба' },
    ];

    const fragment = document.createDocumentFragment();
    filters.forEach((filter) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pet-facts-filter-pill';
      btn.dataset.filter = filter.id;
      btn.textContent = filter.label;
      btn.classList.toggle('is-active', filter.id === activeFilter);
      btn.addEventListener('click', () => {
        activeFilter = filter.id;
        confirmingDeleteId = null;
        renderFilterPills();
        renderList();
      });
      fragment.appendChild(btn);
    });

    filterPillsWrap.appendChild(fragment);
  }

  function resetForm(defaultScope: AlbumId = selectedScope): void {
    editingId = null;
    selectedScope = defaultScope;
    titleInput.value = '';
    textInput.value = '';
    showFormError('');
    formHeading.textContent = 'Новая особенность';
    submitBtn.textContent = 'Сохранить особенность';
    cancelEditBtn.hidden = true;
    syncScopePills();
  }

  function startEdit(item: PetFact): void {
    if (isSaving || deletingId) return;
    editingId = item.id;
    confirmingDeleteId = null;
    selectedScope = item.petScope;
    titleInput.value = item.title;
    textInput.value = item.text;
    showFormError('');
    formHeading.textContent = 'Редактирование особенности';
    submitBtn.textContent = 'Обновить особенность';
    cancelEditBtn.hidden = false;
    syncScopePills();
    renderList();
    titleInput.focus({ preventScroll: false });
  }

  async function handleDelete(item: PetFact): Promise<void> {
    if (isSaving || deletingId) return;
    deletingId = item.id;
    showFormError('');
    renderList();

    try {
      await deletePetFact(item.id);
      items = items.filter((entry) => entry.id !== item.id);
      if (editingId === item.id) {
        resetForm();
      }
      deletingId = null;
      confirmingDeleteId = null;
      options.onPetFactsChanged([...items]);
      options.onToast?.(`Особенность «${item.title}» удалена`);
      renderList();
    } catch (err) {
      deletingId = null;
      confirmingDeleteId = null;
      showFormError(err instanceof Error ? err.message : 'Не удалось удалить особенность.');
      renderList();
    }
  }

  function renderList(): void {
    const discovered = items.filter((item) => options.isPetFactDiscovered(item.id));
    const filtered =
      activeFilter === 'all'
        ? discovered
        : discovered.filter((item) => item.petScope === activeFilter);

    listCount.textContent = String(filtered.length);
    fallbackNote.hidden = !isFallbackMode;
    listEl.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'pet-facts-list__empty';
      empty.textContent =
        discovered.length === 0
          ? 'Открытых особенностей пока нет — они появляются здесь после того, как выпадут под фото, или когда ты добавишь новую выше.'
          : 'Для этого фильтра открытых особенностей пока нет.';
      listEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'pet-fact-item';
      if (editingId === item.id) {
        card.classList.add('is-editing');
      }

      const top = document.createElement('div');
      top.className = 'pet-fact-item__top';

      const chip = document.createElement('span');
      chip.className = `pet-chip pet-chip--${item.petScope}`;
      chip.textContent = getPetScopeShortLabel(item.petScope);

      const actions = document.createElement('div');
      actions.className = 'pet-fact-item__actions';

      const isConfirming = confirmingDeleteId === item.id;
      const isDeletingThis = deletingId === item.id;

      if (isConfirming) {
        const cancelDel = document.createElement('button');
        cancelDel.type = 'button';
        cancelDel.className = 'pet-fact-item__btn';
        cancelDel.textContent = 'Отмена';
        cancelDel.disabled = isDeletingThis;
        cancelDel.addEventListener('click', () => {
          confirmingDeleteId = null;
          renderList();
        });

        const confirmDel = document.createElement('button');
        confirmDel.type = 'button';
        confirmDel.className = 'pet-fact-item__btn pet-fact-item__btn--danger-solid';
        confirmDel.textContent = isDeletingThis ? 'Удаляем...' : 'Точно удалить';
        confirmDel.disabled = isDeletingThis || isFallbackMode;
        confirmDel.addEventListener('click', () => {
          void handleDelete(item);
        });

        actions.append(cancelDel, confirmDel);
      } else {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'pet-fact-item__btn';
        editBtn.textContent = 'Изменить';
        editBtn.disabled = isSaving || Boolean(deletingId) || isFallbackMode;
        editBtn.addEventListener('click', () => startEdit(item));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'pet-fact-item__btn pet-fact-item__btn--danger';
        delBtn.textContent = 'Удалить';
        delBtn.disabled = isSaving || Boolean(deletingId) || isFallbackMode;
        delBtn.addEventListener('click', () => {
          confirmingDeleteId = item.id;
          renderList();
        });

        actions.append(editBtn, delBtn);
      }

      top.append(chip, actions);

      const titleEl = document.createElement('h4');
      titleEl.className = 'pet-fact-item__title';
      titleEl.textContent = item.title;

      const textEl = document.createElement('p');
      textEl.className = 'pet-fact-item__text';
      textEl.textContent = item.text;

      card.append(top, titleEl, textEl);
      fragment.appendChild(card);
    });

    listEl.appendChild(fragment);
  }

  function setBusy(busy: boolean): void {
    isSaving = busy;
    closeBtn.disabled = busy;
    titleInput.disabled = busy;
    textInput.disabled = busy;
    submitBtn.disabled = busy;
    cancelEditBtn.disabled = busy;
  }

  function open(defaultPetScope: AlbumId = 'goroh'): void {
    if (isOpen || !authService.isEditor()) return;
    isOpen = true;
    confirmingDeleteId = null;
    activeFilter = 'all';
    resetForm(defaultPetScope);
    renderFilterPills();
    renderList();

    modal.hidden = false;
    document.body.classList.add('is-modal-open');

    requestAnimationFrame(() => {
      modal.classList.add('is-open');
      titleInput.focus({ preventScroll: true });
    });
  }

  function close(): void {
    if (!isOpen || isSaving || deletingId) return;
    isOpen = false;
    confirmingDeleteId = null;
    modal.classList.remove('is-open');

    window.setTimeout(() => {
      if (!isOpen) {
        modal.hidden = true;
        resetForm(selectedScope);
        syncBodyModalState();
      }
    }, 260);
  }

  function setPetFacts(nextItems: readonly PetFact[], isFallback: boolean): void {
    items = [...nextItems];
    isFallbackMode = isFallback;
    if (isOpen) {
      renderList();
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving || deletingId) return;

    showFormError('');
    const title = titleInput.value.trim();
    const text = textInput.value.trim();

    if (title.length < 2) {
      showFormError('Напиши заголовок особенности (минимум 2 символа).');
      titleInput.focus();
      return;
    }
    if (text.length < 4) {
      showFormError('Напиши короткое описание особенности (минимум 4 символа).');
      textInput.focus();
      return;
    }

    const wasEditingId = editingId;
    setBusy(true);
    submitBtn.textContent = wasEditingId ? 'Обновляем...' : 'Сохраняем...';

    try {
      if (wasEditingId) {
        const updated = await updatePetFact(wasEditingId, {
          petScope: selectedScope,
          title,
          text,
        });
        items = items.map((entry) => (entry.id === updated.id ? updated : entry));
        isFallbackMode = false;
        options.onPetFactsChanged([...items]);
        spawnSparkles(submitBtn);
        options.onToast?.(`Особенность «${updated.title}» обновлена ✦`);
      } else {
        const created = await createPetFact({
          petScope: selectedScope,
          title,
          text,
        });
        items = isFallbackMode ? [created] : [created, ...items];
        isFallbackMode = false;
        options.onPetFactCreated?.(created);
        options.onPetFactsChanged([...items]);
        spawnSparkles(submitBtn);
        options.onToast?.(`Особенность «${created.title}» добавлена ✦`);
      }

      setBusy(false);
      resetForm(selectedScope);
      renderList();
    } catch (err) {
      setBusy(false);
      submitBtn.textContent = wasEditingId ? 'Обновить особенность' : 'Сохранить особенность';
      showFormError(err instanceof Error ? err.message : 'Не удалось сохранить особенность.');
    }
  });

  cancelEditBtn.addEventListener('click', () => {
    if (isSaving) return;
    resetForm(selectedScope);
    renderList();
  });

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      close();
    }
  });

  authService.subscribe((state) => {
    if (state.role !== 'editor' && isOpen) {
      close();
    }
  });

  renderScopePills();
  renderFilterPills();

  return { open, close, setPetFacts };
}
