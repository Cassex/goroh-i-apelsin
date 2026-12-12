import type { FactCategoryId } from '../types/album';

export const CATEGORY_ICONS: Readonly<Record<FactCategoryId, string>> = {
  ginger:
    '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/><path d="M12 2v3M12 19v3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  tufts:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 19L7.5 4.5L12 10.5L16.5 4.5L19 19C19 20.4 15.9 21.5 12 21.5C8.1 21.5 5 20.4 5 19Z"/></svg>',
  affection:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
};

export const PAW_STICKER_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><ellipse cx="7" cy="9" rx="2.1" ry="2.8" transform="rotate(-16 7 9)"/><ellipse cx="12" cy="6.6" rx="2.1" ry="3"/><ellipse cx="17" cy="9" rx="2.1" ry="2.8" transform="rotate(16 17 9)"/><path d="M7.2 15.8c0-2.6 2.1-4.5 4.8-4.5s4.8 1.9 4.8 4.5c0 2.1-1.6 3.5-3.4 3.1-.9-.2-1.9-.2-2.8 0-1.8.4-3.4-1-3.4-3.1z"/></svg>';
