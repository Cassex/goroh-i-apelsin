import { FACTS, FACT_CATEGORIES } from '../data/facts';
import { authService } from '../services/auth';
import { deletePhoto } from '../services/photos';
import {
  animateFactSwap,
  animateSlideSwap,
  morphImageClose,
  morphImageOpen,
  spawnSparkles,
} from '../animations/flip';
import { CATEGORY_ICONS } from './icons';
import type { FactTopicFilter, PhotoItem } from '../types/album';

export interface LightboxController {
  open(photos: PhotoItem[], index: number, cardEl: HTMLButtonElement): void;
  close(): void;
}

interface LightboxOptions {
  findCardByPhotoId: (photoId: string) => HTMLButtonElement | null;
  onPhotoDeleted?: (photo: PhotoItem) => void;
}

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

function isTopicFilter(value: string | undefined): value is FactTopicFilter {
  return value === 'all' || value === 'ginger' || value === 'tufts' || value === 'affection';
}

export function initLightbox(options: LightboxOptions): LightboxController {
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
  const deleteBtn = requireElement<HTMLButtonElement>('lightboxDeleteBtn');
  const deleteConfirm = requireElement<HTMLDivElement>('lightboxDeleteConfirm');
  const deleteCancelBtn = requireElement<HTMLButtonElement>('lightboxDeleteCancel');
  const deleteConfirmBtn = requireElement<HTMLButtonElement>('lightboxDeleteConfirmBtn');
  const deleteError = requireElement<HTMLParagraphElement>('lightboxDeleteError');
  const title = requireElement<HTMLHeadingElement>('lightboxTitle');
  const caption = requireElement<HTMLParagraphElement>('lightboxCaption');

  const factBadge = requireElement<HTMLDivElement>('factCategoryBadge');
  const factIcon = requireElement<HTMLSpanElement>('factCategoryIcon');
  const factCategoryLabel = requireElement<HTMLSpanElement>('factCategoryLabel');
  const factTopics = requireElement<HTMLDivElement>('factTopics');
  const factBody = requireElement<HTMLDivElement>('factBody');
  const factTitle = requireElement<HTMLHeadingElement>('factTitle');
  const factText = requireElement<HTMLParagraphElement>('factText');
  const factIndexEl = requireElement<HTMLSpanElement>('factIndex');
  const factNextBtn = requireElement<HTMLButtonElement>('factNextBtn');

  let isOpen = false;
  let isAnimating = false;
  let isDeleting = false;
  let isConfirmingDelete = false;
  let photos: PhotoItem[] = [];
  let currentPhotoIndex = 0;
  let activeCardEl: HTMLButtonElement | null = null;
  let activeFactTopic: FactTopicFilter = 'all';
  let currentFactIndex = 0;
  let touchStartX: number | null = null;
  let touchStartY: number | null = null;
  let touchStartTime = 0;
  let lastDeltaX = 0;
  let swipeAxis: 'pending' | 'x' | 'y' | null = null;
  let snapBackAnim: Animation | null = null;
  const preloadedUrls = new Set<string>();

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

  function getFilteredFactIndices(topic: FactTopicFilter): number[] {
    if (topic === 'all') {
      return FACTS.map((_, idx) => idx);
    }
    return FACTS.reduce<number[]>((acc, fact, idx) => {
      if (fact.category === topic) acc.push(idx);
      return acc;
    }, []);
  }

  function syncTopicPills(): void {
    factTopics.querySelectorAll<HTMLButtonElement>('.topic-pill').forEach((pill) => {
      pill.classList.toggle('is-active', pill.dataset.topic === activeFactTopic);
    });
  }

  function renderFact(factIdx: number, animate: boolean): void {
    const safeIdx = ((factIdx % FACTS.length) + FACTS.length) % FACTS.length;
    currentFactIndex = safeIdx;

    const fact = FACTS[safeIdx];
    const meta = FACT_CATEGORIES[fact.category];

    factBadge.dataset.accent = meta.accent;
    factIcon.innerHTML = CATEGORY_ICONS[fact.category];
    factCategoryLabel.textContent = meta.label;
    factTitle.textContent = fact.title;
    factText.textContent = fact.text;

    const filtered = getFilteredFactIndices(activeFactTopic);
    const pos = filtered.indexOf(safeIdx);
    const displayNum = pos >= 0 ? pos + 1 : 1;
    factIndexEl.textContent = `Факт ${displayNum} из ${filtered.length}`;

    if (animate) {
      animateFactSwap(factBody);
    }
  }

  function showNextFact(): void {
    const filtered = getFilteredFactIndices(activeFactTopic);
    const currentPos = filtered.indexOf(currentFactIndex);
    const nextPos = currentPos >= 0 ? (currentPos + 1) % filtered.length : 0;
    renderFact(filtered[nextPos], true);
    spawnSparkles(factNextBtn);
  }

  function selectFactTopic(topic: FactTopicFilter): void {
    if (topic === activeFactTopic) return;
    activeFactTopic = topic;
    syncTopicPills();

    const filtered = getFilteredFactIndices(topic);
    if (!filtered.includes(currentFactIndex)) {
      renderFact(filtered[0], true);
    } else {
      renderFact(currentFactIndex, false);
    }
  }

  function resetDeleteConfirm(): void {
    isConfirmingDelete = false;
    deleteConfirm.hidden = true;
    deleteError.hidden = true;
    deleteError.textContent = '';
    deleteBtn.hidden = !authService.isEditor();
    deleteCancelBtn.disabled = false;
    deleteConfirmBtn.disabled = false;
    deleteConfirmBtn.textContent = 'Удалить';
  }

  function openDeleteConfirm(): void {
    if (isAnimating || isDeleting || !authService.isEditor()) return;
    isConfirmingDelete = true;
    deleteConfirm.hidden = false;
    deleteBtn.hidden = true;
    deleteError.hidden = true;
    deleteError.textContent = '';
    deleteCancelBtn.focus({ preventScroll: true });
  }

  async function handleConfirmDelete(): Promise<void> {
    if (isDeleting || isAnimating || !authService.isEditor()) return;
    const photo = photos[currentPhotoIndex];
    if (!photo) return;

    isDeleting = true;
    deleteCancelBtn.disabled = true;
    deleteConfirmBtn.disabled = true;
    deleteConfirmBtn.textContent = 'Удаляем...';
    deleteError.hidden = true;
    deleteError.textContent = '';

    try {
      await deletePhoto(photo);
      photos = photos.filter((item) => item.id !== photo.id);
      options.onPhotoDeleted?.(photo);
      resetDeleteConfirm();

      if (photos.length === 0) {
        activeCardEl = null;
        isDeleting = false;
        close();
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
      deleteCancelBtn.disabled = false;
      deleteConfirmBtn.disabled = false;
      deleteConfirmBtn.textContent = 'Удалить';
      deleteError.textContent =
        err instanceof Error ? err.message : 'Не удалось удалить фотографию.';
      deleteError.hidden = false;
    } finally {
      isDeleting = false;
    }
  }

  function populate(photoIndex: number, animateSwap: boolean, direction: number): void {
    const photo = photos[photoIndex];
    if (!photo) return;

    currentPhotoIndex = photoIndex;
    clearSwipeTransform();
    resetTouchState();
    resetDeleteConfirm();

    img.src = photo.src;
    img.alt = `${photo.pet} — ${photo.title}`;
    counter.textContent = `${photoIndex + 1} / ${photos.length}`;

    petChip.className = `pet-chip pet-chip--${photo.album}`;
    petChip.textContent = photo.pet;
    title.textContent = photo.title;
    caption.textContent = photo.caption;
    caption.hidden = !photo.caption;

    activeFactTopic = 'all';
    syncTopicPills();
    renderFact(photo.factIndex, animateSwap);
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
    if (!isOpen || isAnimating || isDeleting) return;
    isAnimating = true;
    clearSwipeTransform();
    resetTouchState();
    resetDeleteConfirm();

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
      document.body.classList.remove('is-modal-open');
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
    if (!isOpen || isAnimating || isDeleting || photos.length === 0) return;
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
    if (target === lightbox || target?.classList.contains('lightbox__scroll')) {
      close();
    }
  });

  prevBtn.addEventListener('click', () => stepPhoto(-1));
  nextBtn.addEventListener('click', () => stepPhoto(1));
  factNextBtn.addEventListener('click', showNextFact);
  deleteBtn.addEventListener('click', openDeleteConfirm);
  deleteCancelBtn.addEventListener('click', () => {
    if (isDeleting) return;
    resetDeleteConfirm();
    deleteBtn.focus({ preventScroll: true });
  });
  deleteConfirmBtn.addEventListener('click', () => {
    void handleConfirmDelete();
  });

  authService.subscribe((state) => {
    if (state.role !== 'editor') {
      resetDeleteConfirm();
    } else if (!isConfirmingDelete) {
      deleteBtn.hidden = false;
    }
  });

  factTopics.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('.topic-pill');
    if (btn && isTopicFilter(btn.dataset.topic)) {
      selectFactTopic(btn.dataset.topic);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen || isDeleting) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (isConfirmingDelete) {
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
        if (!isOpen || isAnimating || isDeleting || photos.length <= 1) {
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

      if ((passedDistance || passedQuickFlick) && !isAnimating && !isDeleting) {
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
