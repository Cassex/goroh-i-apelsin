import { ALBUMS } from '../data/albums';
import { FACTS } from '../data/facts';
import { authService } from './auth';
import { supabase } from './supabase';
import type { PreparedImage } from '../utils/image';
import type { AlbumId, FactCategoryId, PhotoItem } from '../types/album';

const STORAGE_BUCKET = 'cat-photos';

interface PhotoRow {
  id: string;
  slug: string;
  album: AlbumId;
  storage_path: string;
  image_url: string;
  pet: string;
  title: string;
  caption: string;
  fact_index: number;
  sort_order: number;
  created_at: string;
}

export interface UploadPhotoInput {
  readonly album: AlbumId;
  readonly title: string;
  readonly caption: string;
  readonly prepared: PreparedImage;
}

function mapRowToPhoto(row: PhotoRow): PhotoItem {
  return {
    id: row.id,
    slug: row.slug,
    album: row.album,
    storagePath: row.storage_path,
    src: row.image_url,
    pet: row.pet,
    title: row.title,
    caption: row.caption,
    factIndex: row.fact_index,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

function generatePhotoSlug(album: AlbumId): string {
  const timestamp = Date.now().toString(36);
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? Array.from(crypto.getRandomValues(new Uint8Array(3)), (byte) =>
          byte.toString(16).padStart(2, '0')
        ).join('')
      : Math.random().toString(36).slice(2, 8);
  return `${album}-${timestamp}-${randomPart}`;
}

function pickFactIndexForAlbum(album: AlbumId): number {
  const preferredCategories: readonly FactCategoryId[] =
    album === 'goroh'
      ? ['tufts', 'ginger', 'sleep', 'quirks']
      : album === 'apelsin'
        ? ['affection', 'ginger', 'body-language', 'myths']
        : ['affection', 'ginger', 'tufts', 'sleep', 'body-language', 'superpowers', 'quirks', 'myths'];

  const matchingIndices = FACTS.reduce<number[]>((acc, fact, index) => {
    if (preferredCategories.includes(fact.category)) {
      acc.push(index);
    }
    return acc;
  }, []);

  const pool = matchingIndices.length > 0 ? matchingIndices : FACTS.map((_, i) => i);
  return pool[Math.floor(Math.random() * pool.length)] ?? 0;
}

function formatPhotoError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('row-level security') ||
    lower.includes('permission') ||
    lower.includes('not authorized') ||
    lower.includes('jwt')
  ) {
    return 'Сессия редактора истекла. Выйди и введи секретный код ещё раз.';
  }
  return message;
}

/**
 * Загружает все фотографии из таблицы `public.photos` в Supabase.
 */
export async function fetchAllPhotos(): Promise<PhotoItem[]> {
  const { data, error } = await supabase
    .from('photos')
    .select(
      'id, slug, album, storage_path, image_url, pet, title, caption, fact_index, sort_order, created_at'
    )
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Не удалось загрузить фотографии: ${error.message}`);
  }

  return ((data ?? []) as PhotoRow[]).map(mapRowToPhoto);
}

/**
 * Загружает новое фото в бакет `cat-photos` и добавляет запись в `public.photos`.
 * При ошибке записи в БД автоматически удаляет загруженный файл из Storage.
 */
export async function uploadPhoto(input: UploadPhotoInput): Promise<PhotoItem> {
  if (!authService.isEditor()) {
    throw new Error('Для загрузки фотографий нужно войти в режим редактора.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Сессия редактора не найдена. Войди по секретному коду снова.');
  }

  const title = input.title.trim();
  const caption = input.caption.trim();
  if (!title) {
    throw new Error('Напиши заголовок для фотографии.');
  }

  const albumMeta = ALBUMS.find((item) => item.id === input.album);
  if (!albumMeta) {
    throw new Error('Выбран неизвестный альбом.');
  }

  const slug = generatePhotoSlug(input.album);
  const storagePath = `${slug}.${input.prepared.extension}`;

  // 1. Загружаем сжатый файл в публичный бакет Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, input.prepared.blob, {
      contentType: input.prepared.mimeType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Не удалось загрузить файл: ${formatPhotoError(uploadError.message)}`);
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

  // 2. Вычисляем следующий sort_order, чтобы новое фото встало в конец выбранного альбома
  const { data: lastPhoto } = await supabase
    .from('photos')
    .select('sort_order')
    .eq('album', input.album)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextSortOrder =
    typeof lastPhoto?.sort_order === 'number' ? lastPhoto.sort_order + 1 : 1;

  // 3. Сохраняем метаданные фотографии в public.photos
  const { data: insertedRow, error: insertError } = await supabase
    .from('photos')
    .insert({
      slug,
      album: input.album,
      storage_path: storagePath,
      image_url: publicUrl,
      pet: albumMeta.name,
      title,
      caption,
      fact_index: pickFactIndexForAlbum(input.album),
      sort_order: nextSortOrder,
    })
    .select(
      'id, slug, album, storage_path, image_url, pet, title, caption, fact_index, sort_order, created_at'
    )
    .single();

  if (insertError || !insertedRow) {
    // Откатываем файл в Storage, чтобы не оставлять «сироту»
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw new Error(
      `Не удалось сохранить фото в альбом: ${formatPhotoError(
        insertError?.message ?? 'неизвестная ошибка'
      )}`
    );
  }

  return mapRowToPhoto(insertedRow as PhotoRow);
}

/**
 * Удаляет запись фотографии из `public.photos` и соответствующий файл из бакета `cat-photos`.
 */
export async function deletePhoto(photo: PhotoItem): Promise<void> {
  if (!authService.isEditor()) {
    throw new Error('Для удаления фотографий нужно войти в режим редактора.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Сессия редактора не найдена. Войди по секретному коду снова.');
  }

  const { error: deleteError } = await supabase.from('photos').delete().eq('id', photo.id);

  if (deleteError) {
    throw new Error(`Не удалось удалить фото: ${formatPhotoError(deleteError.message)}`);
  }

  if (photo.storagePath) {
    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([photo.storagePath]);

    if (storageError) {
      console.warn('Не удалось удалить файл из Storage:', storageError.message);
    }
  }
}

/**
 * Переносит фотографию в другой альбом: обновляет `album`, `pet`, `fact_index` и `sort_order`
 * в таблице `public.photos` без перезаливки файла в Storage.
 */
export async function movePhotoToAlbum(
  photo: PhotoItem,
  targetAlbum: AlbumId
): Promise<PhotoItem> {
  if (!authService.isEditor()) {
    throw new Error('Для переноса фотографий нужно войти в режим редактора.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Сессия редактора не найдена. Войди по секретному коду снова.');
  }

  if (photo.album === targetAlbum) {
    return photo;
  }

  const albumMeta = ALBUMS.find((item) => item.id === targetAlbum);
  if (!albumMeta) {
    throw new Error('Выбран неизвестный альбом.');
  }

  // Вычисляем следующий sort_order в целевом альбоме, чтобы фото встало в его конец
  const { data: lastPhoto } = await supabase
    .from('photos')
    .select('sort_order')
    .eq('album', targetAlbum)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextSortOrder =
    typeof lastPhoto?.sort_order === 'number' ? lastPhoto.sort_order + 1 : 1;

  const { data: updatedRow, error: updateError } = await supabase
    .from('photos')
    .update({
      album: targetAlbum,
      pet: albumMeta.name,
      fact_index: pickFactIndexForAlbum(targetAlbum),
      sort_order: nextSortOrder,
    })
    .eq('id', photo.id)
    .select(
      'id, slug, album, storage_path, image_url, pet, title, caption, fact_index, sort_order, created_at'
    )
    .single();

  if (updateError || !updatedRow) {
    throw new Error(
      `Не удалось перенести фото: ${formatPhotoError(
        updateError?.message ?? 'неизвестная ошибка'
      )}`
    );
  }

  return mapRowToPhoto(updatedRow as PhotoRow);
}
