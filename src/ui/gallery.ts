import { ALBUMS } from '../data/albums';
import { fetchAllPhotos } from '../services/photos';
import {
  animateAlbumEnter,
  animateAlbumExit,
  spawnSparkles,
} from '../animations/flip';
import { PAW_STICKER_SVG } from './icons';
import type { Album, AlbumId, PhotoItem } from '../types/album';

export interface GalleryController {
  getCurrentPhotos(): PhotoItem[];
  findCardByPhotoId(photoId: string): HTMLButtonElement | null;
  refreshPhotos(): Promise<void>;
}

interface GalleryOptions {
  onOpenPhoto: (photos: PhotoItem[], index: number, cardEl: HTMLButtonElement) => void;
}

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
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
      <p class="gallery-state__desc">${message}</p>
      <button type="button" class="gallery-state__retry">Попробовать снова</button>
    `;
    const retryBtn = box.querySelector<HTMLButtonElement>('.gallery-state__retry');
    retryBtn?.addEventListener('click', () => {
      void loadPhotos(true);
    });
    grid.appendChild(box);
  }

  function createPhotoCard(photo: PhotoItem, index: number): HTMLButtonElement {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'photo-card';
    card.dataset.photoId = photo.id;
    card.setAttribute('aria-label', `${photo.pet}: ${photo.title}. Открыть фото`);

    card.innerHTML = `
      <div class="photo-card__frame">
        <img
          class="photo-card__img"
          src="${photo.src}"
          alt="${photo.pet} — ${photo.title}"
          loading="lazy"
          decoding="async"
        />
        <span class="photo-card__sticker">${PAW_STICKER_SVG}</span>
      </div>
      <div class="photo-card__body">
        <div class="photo-card__top">
          <span class="pet-chip pet-chip--${photo.album}">${photo.pet}</span>
          <span class="photo-card__open-hint">Открыть ✦</span>
        </div>
        <h3 class="photo-card__title">${photo.title}</h3>
        <p class="photo-card__caption">${photo.caption}</p>
      </div>
    `;

    card.addEventListener('click', () => {
      options.onOpenPhoto(currentPhotos, index, card);
    });

    return card;
  }

  function renderAlbum(albumId: AlbumId, direction: number): void {
    const album = ALBUMS.find((item) => item.id === albumId) ?? ALBUMS[0];
    currentPhotos = getPhotosForAlbum(album.id);

    updateBanner(album, `${currentPhotos.length} фото`, direction !== 0);

    grid.innerHTML = '';
    if (currentPhotos.length === 0) {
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
    currentPhotos.forEach((photo, index) => {
      fragment.appendChild(createPhotoCard(photo, index));
    });
    grid.appendChild(fragment);

    const cards = grid.querySelectorAll<HTMLElement>('.photo-card');
    animateAlbumEnter(cards, direction);
  }

  async function switchAlbum(nextAlbumId: AlbumId, clickedBtn: HTMLButtonElement): Promise<void> {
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
    spawnSparkles(clickedBtn);

    const currentCards = grid.querySelectorAll<HTMLElement>('.photo-card');
    await animateAlbumExit(currentCards, direction);

    renderAlbum(nextAlbumId, direction);
    isSwitching = false;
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
      updateTabCounts();
      renderAlbum(activeAlbumId, 0);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Проверь подключение к интернету и попробуй снова.';
      renderErrorState(msg);
    }
  }

  // Инициализация
  renderTabs();
  requestAnimationFrame(updateGlider);
  void loadPhotos(true);

  window.addEventListener('resize', updateGlider);
  if (document.fonts?.ready) {
    void document.fonts.ready.then(updateGlider);
  }

  return {
    getCurrentPhotos: () => currentPhotos,
    findCardByPhotoId: (photoId: string) =>
      grid.querySelector<HTMLButtonElement>(`.photo-card[data-photo-id="${photoId}"]`),
    refreshPhotos: () => loadPhotos(false),
  };
}
