import type { FactCategoryId, FactCategoryMeta } from '../../types/album';

export const FACT_CATEGORIES: Readonly<Record<FactCategoryId, FactCategoryMeta>> = {
  ginger: {
    id: 'ginger',
    label: 'Факт о рыжих котах',
    shortLabel: 'Рыжие коты',
    accent: 'peach',
  },
  tufts: {
    id: 'tufts',
    label: 'Секрет кисточек и ушек',
    shortLabel: 'Кисточки и ушки',
    accent: 'sky',
  },
  affection: {
    id: 'affection',
    label: 'Любовь и привязанность',
    shortLabel: 'Привязанность',
    accent: 'pink',
  },
  sleep: {
    id: 'sleep',
    label: 'Сон и смешные позы',
    shortLabel: 'Сон и позы',
    accent: 'lavender',
  },
  'body-language': {
    id: 'body-language',
    label: 'Язык тела и хвоста',
    shortLabel: 'Язык тела',
    accent: 'mint',
  },
  superpowers: {
    id: 'superpowers',
    label: 'Кошачьи суперспособности',
    shortLabel: 'Суперспособности',
    accent: 'periwinkle',
  },
  quirks: {
    id: 'quirks',
    label: 'Привычки и чудачества',
    shortLabel: 'Чудачества',
    accent: 'butter',
  },
  myths: {
    id: 'myths',
    label: 'Мифы и наука',
    shortLabel: 'Мифы и наука',
    accent: 'coral',
  },
};

export const FACT_CATEGORY_LIST: readonly FactCategoryMeta[] = [
  FACT_CATEGORIES.ginger,
  FACT_CATEGORIES.tufts,
  FACT_CATEGORIES.affection,
  FACT_CATEGORIES.sleep,
  FACT_CATEGORIES['body-language'],
  FACT_CATEGORIES.superpowers,
  FACT_CATEGORIES.quirks,
  FACT_CATEGORIES.myths,
];
