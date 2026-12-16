import type { FactCategoryId } from '../types/album';

export const CATEGORY_ICONS: Readonly<Record<FactCategoryId, string>> = {
  ginger:
    '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/><path d="M12 2v3M12 19v3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  tufts:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 19L7.5 4.5L12 10.5L16.5 4.5L19 19C19 20.4 15.9 21.5 12 21.5C8.1 21.5 5 20.4 5 19Z"/></svg>',
  affection:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  sleep:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a.6.6 0 0 0-.7-.7A9.2 9.2 0 1 0 21.2 14.9a.6.6 0 0 0-.7-.7Z"/><path d="M16.8 3.2l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1Z"/></svg>',
  'body-language':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 19c0-4.2 3.5-5 5-8.5 1.1-2.6.6-5.5 2.8-6.7 1.7-.9 3.7.2 3.7 2 0 1.3-.9 2.3-2.1 2.5"/><circle cx="7" cy="19" r="1.8" fill="currentColor" stroke="none"/><path d="M12 18.5h6.5"/></svg>',
  superpowers:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.2 2.2 4.8 13h6.1l-1.3 8.8 9.6-11.4h-6.1l.1-8.2Z"/></svg>',
  quirks:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.2 12 5l7.5 4.2v8.1L12 21.2l-7.5-3.9V9.2Z"/><path d="M4.5 9.2 12 13l7.5-3.8M12 13v8.2"/><path d="M8.2 7.1 15.8 11"/></svg>',
  myths:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.6 15.6 4.4 4.4"/><path d="M10.5 7.4l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1Z" fill="currentColor" stroke="none"/></svg>',
};

export const SPECIAL_PET_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.2l2.1 6.1 6.1 2.1-6.1 2.1L12 18.6l-2.1-6.1-6.1-2.1 6.1-2.1L12 2.2Z"/><circle cx="18.6" cy="5.4" r="1.5"/><circle cx="5.4" cy="17.8" r="1.3"/></svg>';

export const HEART_OUTLINE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5l-1.35-1.23C5.6 14.7 2.5 11.88 2.5 8.45 2.5 5.65 4.7 3.5 7.45 3.5c1.58 0 3.1.74 4.05 1.92a.64.64 0 0 0 1 0c.95-1.18 2.47-1.92 4.05-1.92 2.75 0 4.95 2.15 4.95 4.95 0 3.43-3.1 6.25-8.15 10.82L12 20.5z"/></svg>';

export const HEART_FILLED_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';

export const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>';

export const PAW_STICKER_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><ellipse cx="7" cy="9" rx="2.1" ry="2.8" transform="rotate(-16 7 9)"/><ellipse cx="12" cy="6.6" rx="2.1" ry="3"/><ellipse cx="17" cy="9" rx="2.1" ry="2.8" transform="rotate(16 17 9)"/><path d="M7.2 15.8c0-2.6 2.1-4.5 4.8-4.5s4.8 1.9 4.8 4.5c0 2.1-1.6 3.5-3.4 3.1-.9-.2-1.9-.2-2.8 0-1.8.4-3.4-1-3.4-3.1z"/></svg>';
