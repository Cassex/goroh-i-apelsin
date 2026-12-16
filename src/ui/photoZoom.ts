export interface PhotoZoomController {
  open(src: string, alt: string, returnFocusEl?: HTMLElement | null): void;
  close(immediate?: boolean): void;
  isOpen(): boolean;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4.5;
const ZOOM_STEP = 1.4;
const DRAG_THRESHOLD_PX = 6;

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Required DOM element #${id} not found`);
  }
  return el as T;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function initPhotoZoom(): PhotoZoomController {
  const viewer = requireElement<HTMLDivElement>('photoZoomViewer');
  const stage = requireElement<HTMLDivElement>('photoZoomStage');
  const img = requireElement<HTMLImageElement>('photoZoomImg');
  const closeBtn = requireElement<HTMLButtonElement>('photoZoomClose');
  const controls = requireElement<HTMLDivElement>('photoZoomControls');
  const zoomOutBtn = requireElement<HTMLButtonElement>('photoZoomOutBtn');
  const zoomResetBtn = requireElement<HTMLButtonElement>('photoZoomResetBtn');
  const zoomInBtn = requireElement<HTMLButtonElement>('photoZoomInBtn');

  let openState = false;
  let closeTimer: number | null = null;
  let restoreFocusEl: HTMLElement | null = null;

  let scale = MIN_SCALE;
  let tx = 0;
  let ty = 0;

  const activePointers = new Map<number, { x: number; y: number }>();
  let gestureMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartTx = 0;
  let dragStartTy = 0;
  let pinchStartDist = 0;
  let pinchStartScale = MIN_SCALE;
  let prevMidX = 0;
  let prevMidY = 0;

  function syncControls(): void {
    const isZoomed = scale > MIN_SCALE + 0.01;
    zoomOutBtn.disabled = !isZoomed;
    zoomResetBtn.disabled = !isZoomed;
    zoomInBtn.disabled = scale >= MAX_SCALE - 0.01;
    zoomResetBtn.textContent = `${Math.round(scale * 100)}%`;
    stage.classList.toggle('is-zoomed', isZoomed);
  }

  function clampTranslation(): void {
    if (scale <= MIN_SCALE + 0.005) {
      scale = MIN_SCALE;
      tx = 0;
      ty = 0;
      return;
    }

    const baseW = img.offsetWidth;
    const baseH = img.offsetHeight;
    const vw = stage.clientWidth;
    const vh = stage.clientHeight;

    const maxTx = Math.max(0, (baseW * scale - vw) / 2);
    const maxTy = Math.max(0, (baseH * scale - vh) / 2);

    tx = Math.max(-maxTx, Math.min(maxTx, tx));
    ty = Math.max(-maxTy, Math.min(maxTy, ty));
  }

  function applyTransform(): void {
    img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    syncControls();
  }

  function resetTransform(animate = false): void {
    if (animate && !prefersReducedMotion()) {
      img.classList.add('is-transitioning');
    } else {
      img.classList.remove('is-transitioning');
    }
    scale = MIN_SCALE;
    tx = 0;
    ty = 0;
    applyTransform();
  }

  function zoomAtPoint(nextScale: number, clientX: number, clientY: number, animate = false): void {
    const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
    if (animate && !prefersReducedMotion()) {
      img.classList.add('is-transitioning');
    } else {
      img.classList.remove('is-transitioning');
    }

    if (clampedScale <= MIN_SCALE + 0.005) {
      scale = MIN_SCALE;
      tx = 0;
      ty = 0;
      applyTransform();
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    const ox = clientX - (stageRect.left + stageRect.width / 2);
    const oy = clientY - (stageRect.top + stageRect.height / 2);
    const ratio = clampedScale / scale;

    tx = ox - (ox - tx) * ratio;
    ty = oy - (oy - ty) * ratio;
    scale = clampedScale;
    clampTranslation();
    applyTransform();
  }

  function zoomCentered(nextScale: number): void {
    const stageRect = stage.getBoundingClientRect();
    zoomAtPoint(
      nextScale,
      stageRect.left + stageRect.width / 2,
      stageRect.top + stageRect.height / 2,
      true
    );
  }

  function open(src: string, alt: string, returnFocusEl: HTMLElement | null = null): void {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }

    restoreFocusEl = returnFocusEl;
    activePointers.clear();
    gestureMoved = false;
    stage.classList.remove('is-grabbing');

    img.src = src;
    img.alt = alt;
    resetTransform(false);

    openState = true;
    viewer.hidden = false;
    requestAnimationFrame(() => {
      if (!openState) return;
      viewer.classList.add('is-open');
      closeBtn.focus({ preventScroll: true });
    });
  }

  function close(immediate = false): void {
    if (!openState) return;
    openState = false;
    activePointers.clear();
    gestureMoved = false;
    stage.classList.remove('is-grabbing');
    viewer.classList.remove('is-open');

    const finalize = (): void => {
      closeTimer = null;
      if (openState) return;
      viewer.hidden = true;
      resetTransform(false);
      if (restoreFocusEl && restoreFocusEl.isConnected) {
        restoreFocusEl.focus({ preventScroll: true });
      }
      restoreFocusEl = null;
    };

    if (immediate || prefersReducedMotion()) {
      finalize();
    } else {
      closeTimer = window.setTimeout(finalize, 220);
    }
  }

  function isOpen(): boolean {
    return openState;
  }

  // Жесты: пинч двумя пальцами, перетаскивание при зуме, выход по клику/тапу за границу изображения
  stage.addEventListener('pointerdown', (event) => {
    if (!openState) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      // Игнорируем, если браузер не поддерживает захват указателя для этого события
    }

    if (activePointers.size === 1) {
      gestureMoved = false;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      dragStartTx = tx;
      dragStartTy = ty;
      if (scale > MIN_SCALE + 0.01) {
        stage.classList.add('is-grabbing');
      }
    } else if (activePointers.size === 2) {
      gestureMoved = true;
      stage.classList.remove('is-grabbing');
      img.classList.remove('is-transitioning');
      const [p1, p2] = Array.from(activePointers.values());
      pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchStartScale = scale;
      prevMidX = (p1.x + p2.x) / 2;
      prevMidY = (p1.y + p2.y) / 2;
    }
  });

  stage.addEventListener('pointermove', (event) => {
    if (!openState || !activePointers.has(event.pointerId)) return;
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointers.size >= 2) {
      const [p1, p2] = Array.from(activePointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      tx += midX - prevMidX;
      ty += midY - prevMidY;
      prevMidX = midX;
      prevMidY = midY;

      if (pinchStartDist > 10) {
        zoomAtPoint(pinchStartScale * (dist / pinchStartDist), midX, midY, false);
      } else {
        clampTranslation();
        applyTransform();
      }
      return;
    }

    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (!gestureMoved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      gestureMoved = true;
    }

    if (scale > MIN_SCALE + 0.01) {
      img.classList.remove('is-transitioning');
      tx = dragStartTx + dx;
      ty = dragStartTy + dy;
      clampTranslation();
      applyTransform();
    }
  });

  const handlePointerEnd = (event: PointerEvent): void => {
    if (!activePointers.has(event.pointerId)) return;
    activePointers.delete(event.pointerId);

    try {
      if (stage.hasPointerCapture(event.pointerId)) {
        stage.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Игнорируем ошибку освобождения захвата
    }

    if (activePointers.size === 1) {
      // Плавный переход с пинча двумя пальцами на перетаскивание одним пальцем без рывка
      const [remaining] = Array.from(activePointers.values());
      dragStartX = remaining.x;
      dragStartY = remaining.y;
      dragStartTx = tx;
      dragStartTy = ty;
      gestureMoved = true;
      return;
    }

    if (activePointers.size === 0) {
      stage.classList.remove('is-grabbing');
      const wasTap = event.type === 'pointerup' && !gestureMoved;
      gestureMoved = false;

      if (wasTap && openState) {
        // Тап по самому изображению ничего не делает; нажатие за его границу закрывает просмотр
        const imgRect = img.getBoundingClientRect();
        const isInsideImg =
          event.clientX >= imgRect.left &&
          event.clientX <= imgRect.right &&
          event.clientY >= imgRect.top &&
          event.clientY <= imgRect.bottom;
        if (!isInsideImg) {
          close();
        }
      }
    }
  };

  stage.addEventListener('pointerup', handlePointerEnd);
  stage.addEventListener('pointercancel', handlePointerEnd);

  // Колесо мыши и пинч на трекпаде
  stage.addEventListener(
    'wheel',
    (event) => {
      if (!openState) return;
      event.preventDefault();
      const sensitivity = event.ctrlKey ? 0.01 : 0.0022;
      const factor = Math.exp(-event.deltaY * sensitivity);
      zoomAtPoint(scale * factor, event.clientX, event.clientY, false);
    },
    { passive: false }
  );

  // Кнопки управления и закрытия
  closeBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
  });

  controls.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
  });

  zoomInBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    zoomCentered(scale * ZOOM_STEP);
  });

  zoomOutBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    zoomCentered(scale / ZOOM_STEP);
  });

  zoomResetBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    resetTransform(true);
  });

  // Клавиатура: Esc закрывает просмотр, + / - / 0 управляют масштабом
  document.addEventListener('keydown', (event) => {
    if (!openState) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      event.stopImmediatePropagation();
      zoomCentered(scale * ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      event.stopImmediatePropagation();
      zoomCentered(scale / ZOOM_STEP);
    } else if (event.key === '0') {
      event.preventDefault();
      event.stopImmediatePropagation();
      resetTransform(true);
    }
  });

  window.addEventListener('resize', () => {
    if (!openState) return;
    clampTranslation();
    applyTransform();
  });

  return { open, close, isOpen };
}
