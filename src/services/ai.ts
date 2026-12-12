import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config/supabase';
import { prepareImageForAi } from '../utils/image';
import { authService } from './auth';
import { supabase } from './supabase';
import type { AlbumId } from '../types/album';

export interface GeneratedPhotoMetadata {
  readonly title: string;
  readonly caption: string;
}

interface EdgeCaptionResponse {
  title?: string;
  caption?: string;
  error?: string;
}

/**
 * Отправляет компактную версию фото в Supabase Edge Function `generate-photo-caption`
 * и возвращает сгенерированные Gemini название и описание кадра.
 */
export async function generatePhotoCaption(params: {
  blob: Blob;
  album: AlbumId;
  signal?: AbortSignal;
}): Promise<GeneratedPhotoMetadata> {
  if (!authService.isEditor()) {
    throw new Error('Для генерации подписей нужен вход в режим редактора.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Сессия редактора истекла. Войди по секретному коду ещё раз.');
  }

  const { base64, mimeType } = await prepareImageForAi(params.blob);
  if (params.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/generate-photo-caption`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      album: params.album,
      imageBase64: base64,
      mimeType,
    }),
    signal: params.signal,
  });

  const payload = (await response.json().catch(() => ({}))) as EdgeCaptionResponse;

  if (!response.ok || !payload.title) {
    throw new Error(
      payload.error || 'ИИ не смог придумать подпись. Попробуй перегенерировать или отредактировать вручную.'
    );
  }

  return {
    title: payload.title.trim(),
    caption: (payload.caption ?? '').trim(),
  };
}
