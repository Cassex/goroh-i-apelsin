import { ALBUMS } from '../data/albums';
import { generatePhotoCaption } from '../services/ai';
import { uploadPhoto } from '../services/photos';
import { spawnSparkles } from '../animations/flip';
import {
  formatFileSize,
  preparePhotoForUpload,
  type PreparedImage,
} from '../utils/image';
import type { AlbumId, PhotoItem } from '../types/album';

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

function syncBodyModalState(): void {
  const modalIds = ['lightbox', 'authModal', 'uploadModal'];
  const anyOpen = modalIds.some((id) => {
    const el = document.getElementById(id);
    return Boolean(el && !el.hidden);
  });
  document.body.classList.toggle('is-modal-open', anyOpen);
}

export interface UploadUIController {
  open(defaultAlbum: AlbumId, initialFile?: File): void;
  close(): void;
}

interface UploadUIOptions {
  onPhotoUploaded: (photo: PhotoItem) => void;
}

export function initUploadUI(options: UploadUIOptions): UploadUIController {
  const modal = requireElement<HTMLDivElement>('uploadModal');
  const backdrop = requireElement<HTMLDivElement>('uploadModalBackdrop');
  const closeBtn = requireElement<HTMLButtonElement>('uploadModalClose');
  const form = requireElement<HTMLFormElement>('uploadForm');

  const fileInput = requireElement<HTMLInputElement>('uploadFileInput');
  const dropzone = requireElement<HTMLButtonElement>('uploadDropzone');
  const previewWrap = requireElement<HTMLDivElement>('uploadPreview');
  const previewImg = requireElement<HTMLImageElement>('uploadPreviewImg');
  const previewMeta = requireElement<HTMLSpanElement>('uploadPreviewMeta');
  const changeFileBtn = requireElement<HTMLButtonElement>('uploadChangeFileBtn');

  const albumPillsWrap = requireElement<HTMLDivElement>('uploadAlbumPills');

  const aiSection = requireElement<HTMLDivElement>('uploadAiSection');
  const aiStatus = requireElement<HTMLSpanElement>('uploadAiStatus');
  const regenerateBtn = requireElement<HTMLButtonElement>('uploadRegenerateBtn');

  const titleSkeleton = requireElement<HTMLDivElement>('uploadTitleSkeleton');
  const titleViewRow = requireElement<HTMLDivElement>('uploadTitleViewRow');
  const titleTextEl = requireElement<HTMLParagraphElement>('uploadTitleText');
  const titleEditBtn = requireElement<HTMLButtonElement>('uploadTitleEditBtn');
  const titleEditRow = requireElement<HTMLDivElement>('uploadTitleEditRow');
  const titleInput = requireElement<HTMLInputElement>('uploadTitleInput');
  const titleDoneBtn = requireElement<HTMLButtonElement>('uploadTitleDoneBtn');

  const captionSkeleton = requireElement<HTMLDivElement>('uploadCaptionSkeleton');
  const captionViewRow = requireElement<HTMLDivElement>('uploadCaptionViewRow');
  const captionTextEl = requireElement<HTMLParagraphElement>('uploadCaptionText');
  const captionEditBtn = requireElement<HTMLButtonElement>('uploadCaptionEditBtn');
  const captionEditRow = requireElement<HTMLDivElement>('uploadCaptionEditRow');
  const captionInput = requireElement<HTMLTextAreaElement>('uploadCaptionInput');
  const captionDoneBtn = requireElement<HTMLButtonElement>('uploadCaptionDoneBtn');

  const errorEl = requireElement<HTMLParagraphElement>('uploadError');
  const cancelBtn = requireElement<HTMLButtonElement>('uploadCancelBtn');
  const submitBtn = requireElement<HTMLButtonElement>('uploadSubmitBtn');

  let isOpen = false;
  let isPreparing = false;
  let isGenerating = false;
  let aiFailed = false;
  let isUploading = false;
  let isEditingTitle = false;
  let isEditingCaption = false;
  let hasManualEdit = false;

  let selectedAlbum: AlbumId = ALBUMS[0].id;
  let titleValue = '';
  let captionValue = '';

  let preparedImage: PreparedImage | null = null;
  let previewObjectUrl: string | null = null;
  let prepareVersion = 0;
  let aiVersion = 0;
  let aiAbortController: AbortController | null = null;

  function revokePreviewUrl(): void {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  }

  function abortAiRequest(): void {
    aiVersion += 1;
    if (aiAbortController) {
      aiAbortController.abort();
      aiAbortController = null;
    }
    isGenerating = false;
  }

  function renderTextFields(): void {
    const hasPhotoContext = Boolean(preparedImage) || isPreparing;
    aiSection.hidden = !hasPhotoContext;

    if (!hasPhotoContext) return;

    const showLoading = isPreparing || isGenerating;
    aiStatus.textContent = isPreparing
      ? '✦ Подготавливаем снимок...'
      : isGenerating
        ? '✦ ИИ придумывает название и описание...'
        : aiFailed
          ? '✦ ИИ не ответил — повтори или введи вручную'
          : '✦ Сгенерировано ИИ';
    aiStatus.classList.toggle('is-loading', showLoading);
    regenerateBtn.classList.toggle('is-spinning', isGenerating);

    // Название
    titleSkeleton.hidden = !showLoading;
    titleViewRow.hidden = showLoading || isEditingTitle;
    titleEditRow.hidden = showLoading || !isEditingTitle;

    if (titleValue) {
      titleTextEl.textContent = titleValue;
      titleTextEl.classList.remove('is-placeholder');
    } else {
      titleTextEl.textContent = 'Нажми карандаш, чтобы добавить название';
      titleTextEl.classList.add('is-placeholder');
    }

    // Описание
    captionSkeleton.hidden = !showLoading;
    captionViewRow.hidden = showLoading || isEditingCaption;
    captionEditRow.hidden = showLoading || !isEditingCaption;

    if (captionValue) {
      captionTextEl.textContent = captionValue;
      captionTextEl.classList.remove('is-placeholder');
    } else {
      captionTextEl.textContent = 'Без описания — нажми карандаш, чтобы дописать';
      captionTextEl.classList.add('is-placeholder');
    }
  }

  function syncFormControls(): void {
    closeBtn.disabled = isUploading;
    cancelBtn.disabled = isUploading;
    changeFileBtn.disabled = isUploading;
    regenerateBtn.disabled = !preparedImage || isPreparing || isGenerating || isUploading;
    titleEditBtn.disabled = isUploading || isGenerating;
    captionEditBtn.disabled = isUploading || isGenerating;
    titleInput.disabled = isUploading;
    captionInput.disabled = isUploading;
    titleDoneBtn.disabled = isUploading;
    captionDoneBtn.disabled = isUploading;

    albumPillsWrap.querySelectorAll<HTMLButtonElement>('.upload-album-pill').forEach((pill) => {
      pill.disabled = isUploading;
    });

    renderTextFields();

    if (isUploading) {
      submitBtn.textContent = 'Загружаем фото...';
      submitBtn.disabled = true;
    } else if (isPreparing) {
      submitBtn.textContent = 'Оптимизируем фото...';
      submitBtn.disabled = true;
    } else if (isGenerating) {
      submitBtn.textContent = 'ИИ придумывает подпись...';
      submitBtn.disabled = true;
    } else {
      submitBtn.textContent = 'Добавить в альбом';
      const hasValidTitle = Boolean((isEditingTitle ? titleInput.value : titleValue).trim());
      submitBtn.disabled = !preparedImage || !hasValidTitle;
    }
  }

  function startTitleEdit(): void {
    if (isUploading || isGenerating) return;
    isEditingTitle = true;
    titleInput.value = titleValue;
    syncFormControls();
    titleInput.focus();
    titleInput.select();
  }

  function commitTitleEdit(markManual = true): void {
    if (!isEditingTitle) return;
    const nextValue = titleInput.value.trim();
    if (nextValue !== titleValue && markManual) {
      hasManualEdit = true;
    }
    titleValue = nextValue;
    isEditingTitle = false;
    errorEl.textContent = '';
    syncFormControls();
  }

  function cancelTitleEdit(): void {
    if (!isEditingTitle) return;
    isEditingTitle = false;
    titleInput.value = titleValue;
    syncFormControls();
  }

  function startCaptionEdit(): void {
    if (isUploading || isGenerating) return;
    isEditingCaption = true;
    captionInput.value = captionValue;
    syncFormControls();
    captionInput.focus();
    captionInput.setSelectionRange(captionInput.value.length, captionInput.value.length);
  }

  function commitCaptionEdit(markManual = true): void {
    if (!isEditingCaption) return;
    const nextValue = captionInput.value.trim();
    if (nextValue !== captionValue && markManual) {
      hasManualEdit = true;
    }
    captionValue = nextValue;
    isEditingCaption = false;
    syncFormControls();
  }

  function cancelCaptionEdit(): void {
    if (!isEditingCaption) return;
    isEditingCaption = false;
    captionInput.value = captionValue;
    syncFormControls();
  }

  async function runAiGeneration(albumId: AlbumId): Promise<void> {
    if (!preparedImage) return;

    abortAiRequest();
    const currentAiVersion = aiVersion;
    const controller = new AbortController();
    aiAbortController = controller;

    isGenerating = true;
    aiFailed = false;
    isEditingTitle = false;
    isEditingCaption = false;
    errorEl.textContent = '';
    syncFormControls();

    try {
      const generated = await generatePhotoCaption({
        blob: preparedImage.blob,
        album: albumId,
        signal: controller.signal,
      });

      if (currentAiVersion !== aiVersion) return;

      titleValue = generated.title;
      captionValue = generated.caption;
      titleInput.value = titleValue;
      captionInput.value = captionValue;
      hasManualEdit = false;
      isGenerating = false;
      aiFailed = false;
      aiAbortController = null;
      syncFormControls();
      spawnSparkles(aiStatus);
    } catch (err) {
      if (currentAiVersion !== aiVersion) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;

      isGenerating = false;
      aiFailed = true;
      aiAbortController = null;
      errorEl.textContent =
        err instanceof Error
          ? err.message
          : 'Не удалось сгенерировать подпись. Нажми карандаш, чтобы ввести вручную.';
      syncFormControls();
    }
  }

  function renderAlbumPills(): void {
    albumPillsWrap.innerHTML = '';
    ALBUMS.forEach((album) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upload-album-pill';
      btn.dataset.album = album.id;
      btn.textContent = album.name;
      btn.setAttribute('aria-pressed', album.id === selectedAlbum ? 'true' : 'false');
      if (album.id === selectedAlbum) {
        btn.classList.add('is-active');
      }

      btn.addEventListener('click', () => {
        if (isUploading || album.id === selectedAlbum) return;
        setSelectedAlbum(album.id);
        if (preparedImage && !hasManualEdit) {
          void runAiGeneration(album.id);
        }
      });

      albumPillsWrap.appendChild(btn);
    });
  }

  function setSelectedAlbum(albumId: AlbumId): void {
    selectedAlbum = albumId;
    albumPillsWrap.querySelectorAll<HTMLButtonElement>('.upload-album-pill').forEach((pill) => {
      const isActive = pill.dataset.album === albumId;
      pill.classList.toggle('is-active', isActive);
      pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function resetFileSelection(): void {
    prepareVersion += 1;
    abortAiRequest();
    preparedImage = null;
    isPreparing = false;
    aiFailed = false;
    isEditingTitle = false;
    isEditingCaption = false;
    hasManualEdit = false;
    titleValue = '';
    captionValue = '';
    titleInput.value = '';
    captionInput.value = '';
    revokePreviewUrl();
    previewImg.removeAttribute('src');
    previewMeta.textContent = '';
    fileInput.value = '';
    previewWrap.hidden = true;
    dropzone.hidden = false;
    syncFormControls();
  }

  function resetForm(defaultAlbum: AlbumId): void {
    errorEl.textContent = '';
    setSelectedAlbum(defaultAlbum);
    resetFileSelection();
  }

  async function handleFileSelected(file: File): Promise<void> {
    const currentVersion = ++prepareVersion;
    abortAiRequest();
    errorEl.textContent = '';
    preparedImage = null;
    isPreparing = true;
    isEditingTitle = false;
    isEditingCaption = false;
    hasManualEdit = false;
    titleValue = '';
    captionValue = '';
    titleInput.value = '';
    captionInput.value = '';

    revokePreviewUrl();
    previewObjectUrl = URL.createObjectURL(file);
    previewImg.src = previewObjectUrl;
    previewMeta.textContent = 'Сжимаем фото...';
    dropzone.hidden = true;
    previewWrap.hidden = false;
    syncFormControls();

    try {
      const prepared = await preparePhotoForUpload(file);
      if (currentVersion !== prepareVersion) return;

      preparedImage = prepared;
      isPreparing = false;
      previewMeta.textContent = `${prepared.width}×${prepared.height} · ${formatFileSize(
        prepared.originalSize
      )} → ${formatFileSize(prepared.compressedSize)}`;
      syncFormControls();

      void runAiGeneration(selectedAlbum);
    } catch (err) {
      if (currentVersion !== prepareVersion) return;
      resetFileSelection();
      errorEl.textContent =
        err instanceof Error ? err.message : 'Не удалось обработать фотографию.';
    }
  }

  function open(defaultAlbum: AlbumId, initialFile?: File): void {
    if (isOpen) return;
    isOpen = true;
    resetForm(defaultAlbum);

    modal.hidden = false;
    document.body.classList.add('is-modal-open');

    requestAnimationFrame(() => {
      modal.classList.add('is-open');
      if (initialFile) {
        void handleFileSelected(initialFile);
      } else {
        dropzone.focus({ preventScroll: true });
      }
    });
  }

  function close(): void {
    if (!isOpen || isUploading) return;
    isOpen = false;
    abortAiRequest();
    modal.classList.remove('is-open');

    window.setTimeout(() => {
      if (!isOpen) {
        modal.hidden = true;
        resetFileSelection();
        syncBodyModalState();
      }
    }, 260);
  }

  function openFileDialog(): void {
    if (isUploading) return;
    fileInput.value = '';
    fileInput.click();
  }

  // Обработчики выбора файла и Drag & Drop
  dropzone.addEventListener('click', openFileDialog);
  changeFileBtn.addEventListener('click', openFileDialog);

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  });

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-drag-over');
  });

  dropzone.addEventListener('dragleave', (event) => {
    if (!dropzone.contains(event.relatedTarget as Node | null)) {
      dropzone.classList.remove('is-drag-over');
    }
  });

  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-drag-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  });

  // Редактирование и перегенерация текста от ИИ
  regenerateBtn.addEventListener('click', () => {
    if (!preparedImage || isGenerating || isUploading) return;
    hasManualEdit = false;
    void runAiGeneration(selectedAlbum);
  });

  titleEditBtn.addEventListener('click', startTitleEdit);
  titleDoneBtn.addEventListener('click', () => commitTitleEdit(true));

  titleInput.addEventListener('input', () => {
    if (!isUploading) {
      const hasValidTitle = Boolean(titleInput.value.trim());
      submitBtn.disabled = !preparedImage || !hasValidTitle;
    }
  });

  titleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitTitleEdit(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelTitleEdit();
    }
  });

  titleInput.addEventListener('blur', (event) => {
    if (event.relatedTarget === titleDoneBtn || event.relatedTarget === submitBtn) return;
    commitTitleEdit(true);
  });

  captionEditBtn.addEventListener('click', startCaptionEdit);
  captionDoneBtn.addEventListener('click', () => commitCaptionEdit(true));

  captionInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commitCaptionEdit(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelCaptionEdit();
    }
  });

  captionInput.addEventListener('blur', (event) => {
    if (event.relatedTarget === captionDoneBtn || event.relatedTarget === submitBtn) return;
    commitCaptionEdit(true);
  });

  // Закрытие окна
  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen && !isUploading) {
      if (isEditingTitle) {
        event.preventDefault();
        cancelTitleEdit();
        return;
      }
      if (isEditingCaption) {
        event.preventDefault();
        cancelCaptionEdit();
        return;
      }
      event.preventDefault();
      close();
    }
  });

  // Отправка формы
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isUploading || isPreparing || isGenerating) return;

    commitTitleEdit(true);
    commitCaptionEdit(true);
    errorEl.textContent = '';

    if (!preparedImage) {
      errorEl.textContent = 'Сначала выбери фотографию с устройства.';
      dropzone.focus();
      return;
    }

    const title = titleValue.trim();
    if (!title) {
      errorEl.textContent = 'Нажми на иконку карандаша, чтобы указать название фото.';
      startTitleEdit();
      return;
    }

    isUploading = true;
    syncFormControls();

    try {
      const createdPhoto = await uploadPhoto({
        album: selectedAlbum,
        title,
        caption: captionValue.trim(),
        prepared: preparedImage,
      });

      spawnSparkles(submitBtn);
      isUploading = false;
      close();
      options.onPhotoUploaded(createdPhoto);
    } catch (err) {
      isUploading = false;
      syncFormControls();
      errorEl.textContent =
        err instanceof Error ? err.message : 'Не удалось загрузить фото. Попробуй ещё раз.';
    }
  });

  renderAlbumPills();
  syncFormControls();

  return { open, close };
}
