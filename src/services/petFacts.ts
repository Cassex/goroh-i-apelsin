import { STARTER_PET_FACTS } from '../data/facts';
import { authService } from './auth';
import { supabase } from './supabase';
import type { AlbumId, PetFact } from '../types/album';

interface PetFactRow {
  id: string;
  pet_scope: AlbumId;
  title: string;
  text: string;
  created_at: string;
  updated_at: string;
}

export interface PetFactInput {
  readonly petScope: AlbumId;
  readonly title: string;
  readonly text: string;
}

export interface FetchPetFactsResult {
  readonly items: PetFact[];
  readonly isFallback: boolean;
}

function mapRowToPetFact(row: PetFactRow): PetFact {
  return {
    id: row.id,
    petScope: row.pet_scope,
    title: row.title,
    text: row.text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatPetFactError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('row-level security') ||
    lower.includes('permission') ||
    lower.includes('not authorized') ||
    lower.includes('jwt')
  ) {
    return 'Сессия редактора истекла. Выйди и введи секретный код ещё раз.';
  }
  if (lower.includes('relation') && lower.includes('pet_facts')) {
    return 'Таблица pet_facts ещё не создана в Supabase — примени SQL-миграцию из supabase/migrations/.';
  }
  return message;
}

function validateInput(input: PetFactInput): { petScope: AlbumId; title: string; text: string } {
  const title = input.title.trim();
  const text = input.text.trim();

  if (title.length < 2) {
    throw new Error('Напиши заголовок особенности (минимум 2 символа).');
  }
  if (title.length > 100) {
    throw new Error('Заголовок слишком длинный (максимум 100 символов).');
  }
  if (text.length < 4) {
    throw new Error('Напиши короткое описание особенности (минимум 4 символа).');
  }
  if (text.length > 420) {
    throw new Error('Описание слишком длинное (максимум 420 символов).');
  }

  return {
    petScope: input.petScope,
    title,
    text,
  };
}

async function ensureEditorSession(): Promise<void> {
  if (!authService.isEditor()) {
    throw new Error('Для управления особенностями котиков нужно войти в режим редактора.');
  }
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Сессия редактора не найдена. Войди по секретному коду снова.');
  }
}

/**
 * Возвращает подпись для бейджа редкой карточки:
 * «Особенность Гороха», «Особенность Апельсина» или «Особенность Гороха и Апельсина».
 */
export function getPetTraitBadgeLabel(petScope: AlbumId): string {
  if (petScope === 'goroh') return 'Особенность Гороха';
  if (petScope === 'apelsin') return 'Особенность Апельсина';
  return 'Особенность Гороха и Апельсина';
}

export function getPetScopeShortLabel(petScope: AlbumId): string {
  if (petScope === 'goroh') return 'Горох';
  if (petScope === 'apelsin') return 'Апельсин';
  return 'Горох и Апельсин';
}

/**
 * Загружает все персональные особенности Гороха и Апельсина из `public.pet_facts`.
 * Если таблица ещё не создана или сеть временно недоступна, возвращает встроенный резервный набор.
 */
export async function fetchPetFacts(): Promise<FetchPetFactsResult> {
  try {
    const { data, error } = await supabase
      .from('pet_facts')
      .select('id, pet_scope, title, text, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Не удалось загрузить public.pet_facts, используем стартовый набор:', error.message);
      return { items: [...STARTER_PET_FACTS], isFallback: true };
    }

    return {
      items: ((data ?? []) as PetFactRow[]).map(mapRowToPetFact),
      isFallback: false,
    };
  } catch (err) {
    console.warn('Ошибка сети при загрузке pet_facts, используем стартовый набор:', err);
    return { items: [...STARTER_PET_FACTS], isFallback: true };
  }
}

export async function createPetFact(input: PetFactInput): Promise<PetFact> {
  await ensureEditorSession();
  const cleaned = validateInput(input);

  const { data, error } = await supabase
    .from('pet_facts')
    .insert({
      pet_scope: cleaned.petScope,
      title: cleaned.title,
      text: cleaned.text,
    })
    .select('id, pet_scope, title, text, created_at, updated_at')
    .single();

  if (error || !data) {
    throw new Error(
      `Не удалось сохранить особенность: ${formatPetFactError(error?.message ?? 'неизвестная ошибка')}`
    );
  }

  return mapRowToPetFact(data as PetFactRow);
}

export async function updatePetFact(id: string, input: PetFactInput): Promise<PetFact> {
  await ensureEditorSession();
  const cleaned = validateInput(input);

  const { data, error } = await supabase
    .from('pet_facts')
    .update({
      pet_scope: cleaned.petScope,
      title: cleaned.title,
      text: cleaned.text,
    })
    .eq('id', id)
    .select('id, pet_scope, title, text, created_at, updated_at')
    .single();

  if (error || !data) {
    throw new Error(
      `Не удалось обновить особенность: ${formatPetFactError(error?.message ?? 'неизвестная ошибка')}`
    );
  }

  return mapRowToPetFact(data as PetFactRow);
}

export async function deletePetFact(id: string): Promise<void> {
  await ensureEditorSession();

  const { error } = await supabase.from('pet_facts').delete().eq('id', id);

  if (error) {
    throw new Error(`Не удалось удалить особенность: ${formatPetFactError(error.message)}`);
  }
}
