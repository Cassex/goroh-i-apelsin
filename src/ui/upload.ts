import { ALBUMS } from '../data/albums';
import { generatePhotoField, type AiCaptionField } from '../services/ai';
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
  const modalIds = ['lightbox', 'authModal', 'uploadModal', 'petFactModal'];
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

  const titleInput = requireElement<HTMLInputElement>('uploadTitleInput');
  const titleGenBtn = requireElement<HTMLButtonElement>('uploadTitleGenBtn');
  const captionInput = requireElement<HTMLTextAreaElement>('uploadCaptionInput');
  const captionGenBtn = requireElement<HTMLButtonElement>('uploadCaptionGenBtn');

  const errorEl = requireElement<HTMLParagraphElement>('uploadError');
  const cancelBtn = requireElement<HTMLButtonElement>('uploadCancelBtn');
  const submitBtn = requireElement<HTMLButtonElement>('uploadSubmitBtn');

  let isOpen = false;
  let isPreparing = false;
  let isGeneratingTitle = false;
  let isGeneratingCaption = false;
  let isUploading = false;

  let selectedAlbum: AlbumId = ALBUMS[0].id;
  let preparedImage: PreparedImage | null = null;
  let previewObjectUrl: string | null = null;
  let prepareVersion = 0;

  let titleGenVersion = 0;
  let captionGenVersion = 0;
  let titleAbortController: AbortController | null = null;
  let captionAbortController: AbortController | null = null;

  function revokePreviewUrl(): void {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  }

  function abortFieldGeneration(field: AiCaptionField | 'all'): void {
    if (field === 'title' || field === 'all') {
      titleGenVersion += 1;
      titleAbortController?.abort();
      titleAbortController = null;
      isGeneratingTitle = false;
    }
    if (field === 'caption' || field === 'all') {
      captionGenVersion += 1;
      captionAbortController?.abort();
      captionAbortController = null;
      isGeneratingCaption = false;
    }
  }

  function syncFormControls(): void {
    const canGenerate = Boolean(preparedImage) && !isPreparing && !isUploading;
    const isAnyGenerating = isGeneratingTitle || isGeneratingCaption;

    closeBtn.disabled = isUploading;
    cancelBtn.disabled = isUploading;
    changeFileBtn.disabled = isUploading;

    titleInput.disabled = isUploading || isGeneratingTitle;
    titleInput.classList.toggle('is-generating', isGeneratingTitle);
    titleGenBtn.disabled = !canGenerate || isGeneratingTitle;
    titleGenBtn.classList.toggle('is-loading', isGeneratingTitle);
    titleGenBtn.title = !preparedImage
      ? 'Сначала выбери фото'
      : isGeneratingTitle
        ? 'Генерируем название...'
        : 'Сгенерировать название с помощью ИИ';

    captionInput.disabled = isUploading || isGeneratingCaption;
    captionInput.classList.toggle('is-generating', isGeneratingCaption);
    captionGenBtn.disabled = !canGenerate || isGeneratingCaption;
    captionGenBtn.classList.toggle('is-loading', isGeneratingCaption);
    captionGenBtn.title = !preparedImage
      ? 'Сначала выбери фото'
      : isGeneratingCaption
        ? 'Генерируем описание...'
        : 'Сгенерировать описание с помощью ИИ';

    albumPillsWrap.querySelectorAll<HTMLButtonElement>('.upload-album-pill').forEach((pill) => {
      pill.disabled = isUploading;
    });

    if (isUploading) {
      submitBtn.textContent = 'Загружаем фото...';
      submitBtn.disabled = true;
    } else if (isPreparing) {
      submitBtn.textContent = 'Оптимизируем фото...';
      submitBtn.disabled = true;
    } else if (isAnyGenerating) {
      submitBtn.textContent = 'ИИ придумывает текст...';
      submitBtn.disabled = true;
    } else {
      submitBtn.textContent = 'Добавить в альбом';
      const hasValidTitle = Boolean(titleInput.value.trim());
      submitBtn.disabled = !preparedImage || !hasValidTitle;
    }
  }

  async function handleGenerateField(field: AiCaptionField): Promise<void> {
    if (!preparedImage || isPreparing || isUploading) return;
    if (field === 'title' && isGeneratingTitle) return;
    if (field === 'caption' && isGeneratingCaption) return;

    abortFieldGeneration(field);
    const controller = new AbortController();
    let requestVersion = 0;

    if (field === 'title') {
      titleAbortController = controller;
      requestVersion = titleGenVersion;
      isGeneratingTitle = true;
    } else {
      captionAbortController = controller;
      requestVersion = captionGenVersion;
      isGeneratingCaption = true;
    }

    errorEl.textContent = '';
    syncFormControls();

    try {
      const generatedText = await generatePhotoField({
        field,
        blob: preparedImage.blob,
        album: selectedAlbum,
        currentTitle: field === 'caption' ? titleInput.value.trim() : undefined,
        signal: controller.signal,
      });

      if (field === 'title') {
        if (requestVersion !== titleGenVersion) return;
        titleInput.value = generatedText;
        isGeneratingTitle = false;
        titleAbortController = null;
        syncFormControls();
        spawnSparkles(titleGenBtn);
      } else {
        if (requestVersion !== captionGenVersion) return;
        captionInput.value = generatedText;
        isGeneratingCaption = false;
        captionAbortController = null;
        syncFormControls();
        spawnSparkles(captionGenBtn);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;

      if (field === 'title') {
        if (requestVersion !== titleGenVersion) return;
        isGeneratingTitle = false;
        titleAbortController = null;
      } else {
        if (requestVersion !== captionGenVersion) return;
        isGeneratingCaption = false;
        captionAbortController = null;
      }

      errorEl.textContent =
        err instanceof Error
          ? err.message
          : 'Не удалось сгенерировать текст. Попробуй ещё раз или введи вручную.';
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
    abortFieldGeneration('all');
    preparedImage = null;
    isPreparing = false;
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
    abortFieldGeneration('all');
    errorEl.textContent = '';
    preparedImage = null;
    isPreparing = true;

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
    abortFieldGeneration('all');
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

  // Выбор файла и Drag & Drop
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

  // Кнопки-иконки «Сгенерировать» рядом с каждым полем
  titleGenBtn.addEventListener('click', () => {
    void handleGenerateField('title');
  });

  captionGenBtn.addEventListener('click', () => {
    void handleGenerateField('caption');
  });

  titleInput.addEventListener('input', () => {
    errorEl.textContent = '';
    syncFormControls();
  });

  // Закрытие окна
  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen && !isUploading) {
      event.preventDefault();
      close();
    }
  });

  // Отправка формы
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isUploading || isPreparing || isGeneratingTitle || isGeneratingCaption) return;

    errorEl.textContent = '';

    if (!preparedImage) {
      errorEl.textContent = 'Сначала выбери фотографию с устройства.';
      dropzone.focus();
      return;
    }

    const title = titleInput.value.trim();
    if (!title) {
      errorEl.textContent = 'Введи название фото или нажми ✦, чтобы сгенерировать его с ИИ.';
      titleInput.focus();
      return;
    }

    isUploading = true;
    syncFormControls();

    try {
      const createdPhoto = await uploadPhoto({
        album: selectedAlbum,
        title,
        caption: captionInput.value.trim(),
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
