import { ALBUMS } from '../data/albums';
import { getPhotosByAlbum } from '../data/photos';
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
  let currentPhotos: PhotoItem[] = [];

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

  function updateBanner(album: Album, count: number, animate: boolean): void {
    document.body.classList.remove('theme-goroh', 'theme-apelsin', 'theme-both');
    document.body.classList.add(album.themeClass);

    albumBadge.textContent = `✦ ${album.badge}`;
    albumTitle.textContent = `Альбом «${album.name}»`;
    albumDesc.textContent = album.subtitle;
    albumCounter.textContent = `${count} фото`;

    if (animate) {
      banner.classList.remove('is-updating');
      void banner.offsetWidth;
      banner.classList.add('is-updating');
    }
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
    currentPhotos = getPhotosByAlbum(album.id);

    updateBanner(album, currentPhotos.length, direction !== 0);

    grid.innerHTML = '';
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
      const count = getPhotosByAlbum(album.id).length;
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
        <span class="album-tab__count">${count}</span>
      `;

      btn.addEventListener('click', () => {
        void switchAlbum(album.id, btn);
      });

      switcher.appendChild(btn);
    });
  }

  // Инициализация
  renderTabs();
  renderAlbum(activeAlbumId, 0);
  requestAnimationFrame(updateGlider);

  window.addEventListener('resize', updateGlider);
  if (document.fonts?.ready) {
    void document.fonts.ready.then(updateGlider);
  }

  return {
    getCurrentPhotos: () => currentPhotos,
    findCardByPhotoId: (photoId: string) =>
      grid.querySelector<HTMLButtonElement>(`.photo-card[data-photo-id="${photoId}"]`),
  };
}
