import type { CatFact, FactCategoryId } from '../../types/album';
import { AFFECTION_FACTS } from './affection';
import { BODY_LANGUAGE_FACTS } from './body-language';
import { FACT_CATEGORIES, FACT_CATEGORY_LIST } from './categories';
import { GINGER_FACTS } from './ginger';
import { MYTHS_FACTS } from './myths';
import { QUIRKS_FACTS } from './quirks';
import { SLEEP_FACTS } from './sleep';
import { STARTER_PET_FACTS } from './starterPetFacts';
import { SUPERPOWERS_FACTS } from './superpowers';
import { TUFTS_FACTS } from './tufts';

export { FACT_CATEGORIES, FACT_CATEGORY_LIST, STARTER_PET_FACTS };

export const FACTS_BY_CATEGORY: Readonly<Record<FactCategoryId, readonly CatFact[]>> = {
  ginger: GINGER_FACTS,
  tufts: TUFTS_FACTS,
  affection: AFFECTION_FACTS,
  sleep: SLEEP_FACTS,
  'body-language': BODY_LANGUAGE_FACTS,
  superpowers: SUPERPOWERS_FACTS,
  quirks: QUIRKS_FACTS,
  myths: MYTHS_FACTS,
};

/**
 * Общий каталог всех научно-популярных фактов.
 * Первые 18 позиций (0..17) сохраняют обратную совместимость со старыми индексами `fact_index` в Supabase.
 */
export const FACTS: readonly CatFact[] = [
  ...GINGER_FACTS.slice(0, 6),
  ...TUFTS_FACTS.slice(0, 5),
  ...AFFECTION_FACTS.slice(0, 7),
  ...GINGER_FACTS.slice(6),
  ...TUFTS_FACTS.slice(5),
  ...AFFECTION_FACTS.slice(7),
  ...SLEEP_FACTS,
  ...BODY_LANGUAGE_FACTS,
  ...SUPERPOWERS_FACTS,
  ...QUIRKS_FACTS,
  ...MYTHS_FACTS,
];
