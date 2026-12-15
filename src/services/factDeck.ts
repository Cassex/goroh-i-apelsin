import { FACTS, FACTS_BY_CATEGORY, FACT_CATEGORIES } from '../data/facts';
import type {
  AlbumId,
  CatFact,
  DisplayFact,
  FactCategoryId,
  FactTopicSelection,
  PetFact,
  PhotoItem,
} from '../types/album';

const SEEN_GENERAL_STORAGE_KEY = 'goroh_apelsin_seen_facts_v1';
const SEEN_PET_STORAGE_KEY = 'goroh_apelsin_seen_pet_facts_v1';
const DISCOVERED_PET_STORAGE_KEY = 'goroh_apelsin_discovered_pet_facts_v1';
const PET_UNLOCKED_STORAGE_KEY = 'goroh_apelsin_pet_fact_unlocked_v1';
const FAVORITES_STORAGE_KEY = 'goroh_apelsin_fav_facts_v1';

const PET_FACT_DROP_CHANCE = 0.15;
const MIN_GENERAL_BETWEEN_PET_DROPS = 2;

export interface TopicFactPosition {
  readonly index: number;
  readonly total: number;
  readonly topicLabel: string;
}

export function getDisplayFactKey(item: DisplayFact): string {
  return item.kind === 'general' ? `general:${item.fact.id}` : `pet:${item.fact.id}`;
}

export function getTopicFactPosition(fact: CatFact): TopicFactPosition {
  const list = FACTS_BY_CATEGORY[fact.category];
  const idx = list.findIndex((item) => item.id === fact.id);
  return {
    index: idx >= 0 ? idx + 1 : 1,
    total: list.length,
    topicLabel: FACT_CATEGORIES[fact.category].shortLabel,
  };
}

function readStringSet(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function writeStringSet(key: string, values: Set<string>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(values)));
  } catch {
    // Игнорируем ограничения квоты / приватного режима браузера
  }
}

function readUnlockedFlag(): boolean {
  try {
    return window.localStorage.getItem(PET_UNLOCKED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeUnlockedFlag(): void {
  try {
    window.localStorage.setItem(PET_UNLOCKED_STORAGE_KEY, '1');
  } catch {
    // Игнорируем ограничения приватного режима
  }
}

function pickRandom<T>(items: readonly T[]): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(Math.random() * items.length)] ?? null;
}

function getEligiblePetFacts(petFacts: readonly PetFact[], album: AlbumId): PetFact[] {
  if (petFacts.length === 0) return [];
  if (album === 'both') return [...petFacts];

  const matching = petFacts.filter((item) => item.petScope === album || item.petScope === 'both');
  return matching.length > 0 ? matching : [...petFacts];
}

export interface FactHistoryEntry {
  readonly item: DisplayFact;
  readonly selection: FactTopicSelection;
}

export interface FactDeckController {
  setPetFacts(items: readonly PetFact[]): void;
  getPetFacts(): readonly PetFact[];
  isPetFactUnlocked(): boolean;
  isPetFactDiscovered(petFactId: string): boolean;
  markPetFactDiscovered(petFactId: string): void;
  getInitialFactForPhoto(photo: PhotoItem): DisplayFact;
  pickNextFact(
    selection: FactTopicSelection,
    album: AlbumId,
    currentKey: string | null
  ): { item: DisplayFact | null; newlyUnlockedPetEditor: boolean };
  pickFirstForSelection(
    selection: FactTopicSelection,
    album: AlbumId,
    currentKey: string | null
  ): DisplayFact | null;
  resetHistory(initial: DisplayFact, selection: FactTopicSelection): void;
  pushHistory(item: DisplayFact, selection: FactTopicSelection): void;
  canGoBack(): boolean;
  goBack(): FactHistoryEntry | null;
  isFavorite(item: DisplayFact): boolean;
  toggleFavorite(item: DisplayFact): boolean;
  getFavoritesCount(): number;
  getFavoriteItems(): DisplayFact[];
}

export function createFactDeck(initialPetFacts: readonly PetFact[] = []): FactDeckController {
  let petFacts: PetFact[] = [...initialPetFacts];
  const seenGeneralCycle = readStringSet(SEEN_GENERAL_STORAGE_KEY);
  const seenPetCycle = readStringSet(SEEN_PET_STORAGE_KEY);
  const discoveredPetIds = readStringSet(DISCOVERED_PET_STORAGE_KEY);
  // Объединяем с уже просмотренными из цикла, чтобы ничего не потерялось
  if (seenPetCycle.size > 0) {
    let added = false;
    seenPetCycle.forEach((id) => {
      if (!discoveredPetIds.has(id)) {
        discoveredPetIds.add(id);
        added = true;
      }
    });
    if (added) {
      writeStringSet(DISCOVERED_PET_STORAGE_KEY, discoveredPetIds);
    }
  }
  const favoriteKeys = readStringSet(FAVORITES_STORAGE_KEY);
  let petFactUnlocked = readUnlockedFlag();

  let generalSinceLastPetDrop = MIN_GENERAL_BETWEEN_PET_DROPS;
  let lastPetFactId: string | null = null;
  let history: FactHistoryEntry[] = [];
  let historyCursor = -1;

  const generalById = new Map<string, CatFact>(FACTS.map((fact) => [fact.id, fact]));

  function setPetFacts(items: readonly PetFact[]): void {
    petFacts = [...items];
  }

  function getPetFacts(): readonly PetFact[] {
    return petFacts;
  }

  function isPetFactUnlocked(): boolean {
    return petFactUnlocked;
  }

  function isPetFactDiscovered(petFactId: string): boolean {
    return discoveredPetIds.has(petFactId);
  }

  function markPetFactDiscovered(petFactId: string): void {
    if (discoveredPetIds.has(petFactId)) return;
    discoveredPetIds.add(petFactId);
    writeStringSet(DISCOVERED_PET_STORAGE_KEY, discoveredPetIds);
  }

  function markGeneralSeen(factId: string): void {
    seenGeneralCycle.add(factId);
    writeStringSet(SEEN_GENERAL_STORAGE_KEY, seenGeneralCycle);
  }

  function pickFromGeneralPool(pool: readonly CatFact[], currentKey: string | null): CatFact | null {
    if (pool.length === 0) return null;

    let candidates = pool.filter(
      (fact) => !seenGeneralCycle.has(fact.id) && `general:${fact.id}` !== currentKey
    );

    if (candidates.length === 0) {
      // Все факты этого пула просмотрены — начинаем свежий цикл только для них
      pool.forEach((fact) => seenGeneralCycle.delete(fact.id));
      candidates = pool.filter((fact) => `general:${fact.id}` !== currentKey);
      if (candidates.length === 0) {
        candidates = [...pool];
      }
    }

    const chosen = pickRandom(candidates);
    if (chosen) {
      markGeneralSeen(chosen.id);
    }
    return chosen;
  }

  function pickFromPetPool(album: AlbumId, currentKey: string | null): PetFact | null {
    const eligible = getEligiblePetFacts(petFacts, album);
    if (eligible.length === 0) return null;

    let candidates = eligible.filter(
      (item) => !seenPetCycle.has(item.id) && `pet:${item.id}` !== currentKey
    );

    if (candidates.length === 0) {
      // Все подходящие особенности просмотрены — начинаем свежий цикл, не повторяя последнюю
      eligible.forEach((item) => seenPetCycle.delete(item.id));
      writeStringSet(SEEN_PET_STORAGE_KEY, seenPetCycle);
      candidates = eligible.filter(
        (item) => `pet:${item.id}` !== currentKey && item.id !== lastPetFactId
      );
      if (candidates.length === 0) {
        candidates = [...eligible];
      }
    }

    const chosen = pickRandom(candidates);
    if (chosen) {
      seenPetCycle.add(chosen.id);
      writeStringSet(SEEN_PET_STORAGE_KEY, seenPetCycle);
      markPetFactDiscovered(chosen.id);
      lastPetFactId = chosen.id;
    }
    return chosen;
  }

  function getFavoriteItems(): DisplayFact[] {
    const petById = new Map<string, PetFact>(petFacts.map((item) => [item.id, item]));
    const items: DisplayFact[] = [];

    favoriteKeys.forEach((key) => {
      if (key.startsWith('general:')) {
        const fact = generalById.get(key.slice(8));
        if (fact) items.push({ kind: 'general', fact });
      } else if (key.startsWith('pet:')) {
        const petFact = petById.get(key.slice(4));
        if (petFact) items.push({ kind: 'pet', fact: petFact });
      }
    });

    return items;
  }

  function getInitialFactForPhoto(photo: PhotoItem): DisplayFact {
    const safeIdx = ((photo.factIndex % FACTS.length) + FACTS.length) % FACTS.length;
    const fact = FACTS[safeIdx] ?? FACTS[0];
    markGeneralSeen(fact.id);
    generalSinceLastPetDrop = MIN_GENERAL_BETWEEN_PET_DROPS;
    return { kind: 'general', fact };
  }

  function pickFirstForSelection(
    selection: FactTopicSelection,
    _album: AlbumId,
    currentKey: string | null
  ): DisplayFact | null {
    if (selection === 'favorites') {
      const favs = getFavoriteItems();
      if (favs.length === 0) return null;
      const nonCurrent = favs.filter((item) => getDisplayFactKey(item) !== currentKey);
      return nonCurrent[0] ?? favs[0] ?? null;
    }

    const pool: readonly CatFact[] =
      selection === 'random' ? FACTS : FACTS_BY_CATEGORY[selection as FactCategoryId];
    const chosen = pickFromGeneralPool(pool, currentKey);
    if (!chosen) return null;
    generalSinceLastPetDrop += 1;
    return { kind: 'general', fact: chosen };
  }

  function pickNextFact(
    selection: FactTopicSelection,
    album: AlbumId,
    currentKey: string | null
  ): { item: DisplayFact | null; newlyUnlockedPetEditor: boolean } {
    if (selection === 'favorites') {
      const favs = getFavoriteItems();
      if (favs.length === 0) return { item: null, newlyUnlockedPetEditor: false };
      if (favs.length === 1) return { item: favs[0], newlyUnlockedPetEditor: false };

      const currentIdx = favs.findIndex((item) => getDisplayFactKey(item) === currentKey);
      const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % favs.length : 0;
      return { item: favs[nextIdx] ?? favs[0], newlyUnlockedPetEditor: false };
    }

    // 15% шанс выпадения редкой «Особенности» при соблюдении кулдауна
    const eligiblePets = getEligiblePetFacts(petFacts, album);
    const canRollPetFact =
      eligiblePets.length > 0 && generalSinceLastPetDrop >= MIN_GENERAL_BETWEEN_PET_DROPS;

    if (canRollPetFact && Math.random() < PET_FACT_DROP_CHANCE) {
      const petFact = pickFromPetPool(album, currentKey);
      if (petFact) {
        generalSinceLastPetDrop = 0;
        let newlyUnlockedPetEditor = false;
        if (!petFactUnlocked) {
          petFactUnlocked = true;
          writeUnlockedFlag();
          newlyUnlockedPetEditor = true;
        }
        return {
          item: { kind: 'pet', fact: petFact },
          newlyUnlockedPetEditor,
        };
      }
    }

    const pool: readonly CatFact[] =
      selection === 'random' ? FACTS : FACTS_BY_CATEGORY[selection as FactCategoryId];
    const generalFact = pickFromGeneralPool(pool, currentKey);
    if (!generalFact) {
      return { item: null, newlyUnlockedPetEditor: false };
    }

    generalSinceLastPetDrop += 1;
    return {
      item: { kind: 'general', fact: generalFact },
      newlyUnlockedPetEditor: false,
    };
  }

  function resetHistory(initial: DisplayFact, selection: FactTopicSelection): void {
    history = [{ item: initial, selection }];
    historyCursor = 0;
  }

  function pushHistory(item: DisplayFact, selection: FactTopicSelection): void {
    if (historyCursor < history.length - 1) {
      history = history.slice(0, historyCursor + 1);
    }
    history.push({ item, selection });
    if (history.length > 60) {
      history.shift();
    }
    historyCursor = history.length - 1;
  }

  function canGoBack(): boolean {
    return historyCursor > 0;
  }

  function goBack(): FactHistoryEntry | null {
    if (historyCursor <= 0) return null;
    historyCursor -= 1;
    return history[historyCursor] ?? null;
  }

  function isFavorite(item: DisplayFact): boolean {
    return favoriteKeys.has(getDisplayFactKey(item));
  }

  function toggleFavorite(item: DisplayFact): boolean {
    const key = getDisplayFactKey(item);
    let nextState: boolean;
    if (favoriteKeys.has(key)) {
      favoriteKeys.delete(key);
      nextState = false;
    } else {
      favoriteKeys.add(key);
      nextState = true;
    }
    writeStringSet(FAVORITES_STORAGE_KEY, favoriteKeys);
    return nextState;
  }

  function getFavoritesCount(): number {
    return getFavoriteItems().length;
  }

  return {
    setPetFacts,
    getPetFacts,
    isPetFactUnlocked,
    isPetFactDiscovered,
    markPetFactDiscovered,
    getInitialFactForPhoto,
    pickNextFact,
    pickFirstForSelection,
    resetHistory,
    pushHistory,
    canGoBack,
    goBack,
    isFavorite,
    toggleFavorite,
    getFavoritesCount,
    getFavoriteItems,
  };
}
