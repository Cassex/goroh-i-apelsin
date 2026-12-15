/**
 * Движок пружинных анимаций и FLIP-морфинга (First -> Last -> Invert -> Play)
 * на базе Web Animations API.
 */

const SPRING_BOUNCE = 'cubic-bezier(0.34, 1.48, 0.64, 1)';
const SPRING_SOFT = 'cubic-bezier(0.22, 1.18, 0.36, 1)';
const SMOOTH_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Плавный уход карточек старого альбома перед сменой.
 */
export function animateAlbumExit(
  cards: NodeListOf<HTMLElement> | HTMLElement[],
  direction: number
): Promise<void> {
  if (cards.length === 0 || prefersReducedMotion()) {
    return Promise.resolve();
  }

  const offsetX = direction >= 0 ? -28 : 28;
  const animations = Array.from(cards).map((card, index) => {
    const delay = Math.min(index * 16, 110);
    return card.animate(
      [
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        {
          opacity: 0,
          transform: `translate3d(${offsetX}px, -10px, 0) scale(0.92)`,
        },
      ],
      {
        duration: 210,
        delay,
        easing: 'cubic-bezier(0.4, 0, 1, 1)',
        fill: 'forwards',
      }
    ).finished;
  });

  return Promise.all(animations)
    .then(() => undefined)
    .catch(() => undefined);
}

/**
 * Пружинное каскадное появление карточек нового альбома.
 */
export function animateAlbumEnter(
  cards: NodeListOf<HTMLElement> | HTMLElement[],
  direction: number
): void {
  if (cards.length === 0 || prefersReducedMotion()) {
    return;
  }

  const offsetX = direction >= 0 ? 40 : -40;
  Array.from(cards).forEach((card, index) => {
    const tilt = index % 2 === 0 ? -2.2 : 2.2;
    const delay = Math.min(index * 42, 380);

    card.animate(
      [
        {
          opacity: 0,
          transform: `translate3d(${offsetX}px, 34px, 0) scale(0.86) rotate(${tilt}deg)`,
        },
        {
          opacity: 1,
          transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
        },
      ],
      {
        duration: 580,
        delay,
        easing: SPRING_BOUNCE,
        fill: 'both',
      }
    );
  });
}

/**
 * Настоящий FLIP-морфинг: изображение «вылетает» из миниатюры в сетке
 * прямо на свою позицию в открытом лайтбоксе.
 */
export function morphImageOpen(
  sourceImg: HTMLImageElement | null,
  targetImg: HTMLImageElement | null,
  onFinish?: () => void
): void {
  if (!sourceImg || !targetImg || prefersReducedMotion()) {
    onFinish?.();
    return;
  }

  const first = sourceImg.getBoundingClientRect();
  const last = targetImg.getBoundingClientRect();

  if (!first.width || !last.width) {
    onFinish?.();
    return;
  }

  const clone = document.createElement('img');
  clone.src = targetImg.currentSrc || targetImg.src;
  clone.alt = '';
  clone.className = 'flip-clone';
  clone.style.left = `${first.left}px`;
  clone.style.top = `${first.top}px`;
  clone.style.width = `${first.width}px`;
  clone.style.height = `${first.height}px`;
  clone.style.borderRadius = '18px';
  document.body.appendChild(clone);

  targetImg.classList.add('is-flip-placeholder');

  const anim = clone.animate(
    [
      {
        left: `${first.left}px`,
        top: `${first.top}px`,
        width: `${first.width}px`,
        height: `${first.height}px`,
        borderRadius: '18px',
        boxShadow: '0 14px 30px rgba(154, 114, 168, 0.2)',
      },
      {
        left: `${last.left}px`,
        top: `${last.top}px`,
        width: `${last.width}px`,
        height: `${last.height}px`,
        borderRadius: '18px',
        boxShadow: '0 24px 56px rgba(62, 44, 77, 0.28)',
      },
    ],
    {
      duration: 460,
      easing: SPRING_SOFT,
      fill: 'forwards',
    }
  );

  anim.onfinish = () => {
    targetImg.classList.remove('is-flip-placeholder');
    clone.remove();
    onFinish?.();
  };
}

/**
 * Обратный FLIP-морфинг: изображение плавно возвращается из лайтбокса в карточку сетки.
 */
export function morphImageClose(
  sourceImg: HTMLImageElement | null,
  destImg: HTMLImageElement | null,
  onFinish?: () => void
): void {
  if (!sourceImg || !destImg || prefersReducedMotion()) {
    onFinish?.();
    return;
  }

  const first = sourceImg.getBoundingClientRect();
  const last = destImg.getBoundingClientRect();

  const isDestVisible =
    last.width > 0 && last.bottom > -80 && last.top < window.innerHeight + 80;

  if (!first.width || !isDestVisible) {
    onFinish?.();
    return;
  }

  const clone = document.createElement('img');
  clone.src = sourceImg.currentSrc || sourceImg.src;
  clone.alt = '';
  clone.className = 'flip-clone';
  clone.style.left = `${first.left}px`;
  clone.style.top = `${first.top}px`;
  clone.style.width = `${first.width}px`;
  clone.style.height = `${first.height}px`;
  clone.style.borderRadius = '18px';
  document.body.appendChild(clone);

  sourceImg.classList.add('is-flip-placeholder');

  const anim = clone.animate(
    [
      {
        left: `${first.left}px`,
        top: `${first.top}px`,
        width: `${first.width}px`,
        height: `${first.height}px`,
        borderRadius: '18px',
        opacity: 1,
      },
      {
        left: `${last.left}px`,
        top: `${last.top}px`,
        width: `${last.width}px`,
        height: `${last.height}px`,
        borderRadius: '18px',
        opacity: 1,
      },
    ],
    {
      duration: 360,
      easing: SMOOTH_OUT,
      fill: 'forwards',
    }
  );

  anim.onfinish = () => {
    sourceImg.classList.remove('is-flip-placeholder');
    clone.remove();
    onFinish?.();
  };
}

/**
 * Направленная пружинная смена фото внутри лайтбокса.
 */
export function animateSlideSwap(element: HTMLElement | null, direction: number): void {
  if (!element || prefersReducedMotion()) return;
  const startX = direction >= 0 ? 48 : -48;
  element.animate(
    [
      { opacity: 0.25, transform: `translate3d(${startX}px, 0, 0) scale(0.94)` },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
    ],
    {
      duration: 380,
      easing: SPRING_SOFT,
    }
  );
}

/**
 * Плавная смена текста интересного факта.
 */
export function animateFactSwap(element: HTMLElement | null): void {
  if (!element || prefersReducedMotion()) return;
  element.animate(
    [
      { opacity: 0, transform: 'translateY(10px) scale(0.98)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' },
    ],
    {
      duration: 340,
      easing: SPRING_SOFT,
    }
  );
}

/**
 * Особая праздничная анимация выпадения редкой «Особенности» Гороха или Апельсина:
 * упругий импульс карточки, перламутровый блик и мягкий влёт текста.
 */
export function animateSpecialFactReveal(
  panelEl: HTMLElement | null,
  bodyEl: HTMLElement | null
): void {
  if (prefersReducedMotion()) return;

  if (panelEl) {
    panelEl.classList.remove('is-special-shimmer');
    void panelEl.offsetWidth;
    panelEl.classList.add('is-special-shimmer');

    panelEl.animate(
      [
        { transform: 'scale(0.972)' },
        { transform: 'scale(1.018)', offset: 0.48 },
        { transform: 'scale(1)' },
      ],
      {
        duration: 560,
        easing: SPRING_BOUNCE,
      }
    );
  }

  if (bodyEl) {
    bodyEl.animate(
      [
        { opacity: 0, transform: 'translateY(14px) scale(0.96)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ],
      {
        duration: 460,
        easing: SPRING_BOUNCE,
      }
    );
  }
}

/**
 * Усиленная золотисто-розовая россыпь искорок и звёздочек для редкой «Особенности котика».
 */
export function spawnSpecialSparkles(anchorEl: HTMLElement | null): void {
  if (!anchorEl || prefersReducedMotion()) return;
  const rect = anchorEl.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;
  const colors = ['#ffb347', '#ff7fb8', '#ffd166', '#9cd4ff', '#f79ad3', '#ffe082'];

  for (let i = 0; i < 15; i++) {
    const particle = document.createElement('span');
    const isStar = i % 3 === 0;
    const size = isStar ? 12 + (i % 2) * 3 : 6 + (i % 3) * 2;
    particle.style.position = 'fixed';
    particle.style.left = `${originX}px`;
    particle.style.top = `${originY}px`;
    particle.style.width = `${size}px`;
    particle.style.height = `${size}px`;
    particle.style.pointerEvents = 'none';
    particle.style.zIndex = '260';

    if (isStar) {
      particle.innerHTML =
        '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z"/></svg>';
      particle.style.color = colors[i % colors.length];
    } else {
      particle.style.borderRadius = '50%';
      particle.style.background = colors[i % colors.length];
    }

    document.body.appendChild(particle);

    const angle = (Math.PI * 2 * i) / 15 + (Math.random() * 0.35 - 0.175);
    const distance = 36 + Math.random() * 44;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 14;
    const spin = isStar ? (i % 2 === 0 ? 110 : -110) : 0;

    const anim = particle.animate(
      [
        { opacity: 1, transform: 'translate(-50%, -50%) scale(0.35) rotate(0deg)' },
        {
          opacity: 1,
          transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.55}px)) scale(1.15) rotate(${spin * 0.5}deg)`,
          offset: 0.45,
        },
        {
          opacity: 0,
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.6) rotate(${spin}deg)`,
        },
      ],
      {
        duration: 720,
        easing: SMOOTH_OUT,
        fill: 'forwards',
      }
    );
    anim.onfinish = () => particle.remove();
  }
}

/**
 * Россыпь пастельных искорок при клике на переключатели.
 */
export function spawnSparkles(anchorEl: HTMLElement | null): void {
  if (!anchorEl || prefersReducedMotion()) return;
  const rect = anchorEl.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;
  const colors = ['#ff8ec0', '#7bc8ff', '#f9a8d4', '#93c5fd', '#fbbf24'];

  for (let i = 0; i < 7; i++) {
    const dot = document.createElement('span');
    dot.style.position = 'fixed';
    dot.style.left = `${originX}px`;
    dot.style.top = `${originY}px`;
    dot.style.width = `${6 + (i % 3) * 2}px`;
    dot.style.height = dot.style.width;
    dot.style.borderRadius = '50%';
    dot.style.background = colors[i % colors.length];
    dot.style.pointerEvents = 'none';
    dot.style.zIndex = '250';
    document.body.appendChild(dot);

    const angle = (Math.PI * 2 * i) / 7 + (Math.random() * 0.4 - 0.2);
    const distance = 26 + Math.random() * 26;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 8;

    const anim = dot.animate(
      [
        { opacity: 1, transform: 'translate(-50%, -50%) scale(0.4)' },
        {
          opacity: 0,
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.2)`,
        },
      ],
      {
        duration: 540,
        easing: SMOOTH_OUT,
        fill: 'forwards',
      }
    );
    anim.onfinish = () => dot.remove();
  }
}
