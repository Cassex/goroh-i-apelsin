/**
 * Supabase Edge Function: generate-photo-caption
 *
 * Принимает сжатую фотографию, альбом и целевое поле (`title` | `caption` | `both`)
 * от авторизованного редактора (`app_metadata.role = 'editor'`), обращается к Gemini API
 * с отдельными системными промптами (`systemInstruction`) и возвращает живой текст.
 *
 * Требуемый пользовательский секрет:
 * - GEMINI_API_KEY — API-ключ из Google AI Studio.
 */

import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { CAPTION_SYSTEM_PROMPT, TITLE_SYSTEM_PROMPT } from './prompts.ts';

type AlbumId = 'goroh' | 'apelsin' | 'both';
type GenerationField = 'title' | 'caption' | 'both';
type ThinkingLevel = 'MINIMAL' | 'LOW';

interface ModelCandidate {
  readonly model: string;
  readonly thinkingLevel?: ThinkingLevel;
}

const PREFERRED_MODELS: readonly ModelCandidate[] = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'MINIMAL' },
  { model: 'gemini-3.8-flash', thinkingLevel: 'LOW' },
];
const ALLOWED_ALBUMS = new Set<AlbumId>(['goroh', 'apelsin', 'both']);
const ALLOWED_FIELDS = new Set<GenerationField>(['title', 'caption', 'both']);
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 6 * 1024 * 1024;

const ALBUM_PET_NAMES: Record<AlbumId, string> = {
  goroh: 'Горох',
  apelsin: 'Апельсин',
  both: 'Горох и Апельсин',
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function buildPromptsForField(params: {
  field: GenerationField;
  album: AlbumId;
  currentTitle: string;
}): {
  systemInstruction: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
  responseSchema: Record<string, unknown>;
} {
  const petName = ALBUM_PET_NAMES[params.album];

  if (params.field === 'title') {
    return {
      systemInstruction: TITLE_SYSTEM_PROMPT,
      userPrompt: [
        `Альбом: «${petName}»`,
        `Кто в кадре: ${petName}`,
        'Внимательно посмотри на фотографию и придумай ОДНО НОВОЕ, оригинальное живое название (2–5 слов, без точки в конце и без эмодзи). Не копируй готовые примеры из системного промпта.',
        'Верни JSON формата {"title": "..."}.',
      ].join('\n'),
      temperature: 0.78,
      maxOutputTokens: 120,
      responseSchema: {
        type: 'OBJECT',
        properties: { title: { type: 'STRING' } },
        required: ['title'],
      },
    };
  }

  if (params.field === 'caption') {
    const lines = [`Альбом: «${petName}»`, `Кто в кадре: ${petName}`];
    if (params.currentTitle) {
      lines.push(`Уже выбранное название (не повторяй его дословно, а дополни): ${params.currentTitle}`);
    }
    lines.push(
      'Внимательно посмотри на фотографию и напиши ровно одно живое, тёплое предложение-описание без вводных слов и без эмодзи.',
      'Верни JSON формата {"caption": "..."}.'
    );

    return {
      systemInstruction: CAPTION_SYSTEM_PROMPT,
      userPrompt: lines.join('\n'),
      temperature: 0.72,
      maxOutputTokens: 220,
      responseSchema: {
        type: 'OBJECT',
        properties: { caption: { type: 'STRING' } },
        required: ['caption'],
      },
    };
  }

  // Режим 'both' (для обратной совместимости)
  return {
    systemInstruction: `${TITLE_SYSTEM_PROMPT}\n\n---\n\n${CAPTION_SYSTEM_PROMPT}`,
    userPrompt: [
      `Альбом: «${petName}»`,
      `Кто в кадре: ${petName}`,
      'Посмотри на фотографию и верни JSON формата {"title": "...", "caption": "..."}.',
      'title — короткое живое название (2–5 слов, без точки в конце). caption — ровно 1 живое предложение, дополняющее название.',
    ].join('\n'),
    temperature: 0.75,
    maxOutputTokens: 320,
    responseSchema: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        caption: { type: 'STRING' },
      },
      required: ['title', 'caption'],
    },
  };
}

function sanitizeField(value: unknown, kind: 'title' | 'caption', maxLen: number): string {
  if (typeof value !== 'string') return '';
  let cleaned = value
    .replace(/\r?\n+/g, ' ')
    .replace(/^(название|заголовок|описание|подпись|вариант)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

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

  return cleaned.slice(0, maxLen).trim();
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface GeminiModelsListResponse {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
}

async function callGeminiModel(params: {
  candidate: ModelCandidate;
  apiKey: string;
  systemInstruction: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
  responseSchema: Record<string, unknown>;
  mimeType: string;
  imageBase64: string;
}): Promise<{ status: number; payload: GeminiResponse }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${params.candidate.model}:generateContent`;

  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature,
    topP: 0.9,
    maxOutputTokens: params.maxOutputTokens,
    responseMimeType: 'application/json',
    responseSchema: params.responseSchema,
  };

  if (params.candidate.thinkingLevel) {
    generationConfig.thinkingConfig = {
      thinkingLevel: params.candidate.thinkingLevel,
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            { text: params.userPrompt },
            {
              inline_data: {
                mime_type: params.mimeType,
                data: params.imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as GeminiResponse;
  return { status: res.status, payload };
}

async function discoverFallbackFlashModel(apiKey: string, tried: Set<string>): Promise<string | null> {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=50', {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as GeminiModelsListResponse;
    const candidates = (data.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter((name) => Boolean(name) && !tried.has(name));

    const flashLite = candidates.find((name) => /gemini.*flash-lite/i.test(name));
    if (flashLite) return flashLite;

    const flash =
      candidates.find((name) => /gemini.*flash(?!.*image|.*audio|.*tts)/i.test(name)) ??
      candidates.find((name) => /^gemini-/i.test(name));
    return flash ?? null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();

    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse({ error: 'Сервер Supabase не настроен.' }, 500);
    }

    if (!geminiApiKey) {
      return jsonResponse({ error: 'Секрет GEMINI_API_KEY не настроен в Supabase.' }, 500);
    }

    // 1. Проверяем JWT и роль editor
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return jsonResponse({ error: 'Требуется вход в режим редактора.' }, 401);
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError || !userData.user) {
      return jsonResponse(
        { error: 'Сессия редактора истекла. Войди по секретному коду ещё раз.' },
        401
      );
    }

    if (userData.user.app_metadata?.role !== 'editor') {
      return jsonResponse({ error: 'Недостаточно прав для генерации подписей.' }, 403);
    }

    // 2. Валидируем тело запроса
    const body = (await req.json().catch(() => null)) as {
      album?: unknown;
      field?: unknown;
      title?: unknown;
      imageBase64?: unknown;
      mimeType?: unknown;
    } | null;

    if (!body) {
      return jsonResponse({ error: 'Некорректное тело запроса.' }, 400);
    }

    const album =
      typeof body.album === 'string' && ALLOWED_ALBUMS.has(body.album as AlbumId)
        ? (body.album as AlbumId)
        : 'both';

    const field =
      typeof body.field === 'string' && ALLOWED_FIELDS.has(body.field as GenerationField)
        ? (body.field as GenerationField)
        : 'both';

    const currentTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';

    const mimeType =
      typeof body.mimeType === 'string' && ALLOWED_MIMES.has(body.mimeType) ? body.mimeType : '';

    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

    if (!mimeType || !imageBase64) {
      return jsonResponse({ error: 'Передай изображение в формате JPEG, PNG или WebP.' }, 400);
    }

    if (imageBase64.length > MAX_BASE64_LENGTH) {
      return jsonResponse({ error: 'Изображение слишком большое для анализа ИИ.' }, 413);
    }

    // 3. Отправляем мультимодальный запрос с системным промптом
    const promptConfig = buildPromptsForField({ field, album, currentTitle });
    const triedModels = new Set<string>();
    const modelsQueue: ModelCandidate[] = [...PREFERRED_MODELS];

    let finalStatus = 502;
    let finalPayload: GeminiResponse = {};
    let succeeded = false;

    for (let i = 0; i < modelsQueue.length; i++) {
      const candidate = modelsQueue[i];
      triedModels.add(candidate.model);
      const startedAt = Date.now();

      const result = await callGeminiModel({
        candidate,
        apiKey: geminiApiKey,
        systemInstruction: promptConfig.systemInstruction,
        userPrompt: promptConfig.userPrompt,
        temperature: promptConfig.temperature,
        maxOutputTokens: promptConfig.maxOutputTokens,
        responseSchema: promptConfig.responseSchema,
        mimeType,
        imageBase64,
      });

      finalStatus = result.status;
      finalPayload = result.payload;

      if (result.status >= 200 && result.status < 300) {
        console.log(`Gemini ok [${candidate.model}] field=${field} ${Date.now() - startedAt}ms`);
        succeeded = true;
        break;
      }

      console.error(
        `Gemini error [${candidate.model}] status=${result.status} ${Date.now() - startedAt}ms msg=${
          result.payload.error?.message ?? 'unknown'
        }`
      );

      if (result.status === 401 || result.status === 403) {
        break;
      }

      if (i === modelsQueue.length - 1 && (result.status === 404 || result.status === 503)) {
        const discovered = await discoverFallbackFlashModel(geminiApiKey, triedModels);
        if (discovered) {
          modelsQueue.push({ model: discovered });
        }
      }
    }

    if (!succeeded) {
      const apiMsg = finalPayload.error?.message?.trim();
      if (finalStatus === 429) {
        return jsonResponse(
          { error: 'Слишком много запросов к Gemini. Попробуй через минуту или введи вручную.' },
          429
        );
      }
      if (finalStatus === 401 || finalStatus === 403) {
        return jsonResponse(
          { error: apiMsg || 'Ключ GEMINI_API_KEY отклонён Google AI Studio.' },
          502
        );
      }
      return jsonResponse(
        {
          error: apiMsg
            ? `Ошибка Gemini (${finalStatus}): ${apiMsg}`
            : `Не удалось получить ответ от Gemini (код ${finalStatus}). Попробуй ещё раз.`,
        },
        502
      );
    }

    const rawText = finalPayload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim();

    if (!rawText) {
      return jsonResponse({ error: 'ИИ не смог придумать текст для этого кадра.' }, 502);
    }

    let parsed: { title?: unknown; caption?: unknown };
    try {
      parsed = JSON.parse(rawText) as { title?: unknown; caption?: unknown };
    } catch {
      console.error('Gemini non-JSON text:', rawText.slice(0, 300));
      return jsonResponse({ error: 'ИИ вернул неожиданный формат ответа.' }, 502);
    }

    if (field === 'title') {
      const title = sanitizeField(parsed.title, 'title', 80);
      if (!title) {
        return jsonResponse({ error: 'ИИ вернул пустое название. Попробуй ещё раз.' }, 502);
      }
      return jsonResponse({ title }, 200);
    }

    if (field === 'caption') {
      const caption = sanitizeField(parsed.caption, 'caption', 240);
      if (!caption) {
        return jsonResponse({ error: 'ИИ вернул пустое описание. Попробуй ещё раз.' }, 502);
      }
      return jsonResponse({ caption }, 200);
    }

    const title = sanitizeField(parsed.title, 'title', 80);
    const caption = sanitizeField(parsed.caption, 'caption', 240);

    if (!title) {
      return jsonResponse({ error: 'ИИ вернул пустое название. Попробуй ещё раз.' }, 502);
    }

    return jsonResponse({ title, caption }, 200);
  } catch (err) {
    console.error('Unexpected generate-photo-caption error:', err);
    return jsonResponse({ error: 'Внутренняя ошибка генерации текста.' }, 500);
  }
});
