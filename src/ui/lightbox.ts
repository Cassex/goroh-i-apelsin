import { ALBUMS } from '../data/albums';
import { FACTS_BY_CATEGORY, FACT_CATEGORIES, FACT_CATEGORY_LIST } from '../data/facts';
import { authService } from '../services/auth';
import {
  getDisplayFactKey,
  getTopicFactPosition,
  type FactDeckController,
} from '../services/factDeck';
import { getPetTraitBadgeLabel } from '../services/petFacts';
import { deletePhoto, movePhotoToAlbum } from '../services/photos';
import {
  animateFactSwap,
  animateSlideSwap,
  animateSpecialFactReveal,
  morphImageClose,
  morphImageOpen,
  spawnSparkles,
  spawnSpecialSparkles,
} from '../animations/flip';
import {
  CATEGORY_ICONS,
  HEART_FILLED_ICON,
  HEART_OUTLINE_ICON,
  SPECIAL_PET_ICON,
} from './icons';
import type {
  AlbumId,
  DisplayFact,
  FactTopicSelection,
  PhotoItem,
} from '../types/album';

export interface LightboxController {
  open(photos: PhotoItem[], index: number, cardEl: HTMLButtonElement): void;
  close(): void;
}

interface LightboxOptions {
  factDeck: FactDeckController;
  findCardByPhotoId: (photoId: string) => HTMLButtonElement | null;
  onPhotoDeleted?: (photo: PhotoItem) => void;
  onPhotoMoved?: (photo: PhotoItem, fromAlbum: AlbumId) => void;
  onFirstPetFactDiscovered?: () => void;
}

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

export function initLightbox(options: LightboxOptions): LightboxController {
  const { factDeck } = options;

  const lightbox = requireElement<HTMLDivElement>('lightbox');
  const backdrop = requireElement<HTMLDivElement>('lightboxBackdrop');
  const card = requireElement<HTMLElement>('lightboxCard');
  const mediaWrap = card.querySelector<HTMLDivElement>('.lightbox__media-wrap');
  const closeBtn = requireElement<HTMLButtonElement>('lightboxClose');
  const prevBtn = requireElement<HTMLButtonElement>('lightboxPrev');
  const nextBtn = requireElement<HTMLButtonElement>('lightboxNext');
  const img = requireElement<HTMLImageElement>('lightboxImg');
  const counter = requireElement<HTMLDivElement>('lightboxCounter');
  const petChip = requireElement<HTMLSpanElement>('lightboxPet');
  const editorActions = requireElement<HTMLDivElement>('lightboxEditorActions');
  const moveBtn = requireElement<HTMLButtonElement>('lightboxMoveBtn');
  const movePanel = requireElement<HTMLDivElement>('lightboxMovePanel');
  const moveCancelBtn = requireElement<HTMLButtonElement>('lightboxMoveCancel');
  const moveTargets = requireElement<HTMLDivElement>('lightboxMoveTargets');
  const moveError = requireElement<HTMLParagraphElement>('lightboxMoveError');
  const deleteBtn = requireElement<HTMLButtonElement>('lightboxDeleteBtn');
  const deleteConfirm = requireElement<HTMLDivElement>('lightboxDeleteConfirm');
  const deleteCancelBtn = requireElement<HTMLButtonElement>('lightboxDeleteCancel');
  const deleteConfirmBtn = requireElement<HTMLButtonElement>('lightboxDeleteConfirmBtn');
  const deleteError = requireElement<HTMLParagraphElement>('lightboxDeleteError');
  const title = requireElement<HTMLHeadingElement>('lightboxTitle');
  const caption = requireElement<HTMLParagraphElement>('lightboxCaption');

  const factPanel = requireElement<HTMLElement>('factPanel');
  const factBadge = requireElement<HTMLDivElement>('factCategoryBadge');
  const factIcon = requireElement<HTMLSpanElement>('factCategoryIcon');
  const factCategoryLabel = requireElement<HTMLSpanElement>('factCategoryLabel');
  const factModeRandomBtn = requireElement<HTMLButtonElement>('factModeRandomBtn');
  const factTopicDropdown = requireElement<HTMLDivElement>('factTopicDropdown');
  const factModeTopicBtn = requireElement<HTMLButtonElement>('factModeTopicBtn');
  const factTopicBtnLabel = requireElement<HTMLSpanElement>('factTopicBtnLabel');
  const factTopicMenu = requireElement<HTMLDivElement>('factTopicMenu');
  const factFavBtn = requireElement<HTMLButtonElement>('factFavBtn');
  const factBody = requireElement<HTMLDivElement>('factBody');
  const factTitle = requireElement<HTMLHeadingElement>('factTitle');
  const factText = requireElement<HTMLParagraphElement>('factText');
  const factEmptyFavs = requireElement<HTMLDivElement>('factEmptyFavs');
  const factIndexEl = requireElement<HTMLSpanElement>('factIndex');
  const factPrevBtn = requireElement<HTMLButtonElement>('factPrevBtn');
  const factNextBtn = requireElement<HTMLButtonElement>('factNextBtn');

  let isOpen = false;
  let isAnimating = false;
  let isDeleting = false;
  let isConfirmingDelete = false;
  let isMoving = false;
  let isMovePanelOpen = false;
  let isTopicMenuOpen = false;
  let photos: PhotoItem[] = [];
  let currentPhotoIndex = 0;
  let activeCardEl: HTMLButtonElement | null = null;
  let activeFactSelection: FactTopicSelection = 'random';
  let currentDisplayFact: DisplayFact | null = null;

  let touchStartX: number | null = null;
  let touchStartY: number | null = null;
  let touchStartTime = 0;
  let lastDeltaX = 0;
  let swipeAxis: 'pending' | 'x' | 'y' | null = null;
  let snapBackAnim: Animation | null = null;
  const preloadedUrls = new Set<string>();

  function isBusy(): boolean {
    return isDeleting || isMoving;
  }

  function getActiveAlbum(): AlbumId {
    return photos[currentPhotoIndex]?.album ?? 'both';
  }

  function syncEditorActionsVisibility(): void {
    const isEditor = authService.isEditor();
    editorActions.hidden = !isEditor;
    deleteBtn.hidden = !isEditor || isConfirmingDelete;
    moveBtn.hidden = !isEditor;
    moveBtn.setAttribute('aria-expanded', isMovePanelOpen ? 'true' : 'false');
    moveBtn.classList.toggle('is-active', isMovePanelOpen);
  }

  function clearSwipeTransform(): void {
    snapBackAnim?.cancel();
    snapBackAnim = null;
    img.style.transform = '';
    img.style.opacity = '';
  }

  function resetTouchState(): void {
    touchStartX = null;
    touchStartY = null;
    touchStartTime = 0;
    lastDeltaX = 0;
    swipeAxis = null;
  }

  function snapImageBack(fromX: number, fromOpacity: number): void {
    clearSwipeTransform();
    if (Math.abs(fromX) < 1) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof img.animate !== 'function') return;

    snapBackAnim = img.animate(
      [
        { transform: `translate3d(${fromX}px, 0, 0)`, opacity: fromOpacity },
        { transform: 'translate3d(0, 0, 0)', opacity: 1 },
      ],
      {
        duration: 280,
        easing: 'cubic-bezier(0.22, 1.18, 0.36, 1)',
      }
    );
    snapBackAnim.onfinish = () => {
      snapBackAnim = null;
    };
    snapBackAnim.oncancel = () => {
      snapBackAnim = null;
    };
  }

  function preloadAdjacentPhotos(photoIndex: number): void {
    if (photos.length <= 1) return;
    const neighborIndices = [
      (photoIndex + 1) % photos.length,
      (photoIndex - 1 + photos.length) % photos.length,
    ];
    neighborIndices.forEach((idx) => {
      const src = photos[idx]?.src;
      if (!src || preloadedUrls.has(src)) return;
      preloadedUrls.add(src);
      const preloader = new Image();
      preloader.decoding = 'async';
      preloader.src = src;
    });
  }

  function setTopicMenuOpen(openState: boolean): void {
    isTopicMenuOpen = openState;
    factTopicMenu.hidden = !openState;
    factModeTopicBtn.setAttribute('aria-expanded', openState ? 'true' : 'false');
    factTopicDropdown.classList.toggle('is-open', openState);
    if (openState) {
      renderTopicMenu();
    }
  }

  function syncModeButtons(): void {
    const isRandom = activeFactSelection === 'random';
    factModeRandomBtn.classList.toggle('is-active', isRandom);
    factModeRandomBtn.setAttribute('aria-pressed', isRandom ? 'true' : 'false');

    factModeTopicBtn.classList.toggle('is-active', !isRandom);
    if (activeFactSelection === 'random') {
      factTopicBtnLabel.textContent = 'Тематические';
    } else if (activeFactSelection === 'favorites') {
      factTopicBtnLabel.textContent = 'Любимые ♡';
    } else {
      factTopicBtnLabel.textContent = FACT_CATEGORIES[activeFactSelection].shortLabel;
    }
  }

  function renderTopicMenu(): void {
    factTopicMenu.innerHTML = '';
    const fragment = document.createDocumentFragment();

    FACT_CATEGORY_LIST.forEach((meta) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fact-dropdown__item';
      btn.setAttribute('role', 'menuitemradio');
      const isSelected = activeFactSelection === meta.id;
      btn.classList.toggle('is-selected', isSelected);
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');

      const count = FACTS_BY_CATEGORY[meta.id].length;
      btn.innerHTML = `
        <span class="fact-dropdown__icon" data-accent="${meta.accent}" aria-hidden="true">${CATEGORY_ICONS[meta.id]}</span>
        <span class="fact-dropdown__label">${meta.shortLabel}</span>
        <span class="fact-dropdown__count">${count}</span>
      `;
      btn.addEventListener('click', () => {
        selectFactMode(meta.id);
        setTopicMenuOpen(false);
      });
      fragment.appendChild(btn);
    });

    const divider = document.createElement('div');
    divider.className = 'fact-dropdown__divider';
    divider.setAttribute('role', 'separator');
    fragment.appendChild(divider);

    const favCount = factDeck.getFavoritesCount();
    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'fact-dropdown__item fact-dropdown__item--favorites';
    favBtn.setAttribute('role', 'menuitemradio');
    const isFavSelected = activeFactSelection === 'favorites';
    favBtn.classList.toggle('is-selected', isFavSelected);
    favBtn.setAttribute('aria-checked', isFavSelected ? 'true' : 'false');
    favBtn.innerHTML = `
      <span class="fact-dropdown__icon" data-accent="pink" aria-hidden="true">${HEART_FILLED_ICON}</span>
      <span class="fact-dropdown__label">Любимые</span>
      <span class="fact-dropdown__count">${favCount}</span>
    `;
    favBtn.addEventListener('click', () => {
      selectFactMode('favorites');
      setTopicMenuOpen(false);
    });
    fragment.appendChild(favBtn);

    factTopicMenu.appendChild(fragment);
  }

  function syncFavoriteButton(): void {
    if (!currentDisplayFact) {
      factFavBtn.hidden = true;
      return;
    }

    factFavBtn.hidden = false;
    const favorited = factDeck.isFavorite(currentDisplayFact);
    factFavBtn.classList.toggle('is-favorited', favorited);
    factFavBtn.setAttribute('aria-pressed', favorited ? 'true' : 'false');
    factFavBtn.setAttribute(
      'aria-label',
      favorited ? 'Убрать факт из любимых' : 'Добавить факт в любимые'
    );
    factFavBtn.title = favorited ? 'Убрать из любимых' : 'Сохранить в любимые';
    factFavBtn.innerHTML = favorited ? HEART_FILLED_ICON : HEART_OUTLINE_ICON;
  }

  function syncFactNavButtons(): void {
    factPrevBtn.disabled = !factDeck.canGoBack();
    if (activeFactSelection === 'favorites') {
      factNextBtn.disabled = factDeck.getFavoritesCount() <= 1;
    } else {
      factNextBtn.disabled = false;
    }
  }

  function renderDisplayFact(
    item: DisplayFact | null,
    animate: boolean,
    isSpecialTrigger = false
  ): void {
    currentDisplayFact = item;

    if (!item) {
      factPanel.classList.remove('is-special', 'is-special-shimmer');
      factBadge.dataset.accent = 'pink';
      factIcon.innerHTML = HEART_FILLED_ICON;
      factCategoryLabel.textContent = 'Любимые факты';
      factTitle.hidden = true;
      factText.hidden = true;
      factEmptyFavs.hidden = false;
      factIndexEl.hidden = true;
      factIndexEl.textContent = '';
      syncFavoriteButton();
      syncFactNavButtons();
      if (animate) {
        animateFactSwap(factBody);
      }
      return;
    }

    factTitle.hidden = false;
    factText.hidden = false;
    factEmptyFavs.hidden = true;

    if (item.kind === 'pet') {
      factPanel.classList.add('is-special');
      factBadge.dataset.accent = 'special';
      factIcon.innerHTML = SPECIAL_PET_ICON;
      factCategoryLabel.textContent = getPetTraitBadgeLabel(item.fact.petScope);
      factTitle.textContent = item.fact.title;
      factText.textContent = item.fact.text;
      // При отображении особенности котика счётчик скрывается
      factIndexEl.hidden = true;
      factIndexEl.textContent = '';

      if (animate) {
        if (isSpecialTrigger) {
          animateSpecialFactReveal(factPanel, factBody);
        } else {
          animateFactSwap(factBody);
        }
      }
    } else {
      const meta = FACT_CATEGORIES[item.fact.category];
      const pos = getTopicFactPosition(item.fact);

      factPanel.classList.remove('is-special', 'is-special-shimmer');
      factBadge.dataset.accent = meta.accent;
      factIcon.innerHTML = CATEGORY_ICONS[item.fact.category];
      factCategoryLabel.textContent = meta.label;
      factTitle.textContent = item.fact.title;
      factText.textContent = item.fact.text;
      factIndexEl.hidden = false;
      factIndexEl.textContent = `Факт ${pos.index} из ${pos.total} на тему «${pos.topicLabel}»`;

      if (animate) {
        animateFactSwap(factBody);
      }
    }

    syncFavoriteButton();
    syncFactNavButtons();
  }

  function doesFactMatchSelection(
    item: DisplayFact | null,
    selection: FactTopicSelection
  ): boolean {
    if (!item) return false;
    if (selection === 'random') return true;
    if (selection === 'favorites') return factDeck.isFavorite(item);
    return item.kind === 'general' && item.fact.category === selection;
  }

  function showNextFact(): void {
    const currentKey = currentDisplayFact ? getDisplayFactKey(currentDisplayFact) : null;
    const { item, newlyUnlockedPetEditor } = factDeck.pickNextFact(
      activeFactSelection,
      getActiveAlbum(),
      currentKey
    );

    if (!item) {
      renderDisplayFact(null, true);
      return;
    }

    factDeck.pushHistory(item, activeFactSelection);
    const isSpecial = item.kind === 'pet';
    renderDisplayFact(item, true, isSpecial);

    if (isSpecial) {
      spawnSpecialSparkles(factNextBtn);
      if (newlyUnlockedPetEditor) {
        options.onFirstPetFactDiscovered?.();
      }
    } else {
      spawnSparkles(factNextBtn);
    }
  }

  function showPreviousFact(): void {
    const previous = factDeck.goBack();
    if (!previous) return;
    activeFactSelection = previous.selection;
    syncModeButtons();
    if (isTopicMenuOpen) {
      renderTopicMenu();
    }
    renderDisplayFact(previous.item, true, false);
  }

  function selectFactMode(selection: FactTopicSelection): void {
    const changed = selection !== activeFactSelection;
    activeFactSelection = selection;
    syncModeButtons();

    if (!changed && doesFactMatchSelection(currentDisplayFact, selection)) return;

    const currentKey = currentDisplayFact ? getDisplayFactKey(currentDisplayFact) : null;
    const nextItem = factDeck.pickFirstForSelection(selection, getActiveAlbum(), currentKey);

    if (nextItem) {
      factDeck.pushHistory(nextItem, selection);
      renderDisplayFact(nextItem, true, false);
    } else {
      renderDisplayFact(null, true, false);
    }
  }

  function handleToggleFavorite(): void {
    if (!currentDisplayFact) return;
    const isNowFav = factDeck.toggleFavorite(currentDisplayFact);
    syncFavoriteButton();

    factFavBtn.classList.remove('is-popping');
    void factFavBtn.offsetWidth;
    factFavBtn.classList.add('is-popping');

    if (isNowFav) {
      spawnSparkles(factFavBtn);
    }

    if (isTopicMenuOpen) {
      renderTopicMenu();
    }

    if (!isNowFav && activeFactSelection === 'favorites') {
      const remaining = factDeck.getFavoriteItems();
      if (remaining.length === 0) {
        renderDisplayFact(null, true, false);
      } else {
        const nextItem = remaining[0];
        factDeck.pushHistory(nextItem, activeFactSelection);
        renderDisplayFact(nextItem, true, false);
      }
    } else {
      syncFactNavButtons();
    }
  }

  function resetDeleteConfirm(): void {
    isConfirmingDelete = false;
    deleteConfirm.hidden = true;
    deleteError.hidden = true;
    deleteError.textContent = '';
    deleteCancelBtn.disabled = false;
    deleteConfirmBtn.disabled = false;
    deleteConfirmBtn.textContent = 'Удалить';
    moveBtn.disabled = isMoving;
    syncEditorActionsVisibility();
  }

  function openDeleteConfirm(): void {
    if (isAnimating || isBusy() || !authService.isEditor()) return;
    resetMovePanel();
    setTopicMenuOpen(false);
    isConfirmingDelete = true;
    deleteConfirm.hidden = false;
    deleteError.hidden = true;
    deleteError.textContent = '';
    syncEditorActionsVisibility();
    deleteCancelBtn.focus({ preventScroll: true });
  }

  function resetMovePanel(): void {
    isMovePanelOpen = false;
    movePanel.hidden = true;
    moveError.hidden = true;
    moveError.textContent = '';
    moveCancelBtn.disabled = false;
    moveBtn.disabled = isDeleting;
    deleteBtn.disabled = isDeleting;
    moveTargets
      .querySelectorAll<HTMLButtonElement>('.lightbox__move-target')
      .forEach((btn) => {
        btn.disabled = false;
      });
    syncEditorActionsVisibility();
  }

  function renderMoveTargets(currentAlbum: AlbumId): void {
    moveTargets.innerHTML = '';
    const fragment = document.createDocumentFragment();

    ALBUMS.filter((album) => album.id !== currentAlbum).forEach((album) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lightbox__move-target lightbox__move-target--${album.id}`;
      btn.dataset.targetAlbum = album.id;
      btn.innerHTML = `
        <span>${album.name}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12h14" />
          <path d="M13 6l6 6-6 6" />
        </svg>
      `;
      btn.addEventListener('click', () => {
        void handleMoveToAlbum(album.id, btn);
      });
      fragment.appendChild(btn);
    });

    moveTargets.appendChild(fragment);
  }

  function openMovePanel(): void {
    if (isAnimating || isBusy() || !authService.isEditor()) return;
    if (isMovePanelOpen) {
      resetMovePanel();
      moveBtn.focus({ preventScroll: true });
      return;
    }

    const photo = photos[currentPhotoIndex];
    if (!photo) return;

    resetDeleteConfirm();
    setTopicMenuOpen(false);
    renderMoveTargets(photo.album);
    isMovePanelOpen = true;
    movePanel.hidden = false;
    moveError.hidden = true;
    moveError.textContent = '';
    syncEditorActionsVisibility();

    const firstTarget = moveTargets.querySelector<HTMLButtonElement>('.lightbox__move-target');
    firstTarget?.focus({ preventScroll: true });
  }

  function closeWithoutFlip(restoreFocusEl: HTMLElement | null = null): void {
    if (!isOpen || isAnimating || isBusy()) return;
    isAnimating = true;
    clearSwipeTransform();
    resetTouchState();
    resetDeleteConfirm();
    resetMovePanel();
    setTopicMenuOpen(false);

    if (activeCardEl) {
      activeCardEl.classList.remove('is-flip-hidden');
      activeCardEl = null;
    }

    lightbox.classList.remove('is-open');

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const finalize = (): void => {
      lightbox.hidden = true;
      const modalIds = ['authModal', 'uploadModal', 'petFactModal'];
      const anyOpen = modalIds.some((id) => {
        const el = document.getElementById(id);
        return Boolean(el && !el.hidden);
      });
      if (!anyOpen) {
        document.body.classList.remove('is-modal-open');
      }
      if (restoreFocusEl && restoreFocusEl.isConnected) {
        restoreFocusEl.focus({ preventScroll: true });
      }
      isOpen = false;
      isAnimating = false;
    };

    if (prefersReduced) {
      finalize();
    } else {
      window.setTimeout(finalize, 240);
    }
  }

  async function handleMoveToAlbum(
    targetAlbum: AlbumId,
    triggerBtn: HTMLButtonElement
  ): Promise<void> {
    if (isBusy() || isAnimating || !authService.isEditor()) return;
    const photo = photos[currentPhotoIndex];
    if (!photo || photo.album === targetAlbum) return;

    const remainingPhotos = photos.filter((item) => item.id !== photo.id);
    const fallbackPhoto =
      remainingPhotos[Math.min(currentPhotoIndex, remainingPhotos.length - 1)] ?? null;
    const originalMarkup = triggerBtn.innerHTML;

    isMoving = true;
    moveBtn.disabled = true;
    deleteBtn.disabled = true;
    moveCancelBtn.disabled = true;
    moveError.hidden = true;
    moveError.textContent = '';

    const targetButtons = Array.from(
      moveTargets.querySelectorAll<HTMLButtonElement>('.lightbox__move-target')
    );
    targetButtons.forEach((btn) => {
      btn.disabled = true;
    });
    triggerBtn.textContent = 'Переносим...';

    try {
      const updatedPhoto = await movePhotoToAlbum(photo, targetAlbum);
      photos = remainingPhotos;
      options.onPhotoMoved?.(updatedPhoto, photo.album);

      isMoving = false;
      resetMovePanel();

      const fallbackFocusEl = fallbackPhoto
        ? options.findCardByPhotoId(fallbackPhoto.id)
        : document.getElementById('galleryAddPhotoCard');
      closeWithoutFlip(fallbackFocusEl);
    } catch (err) {
      isMoving = false;
      moveBtn.disabled = false;
      deleteBtn.disabled = false;
      moveCancelBtn.disabled = false;
      triggerBtn.innerHTML = originalMarkup;
      targetButtons.forEach((btn) => {
        btn.disabled = false;
      });
      moveError.textContent =
        err instanceof Error ? err.message : 'Не удалось перенести фотографию.';
      moveError.hidden = false;
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (isBusy() || isAnimating || !authService.isEditor()) return;
    const photo = photos[currentPhotoIndex];
    if (!photo) return;

    isDeleting = true;
    moveBtn.disabled = true;
    deleteCancelBtn.disabled = true;
    deleteConfirmBtn.disabled = true;
    deleteConfirmBtn.textContent = 'Удаляем...';
    deleteError.hidden = true;
    deleteError.textContent = '';

    try {
      await deletePhoto(photo);
      photos = photos.filter((item) => item.id !== photo.id);
      options.onPhotoDeleted?.(photo);
      isDeleting = false;
      resetDeleteConfirm();

      if (photos.length === 0) {
        closeWithoutFlip(document.getElementById('galleryAddPhotoCard'));
        return;
      }

      const nextIndex = Math.min(currentPhotoIndex, photos.length - 1);
      const nextPhoto = photos[nextIndex];
      const nextCard = options.findCardByPhotoId(nextPhoto.id);

      if (activeCardEl) {
        activeCardEl.classList.remove('is-flip-hidden');
      }
      if (nextCard) {
        nextCard.classList.add('is-flip-hidden');
        activeCardEl = nextCard;
      } else {
        activeCardEl = null;
      }

      populate(nextIndex, true, 1);
    } catch (err) {
      isDeleting = false;
      moveBtn.disabled = false;
      deleteCancelBtn.disabled = false;
      deleteConfirmBtn.disabled = false;
      deleteConfirmBtn.textContent = 'Удалить';
      deleteError.textContent =
        err instanceof Error ? err.message : 'Не удалось удалить фотографию.';
      deleteError.hidden = false;
    }
  }

  function populate(photoIndex: number, animateSwap: boolean, direction: number): void {
    const photo = photos[photoIndex];
    if (!photo) return;

    currentPhotoIndex = photoIndex;
    clearSwipeTransform();
    resetTouchState();
    resetDeleteConfirm();
    resetMovePanel();
    setTopicMenuOpen(false);

    img.src = photo.src;
    img.alt = `${photo.pet} — ${photo.title}`;
    counter.textContent = `${photoIndex + 1} / ${photos.length}`;

    petChip.className = `pet-chip pet-chip--${photo.album}`;
    petChip.textContent = photo.pet;
    title.textContent = photo.title;
    caption.textContent = photo.caption;
    caption.hidden = !photo.caption;

    activeFactSelection = 'random';
    syncModeButtons();

    const initialFact = factDeck.getInitialFactForPhoto(photo);
    factDeck.resetHistory(initialFact, activeFactSelection);
    renderDisplayFact(initialFact, animateSwap, false);
    preloadAdjacentPhotos(photoIndex);

    if (animateSwap) {
      animateSlideSwap(img, direction);
    }
  }

  function open(albumPhotos: PhotoItem[], photoIndex: number, cardEl: HTMLButtonElement): void {
    if (isAnimating) return;
    isAnimating = true;
    isOpen = true;
    photos = albumPhotos;
    activeCardEl = cardEl;

    const sourceImg = cardEl.querySelector<HTMLImageElement>('.photo-card__img');

    populate(photoIndex, false, 0);

    lightbox.hidden = false;
    document.body.classList.add('is-modal-open');

    const startFlip = (): void => {
      requestAnimationFrame(() => {
        lightbox.classList.add('is-open');
        cardEl.classList.add('is-flip-hidden');

        requestAnimationFrame(() => {
          morphImageOpen(sourceImg, img, () => {
            isAnimating = false;
            closeBtn.focus({ preventScroll: true });
          });
        });
      });
    };

    if (img.complete && img.naturalWidth > 0) {
      startFlip();
    } else {
      img.onload = () => {
        img.onload = null;
        startFlip();
      };
      img.onerror = () => {
        img.onerror = null;
        startFlip();
      };
    }
  }

  function close(): void {
    if (!isOpen || isAnimating || isBusy()) return;
    isAnimating = true;
    clearSwipeTransform();
    resetTouchState();
    resetDeleteConfirm();
    resetMovePanel();
    setTopicMenuOpen(false);

    const currentPhoto = photos[currentPhotoIndex];
    const destCard = currentPhoto
      ? options.findCardByPhotoId(currentPhoto.id)
      : activeCardEl;

    if (activeCardEl && activeCardEl !== destCard) {
      activeCardEl.classList.remove('is-flip-hidden');
    }
    if (destCard) {
      destCard.classList.add('is-flip-hidden');
    }

    const destImg = destCard?.querySelector<HTMLImageElement>('.photo-card__img') ?? null;
    lightbox.classList.remove('is-open');

    morphImageClose(img, destImg, () => {
      lightbox.hidden = true;
      const modalIds = ['authModal', 'uploadModal', 'petFactModal'];
      const anyOpen = modalIds.some((id) => {
        const el = document.getElementById(id);
        return Boolean(el && !el.hidden);
      });
      if (!anyOpen) {
        document.body.classList.remove('is-modal-open');
      }
      if (destCard) {
        destCard.classList.remove('is-flip-hidden');
        destCard.focus({ preventScroll: true });
      }
      activeCardEl = null;
      isOpen = false;
      isAnimating = false;
    });
  }

  function stepPhoto(delta: number): void {
    if (!isOpen || isAnimating || isBusy() || photos.length === 0) return;
    const nextIndex = (currentPhotoIndex + delta + photos.length) % photos.length;

    if (activeCardEl) {
      activeCardEl.classList.remove('is-flip-hidden');
    }
    const nextPhoto = photos[nextIndex];
    const nextCard = options.findCardByPhotoId(nextPhoto.id);
    if (nextCard) {
      nextCard.classList.add('is-flip-hidden');
      activeCardEl = nextCard;
    }

    populate(nextIndex, true, delta);
  }

  // Привязка событий
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  lightbox.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (isTopicMenuOpen && !target?.closest('#factTopicDropdown')) {
      setTopicMenuOpen(false);
    }
    if (target === lightbox || target?.classList.contains('lightbox__scroll')) {
      close();
    }
  });

  prevBtn.addEventListener('click', () => stepPhoto(-1));
  nextBtn.addEventListener('click', () => stepPhoto(1));
  factNextBtn.addEventListener('click', showNextFact);
  factPrevBtn.addEventListener('click', showPreviousFact);
  factFavBtn.addEventListener('click', handleToggleFavorite);

  factModeRandomBtn.addEventListener('click', () => {
    setTopicMenuOpen(false);
    selectFactMode('random');
  });

  factModeTopicBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    setTopicMenuOpen(!isTopicMenuOpen);
  });

  moveBtn.addEventListener('click', openMovePanel);
  moveCancelBtn.addEventListener('click', () => {
    if (isBusy()) return;
    resetMovePanel();
    moveBtn.focus({ preventScroll: true });
  });
  deleteBtn.addEventListener('click', openDeleteConfirm);
  deleteCancelBtn.addEventListener('click', () => {
    if (isBusy()) return;
    resetDeleteConfirm();
    deleteBtn.focus({ preventScroll: true });
  });
  deleteConfirmBtn.addEventListener('click', () => {
    void handleConfirmDelete();
  });

  authService.subscribe((state) => {
    if (state.role !== 'editor') {
      resetDeleteConfirm();
      resetMovePanel();
    } else {
      syncEditorActionsVisibility();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen || isBusy()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (isTopicMenuOpen) {
        setTopicMenuOpen(false);
        factModeTopicBtn.focus({ preventScroll: true });
      } else if (isMovePanelOpen) {
        resetMovePanel();
        moveBtn.focus({ preventScroll: true });
      } else if (isConfirmingDelete) {
        resetDeleteConfirm();
        deleteBtn.focus({ preventScroll: true });
      } else {
        close();
      }
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepPhoto(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepPhoto(-1);
    }
  });

  if (mediaWrap) {
    mediaWrap.addEventListener(
      'touchstart',
      (event) => {
        if (!isOpen || isAnimating || isBusy() || photos.length <= 1) {
          resetTouchState();
          return;
        }
        if (event.touches.length !== 1) {
          if (swipeAxis === 'x') {
            snapImageBack(lastDeltaX, Number.parseFloat(img.style.opacity) || 1);
          }
          resetTouchState();
          return;
        }
        const target = event.target as HTMLElement | null;
        if (target?.closest('.lightbox__nav')) {
          resetTouchState();
          return;
        }

        clearSwipeTransform();
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
        touchStartTime = performance.now();
        lastDeltaX = 0;
        swipeAxis = 'pending';
      },
      { passive: true }
    );

    mediaWrap.addEventListener(
      'touchmove',
      (event) => {
        if (touchStartX === null || touchStartY === null || swipeAxis === 'y') return;

        if (event.touches.length !== 1) {
          if (swipeAxis === 'x') {
            snapImageBack(lastDeltaX, Number.parseFloat(img.style.opacity) || 1);
          }
          resetTouchState();
          return;
        }

        const dx = event.touches[0].clientX - touchStartX;
        const dy = event.touches[0].clientY - touchStartY;

        if (swipeAxis === 'pending') {
          if (Math.hypot(dx, dy) < 10) return;
          if (Math.abs(dx) > Math.abs(dy) * 1.15) {
            swipeAxis = 'x';
          } else {
            swipeAxis = 'y';
            return;
          }
        }

        if (swipeAxis === 'x') {
          event.preventDefault();
          const maxDrag = Math.max(mediaWrap.clientWidth * 0.7, 180);
          const clampedDx = Math.max(-maxDrag, Math.min(maxDrag, dx));
          lastDeltaX = clampedDx;

          const progress = Math.min(
            1,
            Math.abs(clampedDx) / Math.max(mediaWrap.clientWidth * 0.6, 180)
          );
          img.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
          img.style.opacity = String(1 - progress * 0.45);
        }
      },
      { passive: false }
    );

    const handleSwipeEnd = (event: TouchEvent): void => {
      if (touchStartX === null) return;

      const wasHorizontal = swipeAxis === 'x';
      const elapsed = performance.now() - touchStartTime;
      const rawDx = event.changedTouches[0]
        ? event.changedTouches[0].clientX - touchStartX
        : lastDeltaX;
      const visualDx = lastDeltaX;
      const visualOpacity = Number.parseFloat(img.style.opacity) || 1;
      resetTouchState();

      if (!wasHorizontal) return;
      if (event.type === 'touchcancel') {
        snapImageBack(visualDx, visualOpacity);
        return;
      }

      const passedDistance = Math.abs(rawDx) >= 52;
      const passedQuickFlick = Math.abs(rawDx) >= 24 && elapsed <= 260;

      if ((passedDistance || passedQuickFlick) && !isAnimating && !isBusy()) {
        clearSwipeTransform();
        stepPhoto(rawDx < 0 ? 1 : -1);
      } else {
        snapImageBack(visualDx, visualOpacity);
      }
    };

    mediaWrap.addEventListener('touchend', handleSwipeEnd, { passive: true });
    mediaWrap.addEventListener('touchcancel', handleSwipeEnd, { passive: true });
  }

  return { open, close };
}
