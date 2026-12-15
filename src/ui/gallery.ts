import { ALBUMS } from '../data/albums';
import { authService } from '../services/auth';
import { fetchAllPhotos } from '../services/photos';
import {
  animateAlbumEnter,
  animateAlbumExit,
  spawnSparkles,
} from '../animations/flip';
import { PAW_STICKER_SVG } from './icons';
import type { Album, AlbumId, PhotoItem } from '../types/album';

export interface GalleryController {
  getActiveAlbumId(): AlbumId;
  getCurrentPhotos(): PhotoItem[];
  findCardByPhotoId(photoId: string): HTMLButtonElement | null;
  appendUploadedPhoto(photo: PhotoItem): void;
  movePhoto(updatedPhoto: PhotoItem): void;
  removePhoto(photoId: string): void;
  refreshPhotos(): Promise<void>;
}

interface GalleryOptions {
  onOpenPhoto: (photos: PhotoItem[], index: number, cardEl: HTMLButtonElement) => void;
  onRequestAddPhoto: (albumId: AlbumId, initialFile?: File) => void;
}

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function initGallery(options: GalleryOptions): GalleryController {
  const switcher = requireElement<HTMLDivElement>('albumSwitcher');
  const glider = requireElement<HTMLDivElement>('albumGlider');
  const banner = requireElement<HTMLElement>('albumBanner');
  const albumBadge = requireElement<HTMLDivElement>('albumBadge');
  const albumTitle = requireElement<HTMLHeadingElement>('albumTitle');
  const albumDesc = requireElement<HTMLParagraphElement>('albumDesc');
  const albumCounter = requireElement<HTMLDivElement>('albumCounter');
  const grid = requireElement<HTMLDivElement>('galleryGrid');

  let activeAlbumId: AlbumId = ALBUMS[0].id;
  let isSwitching = false;
  let hasLoaded = false;
  let isEditor = authService.isEditor();
  let allPhotos: PhotoItem[] = [];
  let currentPhotos: PhotoItem[] = [];

  function getPhotosForAlbum(albumId: AlbumId): PhotoItem[] {
    return allPhotos.filter((photo) => photo.album === albumId);
  }

  function updateGlider(): void {
    const activeTab = switcher.querySelector<HTMLButtonElement>('.album-tab.is-active');
    if (!activeTab) return;

    const switcherRect = switcher.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();

    const offsetLeft = tabRect.left - switcherRect.left - 7;
    const offsetTop = tabRect.top - switcherRect.top - 7;

    glider.style.width = `${tabRect.width}px`;
    glider.style.height = `${tabRect.height}px`;
    glider.style.transform = `translate3d(${offsetLeft}px, ${offsetTop}px, 0)`;
  }

  function updateTabCounts(): void {
    ALBUMS.forEach((album) => {
      const countEl = switcher.querySelector<HTMLSpanElement>(
        `.album-tab[data-album="${album.id}"] .album-tab__count`
      );
      if (countEl) {
        countEl.textContent = String(getPhotosForAlbum(album.id).length);
      }
    });
    requestAnimationFrame(updateGlider);
  }

  function updateBanner(album: Album, countLabel: string, animate: boolean): void {
    document.body.classList.remove('theme-goroh', 'theme-apelsin', 'theme-both');
    document.body.classList.add(album.themeClass);

    albumBadge.textContent = `✦ ${album.badge}`;
    albumTitle.textContent = `Альбом «${album.name}»`;
    albumDesc.textContent = album.subtitle;
    albumCounter.textContent = countLabel;

    if (animate) {
      banner.classList.remove('is-updating');
      void banner.offsetWidth;
      banner.classList.add('is-updating');
    }
  }

  function renderLoadingSkeletons(): void {
    const album = ALBUMS.find((item) => item.id === activeAlbumId) ?? ALBUMS[0];
    updateBanner(album, 'Загрузка...', false);

    grid.innerHTML = '';
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 6; i++) {
      const skeleton = document.createElement('div');
      skeleton.className = 'photo-card photo-card--skeleton';
      skeleton.setAttribute('aria-hidden', 'true');
      skeleton.innerHTML = `
        <div class="photo-card__frame skeleton-shimmer"></div>
        <div class="photo-card__body">
          <div class="skeleton-line skeleton-line--chip skeleton-shimmer"></div>
          <div class="skeleton-line skeleton-line--title skeleton-shimmer"></div>
          <div class="skeleton-line skeleton-line--text skeleton-shimmer"></div>
        </div>
      `;
      fragment.appendChild(skeleton);
    }
    grid.appendChild(fragment);
  }

  function renderErrorState(message: string): void {
    grid.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'gallery-state';
    box.innerHTML = `
      <p class="gallery-state__title">Упс, котики временно спрятались</p>
      <p class="gallery-state__desc">${escapeHtml(message)}</p>
      <button type="button" class="gallery-state__retry">Попробовать снова</button>
    `;
    const retryBtn = box.querySelector<HTMLButtonElement>('.gallery-state__retry');
    retryBtn?.addEventListener('click', () => {
      void loadPhotos(true);
    });
    grid.appendChild(box);
  }

  function createPhotoCard(photo: PhotoItem): HTMLButtonElement {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'photo-card';
    card.dataset.photoId = photo.id;
    card.setAttribute('aria-label', `${photo.pet}: ${photo.title}. Открыть фото`);

    const safeSrc = escapeHtml(photo.src);
    const safePet = escapeHtml(photo.pet);
    const safeTitle = escapeHtml(photo.title);
    const safeCaption = escapeHtml(photo.caption);
    const captionMarkup = photo.caption
      ? `<p class="photo-card__caption">${safeCaption}</p>`
      : '';

    card.innerHTML = `
      <div class="photo-card__frame">
        <img
          class="photo-card__img"
          src="${safeSrc}"
          alt="${safePet} — ${safeTitle}"
          loading="lazy"
          decoding="async"
        />
        <span class="photo-card__sticker">${PAW_STICKER_SVG}</span>
      </div>
      <div class="photo-card__body">
        <div class="photo-card__top">
          <span class="pet-chip pet-chip--${photo.album}">${safePet}</span>
          <span class="photo-card__open-hint">Открыть ✦</span>
        </div>
        <h3 class="photo-card__title">${safeTitle}</h3>
        ${captionMarkup}
      </div>
    `;

    card.addEventListener('click', () => {
      const currentIndex = currentPhotos.findIndex((item) => item.id === photo.id);
      if (currentIndex >= 0) {
        options.onOpenPhoto(currentPhotos, currentIndex, card);
      }
    });

    return card;
  }

  function createAddPhotoCard(): HTMLButtonElement {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'photo-card photo-card--add';
    card.id = 'galleryAddPhotoCard';
    card.setAttribute('aria-label', 'Добавить новую фотографию с устройства');

    card.innerHTML = `
      <span class="photo-card-add__plus" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round">
          <path d="M24 10v28M10 24h28" />
        </svg>
      </span>
      <span class="photo-card-add__title">Добавить фото</span>
      <span class="photo-card-add__hint">Нажми или перетащи файл с устройства</span>
    `;

    card.addEventListener('click', () => {
      spawnSparkles(card);
      options.onRequestAddPhoto(activeAlbumId);
    });

    card.addEventListener('dragover', (event) => {
      event.preventDefault();
      card.classList.add('is-drag-over');
    });

    card.addEventListener('dragleave', (event) => {
      if (!card.contains(event.relatedTarget as Node | null)) {
        card.classList.remove('is-drag-over');
      }
    });

    card.addEventListener('drop', (event) => {
      event.preventDefault();
      card.classList.remove('is-drag-over');
      const file = event.dataTransfer?.files?.[0];
      if (file) {
        spawnSparkles(card);
        options.onRequestAddPhoto(activeAlbumId, file);
      }
    });

    return card;
  }

  function syncAddCardInGrid(): void {
    if (!hasLoaded) return;

    const existingAddCard = grid.querySelector<HTMLButtonElement>('.photo-card--add');
    const existingEmptyState = grid.querySelector<HTMLDivElement>('.gallery-state');

    if (isEditor) {
      if (existingEmptyState && currentPhotos.length === 0) {
        existingEmptyState.remove();
      }
      if (!existingAddCard) {
        const addCard = createAddPhotoCard();
        grid.appendChild(addCard);
        animateAlbumEnter([addCard], 0);
      }
    } else {
      existingAddCard?.remove();
      if (currentPhotos.length === 0 && !grid.querySelector('.gallery-state')) {
        const empty = document.createElement('div');
        empty.className = 'gallery-state';
        empty.innerHTML = `
          <p class="gallery-state__title">В этом альбоме пока пусто</p>
          <p class="gallery-state__desc">Скоро здесь появятся новые фото котиков!</p>
        `;
        grid.appendChild(empty);
      }
    }
  }

  function renderAlbum(albumId: AlbumId, direction: number): void {
    const album = ALBUMS.find((item) => item.id === albumId) ?? ALBUMS[0];
    currentPhotos = getPhotosForAlbum(album.id);

    updateBanner(album, `${currentPhotos.length} фото`, direction !== 0);

    grid.innerHTML = '';
    if (currentPhotos.length === 0 && !isEditor) {
      const empty = document.createElement('div');
      empty.className = 'gallery-state';
      empty.innerHTML = `
        <p class="gallery-state__title">В этом альбоме пока пусто</p>
        <p class="gallery-state__desc">Скоро здесь появятся новые фото котиков!</p>
      `;
      grid.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    currentPhotos.forEach((photo) => {
      fragment.appendChild(createPhotoCard(photo));
    });

    if (isEditor) {
      fragment.appendChild(createAddPhotoCard());
    }

    grid.appendChild(fragment);

    const cards = grid.querySelectorAll<HTMLElement>('.photo-card');
    animateAlbumEnter(cards, direction);
  }

  async function switchAlbum(
    nextAlbumId: AlbumId,
    clickedBtn?: HTMLButtonElement | null
  ): Promise<void> {
    if (nextAlbumId === activeAlbumId || isSwitching) return;
    isSwitching = true;

    const prevIndex = ALBUMS.findIndex((a) => a.id === activeAlbumId);
    const nextIndex = ALBUMS.findIndex((a) => a.id === nextAlbumId);
    const direction = nextIndex >= prevIndex ? 1 : -1;

    activeAlbumId = nextAlbumId;

    switcher.querySelectorAll<HTMLButtonElement>('.album-tab').forEach((tab) => {
      const isActive = tab.dataset.album === nextAlbumId;
      tab.classList.toggle('is-active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    updateGlider();
    if (clickedBtn) {
      spawnSparkles(clickedBtn);
    }

    const currentCards = grid.querySelectorAll<HTMLElement>('.photo-card');
    await animateAlbumExit(currentCards, direction);

    renderAlbum(nextAlbumId, direction);
    isSwitching = false;
  }

  function appendUploadedPhoto(photo: PhotoItem): void {
    allPhotos = [...allPhotos, photo];
    updateTabCounts();

    if (photo.album !== activeAlbumId) {
      const targetTab = switcher.querySelector<HTMLButtonElement>(
        `.album-tab[data-album="${photo.album}"]`
      );
      void switchAlbum(photo.album, targetTab).then(() => {
        const addedCard = grid.querySelector<HTMLButtonElement>(
          `.photo-card[data-photo-id="${photo.id}"]`
        );
        addedCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }

    const album = ALBUMS.find((item) => item.id === activeAlbumId) ?? ALBUMS[0];
    currentPhotos = getPhotosForAlbum(activeAlbumId);
    updateBanner(album, `${currentPhotos.length} фото`, true);

    grid.querySelector('.gallery-state')?.remove();

    const newCard = createPhotoCard(photo);
    const addCard = grid.querySelector<HTMLButtonElement>('.photo-card--add');

    if (addCard) {
      grid.insertBefore(newCard, addCard);
    } else {
      grid.appendChild(newCard);
    }

    animateAlbumEnter([newCard], 1);
    requestAnimationFrame(() => {
      newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      spawnSparkles(newCard);
    });
  }

  function removePhoto(photoId: string): void {
    allPhotos = allPhotos.filter((item) => item.id !== photoId);
    updateTabCounts();

    currentPhotos = getPhotosForAlbum(activeAlbumId);
    grid.querySelector<HTMLButtonElement>(`.photo-card[data-photo-id="${photoId}"]`)?.remove();

    const album = ALBUMS.find((item) => item.id === activeAlbumId) ?? ALBUMS[0];
    updateBanner(album, `${currentPhotos.length} фото`, true);

    if (currentPhotos.length === 0 && !isEditor) {
      syncAddCardInGrid();
    }
  }

  function movePhoto(updatedPhoto: PhotoItem): void {
    allPhotos = [
      ...allPhotos.filter((item) => item.id !== updatedPhoto.id),
      updatedPhoto,
    ].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return b.createdAt.localeCompare(a.createdAt);
    });
    updateTabCounts();

    if (updatedPhoto.album !== activeAlbumId) {
      const cardEl = grid.querySelector<HTMLButtonElement>(
        `.photo-card[data-photo-id="${updatedPhoto.id}"]`
      );
      if (cardEl) {
        const rect = cardEl.getBoundingClientRect();
        const isInViewport = rect.bottom > 0 && rect.top < window.innerHeight;
        if (!isInViewport) {
          const targetScrollY = Math.max(
            0,
            window.scrollY + rect.top - (window.innerHeight - rect.height) / 2
          );
          window.scrollTo({ top: targetScrollY, behavior: 'instant' });
        }
        cardEl.remove();
      }

      currentPhotos = getPhotosForAlbum(activeAlbumId);
      const album = ALBUMS.find((item) => item.id === activeAlbumId) ?? ALBUMS[0];
      updateBanner(album, `${currentPhotos.length} фото`, true);

      if (currentPhotos.length === 0 && !isEditor) {
        syncAddCardInGrid();
      }

      const targetTab = switcher.querySelector<HTMLButtonElement>(
        `.album-tab[data-album="${updatedPhoto.album}"]`
      );
      if (targetTab) {
        window.setTimeout(() => {
          const tabRect = targetTab.getBoundingClientRect();
          if (tabRect.bottom > 0 && tabRect.top < window.innerHeight) {
            spawnSparkles(targetTab);
          }
        }, 260);
      }
    }
  }

  function renderTabs(): void {
    ALBUMS.forEach((album) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'album-tab';
      btn.role = 'tab';
      btn.dataset.album = album.id;
      const isActive = album.id === activeAlbumId;
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      if (isActive) btn.classList.add('is-active');

      btn.innerHTML = `
        <span>${album.name}</span>
        <span class="album-tab__count">·</span>
      `;

      btn.addEventListener('click', () => {
        void switchAlbum(album.id, btn);
      });

      switcher.appendChild(btn);
    });
  }

  async function loadPhotos(showSkeleton: boolean): Promise<void> {
    if (showSkeleton) {
      renderLoadingSkeletons();
    }
    try {
      allPhotos = await fetchAllPhotos();
      hasLoaded = true;
      updateTabCounts();
      renderAlbum(activeAlbumId, 0);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Проверь подключение к интернету и попробуй снова.';
      renderErrorState(msg);
    }
  }

  // Подписываемся на смену режима редактора, чтобы карточка с плюсиком появлялась и исчезала мгновенно
  authService.subscribe((state) => {
    const nextIsEditor = state.role === 'editor';
    if (nextIsEditor !== isEditor) {
      isEditor = nextIsEditor;
      syncAddCardInGrid();
    }
  });

  // Инициализация
  renderTabs();
  requestAnimationFrame(updateGlider);
  void loadPhotos(true);

  window.addEventListener('resize', updateGlider);
  if (document.fonts?.ready) {
    void document.fonts.ready.then(updateGlider);
  }

  return {
    getActiveAlbumId: () => activeAlbumId,
    getCurrentPhotos: () => currentPhotos,
    findCardByPhotoId: (photoId: string) =>
      grid.querySelector<HTMLButtonElement>(`.photo-card[data-photo-id="${photoId}"]`),
    appendUploadedPhoto,
    movePhoto,
    removePhoto,
    refreshPhotos: () => loadPhotos(false),
  };
}
