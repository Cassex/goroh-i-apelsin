import titleSystemPromptRaw from '../../prompts/title-system-prompt.md?raw';
import captionSystemPromptRaw from '../../prompts/caption-system-prompt.md?raw';
import type { AlbumId } from '../types/album';

export const TITLE_SYSTEM_PROMPT = titleSystemPromptRaw.trim();
export const CAPTION_SYSTEM_PROMPT = captionSystemPromptRaw.trim();

export interface TitleUserPromptInput {
  readonly album: AlbumId;
  readonly pet: string;
  readonly visualNotes?: string;
  readonly avoidTitles?: readonly string[];
}

export interface CaptionUserPromptInput {
  readonly album: AlbumId;
  readonly pet: string;
  readonly title?: string;
  readonly visualNotes?: string;
}

/**
 * Рекомендуемые параметры генерации для лёгких/быстрых моделей по API
 * (баланс между живостью текста и строгим соблюдением формата).
 */
export const AI_TEXT_PRESETS = {
  title: {
    temperature: 0.75,
    topP: 0.9,
    maxTokens: 40,
  },
  caption: {
    temperature: 0.7,
    topP: 0.9,
    maxTokens: 110,
  },
} as const;

const ALBUM_LABELS: Readonly<Record<AlbumId, string>> = {
  goroh: 'Горох',
  apelsin: 'Апельсин',
  both: 'Горох и Апельсин',
};

/**
 * Формирует компактный user-промпт для генерации Названия по фото (и/или заметке).
 */
export function buildTitleUserPrompt(input: TitleUserPromptInput): string {
  const lines = [
    `Альбом: «${ALBUM_LABELS[input.album]}»`,
    `Кто в кадре: ${input.pet}`,
  ];

  if (input.visualNotes?.trim()) {
    lines.push(`Что происходит на фото: ${input.visualNotes.trim()}`);
  } else {
    lines.push('Посмотри на прикреплённое фото и придумай живое короткое название.');
  }

  if (input.avoidTitles && input.avoidTitles.length > 0) {
    lines.push(`Не повторяй эти названия: ${input.avoidTitles.slice(0, 10).join('; ')}`);
  }

  lines.push('Верни только одно название (2–5 слов, без точки в конце и без пояснений).');
  return lines.join('\n');
}

/**
 * Формирует компактный user-промпт для генерации Описания по фото и выбранному названию.
 */
export function buildCaptionUserPrompt(input: CaptionUserPromptInput): string {
  const lines = [
    `Альбом: «${ALBUM_LABELS[input.album]}»`,
    `Кто в кадре: ${input.pet}`,
  ];

  if (input.title?.trim()) {
    lines.push(`Название фото (не повторяй его дословно, а дополни): ${input.title.trim()}`);
  }

  if (input.visualNotes?.trim()) {
    lines.push(`Детали кадра: ${input.visualNotes.trim()}`);
  } else {
    lines.push('Посмотри на прикреплённое фото и напиши тёплое живое описание.');
  }

  lines.push('Верни ровно 1 предложение без вводных слов и без эмодзи.');
  return lines.join('\n');
}

/**
 * Страховка для ответов слабых моделей: убирает случайные префиксы
 * («Название:», «Описание:»), лишние кавычки, переносы строк и точку у названия.
 */
export function sanitizeGeneratedText(raw: string, kind: 'title' | 'caption'): string {
  let cleaned = raw
    .replace(/\r?\n+/g, ' ')
    .replace(/^(название|заголовок|описание|подпись|вариант)\s*:\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Снимаем внешние прямые кавычки, если модель обернула ими весь ответ
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (kind === 'title') {
    cleaned = cleaned.replace(/\.+$/, '').trim();
  } else if (cleaned.length > 0 && !/[.!?…]$/.test(cleaned)) {
    cleaned = `${cleaned}.`;
  }

  return cleaned;
}
