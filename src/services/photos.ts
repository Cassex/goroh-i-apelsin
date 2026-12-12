import { supabase } from './supabase';
import type { AlbumId, PhotoItem } from '../types/album';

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
