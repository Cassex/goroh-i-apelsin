import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config/supabase';
import { sanitizeGeneratedText } from '../prompts';
import { prepareImageForAi } from '../utils/image';
import { authService } from './auth';
import { supabase } from './supabase';
import type { AlbumId } from '../types/album';

export type AiCaptionField = 'title' | 'caption';

interface EdgeCaptionResponse {
  title?: string;
  caption?: string;
  error?: string;
}

/**
 * Генерирует отдельно `title` (Название) или `caption` (Описание) через
 * Supabase Edge Function `generate-photo-caption` с соответствующим системным промптом.
 */
export async function generatePhotoField(params: {
  field: AiCaptionField;
  blob: Blob;
  album: AlbumId;
  currentTitle?: string;
  signal?: AbortSignal;
}): Promise<string> {
  if (!authService.isEditor()) {
    throw new Error('Для генерации нужен вход в режим редактора.');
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
      field: params.field,
      album: params.album,
      title: params.currentTitle?.trim() || undefined,
      imageBase64: base64,
      mimeType,
    }),
    signal: params.signal,
  });

  const payload = (await response.json().catch(() => ({}))) as EdgeCaptionResponse;
  const rawValue = params.field === 'title' ? payload.title : payload.caption;

  if (!response.ok || !rawValue) {
    throw new Error(
      payload.error ||
        (params.field === 'title'
          ? 'ИИ не смог придумать название. Попробуй ещё раз или введи вручную.'
          : 'ИИ не смог придумать описание. Попробуй ещё раз или введи вручную.')
    );
  }

  return sanitizeGeneratedText(rawValue, params.field);
}
