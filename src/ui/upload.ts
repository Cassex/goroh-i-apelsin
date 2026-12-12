import { ALBUMS } from '../data/albums';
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
  const titleInput = requireElement<HTMLInputElement>('uploadTitleInput');
  const captionInput = requireElement<HTMLTextAreaElement>('uploadCaptionInput');
  const errorEl = requireElement<HTMLParagraphElement>('uploadError');
  const cancelBtn = requireElement<HTMLButtonElement>('uploadCancelBtn');
  const submitBtn = requireElement<HTMLButtonElement>('uploadSubmitBtn');

  let isOpen = false;
  let isPreparing = false;
  let isUploading = false;
  let selectedAlbum: AlbumId = ALBUMS[0].id;
  let preparedImage: PreparedImage | null = null;
  let previewObjectUrl: string | null = null;
  let prepareVersion = 0;

  function revokePreviewUrl(): void {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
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
        if (isUploading) return;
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

  function syncFormControls(): void {
    const busy = isPreparing || isUploading;
    closeBtn.disabled = isUploading;
    cancelBtn.disabled = isUploading;
    changeFileBtn.disabled = isUploading;
    titleInput.disabled = isUploading;
    captionInput.disabled = isUploading;
    albumPillsWrap.querySelectorAll<HTMLButtonElement>('.upload-album-pill').forEach((pill) => {
      pill.disabled = isUploading;
    });

    if (isUploading) {
      submitBtn.textContent = 'Загружаем фото...';
      submitBtn.disabled = true;
    } else if (isPreparing) {
      submitBtn.textContent = 'Оптимизируем фото...';
      submitBtn.disabled = true;
    } else {
      submitBtn.textContent = 'Добавить в альбом';
      submitBtn.disabled = !preparedImage || busy;
    }
  }

  function resetFileSelection(): void {
    prepareVersion += 1;
    preparedImage = null;
    isPreparing = false;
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
    titleInput.value = '';
    captionInput.value = '';
    setSelectedAlbum(defaultAlbum);
    resetFileSelection();
  }

  async function handleFileSelected(file: File): Promise<void> {
    const currentVersion = ++prepareVersion;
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

      if (!titleInput.value.trim()) {
        titleInput.focus({ preventScroll: true });
      }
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
    if (isUploading || isPreparing) return;

    errorEl.textContent = '';

    if (!preparedImage) {
      errorEl.textContent = 'Сначала выбери фотографию с устройства.';
      dropzone.focus();
      return;
    }

    const title = titleInput.value.trim();
    if (!title) {
      errorEl.textContent = 'Придумай короткий заголовок для фото.';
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
