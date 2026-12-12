import { FACTS, FACT_CATEGORIES } from '../data/facts';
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
  const closeBtn = requireElement<HTMLButtonElement>('lightboxClose');
  const prevBtn = requireElement<HTMLButtonElement>('lightboxPrev');
  const nextBtn = requireElement<HTMLButtonElement>('lightboxNext');
  const img = requireElement<HTMLImageElement>('lightboxImg');
  const counter = requireElement<HTMLDivElement>('lightboxCounter');
  const petChip = requireElement<HTMLSpanElement>('lightboxPet');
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
  let photos: PhotoItem[] = [];
  let currentPhotoIndex = 0;
  let activeCardEl: HTMLButtonElement | null = null;
  let activeFactTopic: FactTopicFilter = 'all';
  let currentFactIndex = 0;
  let touchStartX: number | null = null;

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

  function populate(photoIndex: number, animateSwap: boolean, direction: number): void {
    const photo = photos[photoIndex];
    if (!photo) return;

    currentPhotoIndex = photoIndex;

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
    if (!isOpen || isAnimating) return;
    isAnimating = true;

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
    if (!isOpen || isAnimating || photos.length === 0) return;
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

  factTopics.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('.topic-pill');
    if (btn && isTopicFilter(btn.dataset.topic)) {
      selectFactTopic(btn.dataset.topic);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepPhoto(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepPhoto(-1);
    }
  });

  card.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length === 1) {
        touchStartX = event.touches[0].clientX;
      }
    },
    { passive: true }
  );

  card.addEventListener(
    'touchend',
    (event) => {
      if (touchStartX === null) return;
      const deltaX = event.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(deltaX) > 48) {
        stepPhoto(deltaX < 0 ? 1 : -1);
      }
    },
    { passive: true }
  );

  return { open, close };
}
