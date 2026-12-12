/**
 * Supabase Edge Function: generate-photo-caption
 *
 * Принимает сжатую фотографию и выбранный альбом от авторизованного редактора
 * (app_metadata.role = 'editor'), обращается к Gemini API с закрытым секретом
 * GEMINI_API_KEY и возвращает уютные `title` и `caption`.
 *
 * Требуемый пользовательский секрет:
 * - GEMINI_API_KEY — API-ключ из Google AI Studio.
 *
 * Встроенные переменные Supabase:
 * - SUPABASE_URL
 * - SUPABASE_ANON_KEY
 */

import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

type AlbumId = 'goroh' | 'apelsin' | 'both';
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
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 6 * 1024 * 1024; // ~4.5 МБ бинарных данных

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

function buildPrompt(album: AlbumId): string {
  const petContext =
    album === 'goroh'
      ? 'На фото рыжий кот Горох — уютный философ с милыми кисточками на кончиках ушек, который обожает смешные позы для сна.'
      : album === 'apelsin'
        ? 'На фото рыжий кот Апельсин — солнечный нежный котик с маленькими чёрными веснушками на розовом носике, который обожает ласку и держать хозяйку за руку.'
        : 'На фото два рыжих брата — Горох (с кисточками на ушках) и Апельсин (нежный кот с веснушками на розовом носике).';

  return [
    'Ты помогаешь вести уютный домашний веб-фотоальбом «Горох и Апельсин» о двух рыжих котиках.',
    petContext,
    'Внимательно рассмотри фотографию и придумай на русском языке:',
    '1) title — короткое тёплое, живое или слегка шутливое название кадра по реальному сюжету (2–6 слов, до 60 символов, без кавычек, без точки и без эмодзи в конце). Примеры стиля: «Пузико-ловушка на полу», «Деловой сфинкс на розовом пледе», «Затишье перед тыгыдыком», «Сладкий рогалик в стране снов».',
    '2) caption — уютное описание того, что происходит на снимке (1–2 коротких предложения, 70–180 символов, с нежным домашним настроением, без хэштегов и без канцелярских фраз вроде «На этой фотографии изображён кот»).',
    'Описывай именно то, что действительно видно на кадре: позу, взгляд, освещение, фон, плед, игрушки или настроение котика. Не выдумывай детали, которых нет на фото.',
  ].join('\n');
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .replace(/^["«„']+|["»“']+$/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, maxLen)
    .trim();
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
  prompt: string;
  mimeType: string;
  imageBase64: string;
}): Promise<{ status: number; payload: GeminiResponse }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${params.candidate.model}:generateContent`;

  const generationConfig: Record<string, unknown> = {
    temperature: 0.85,
    maxOutputTokens: 320,
    responseMimeType: 'application/json',
    responseSchema: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        caption: { type: 'STRING' },
      },
      required: ['title', 'caption'],
    },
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
      contents: [
        {
          role: 'user',
          parts: [
            { text: params.prompt },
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

    const role = userData.user.app_metadata?.role;
    if (role !== 'editor') {
      return jsonResponse({ error: 'Недостаточно прав для генерации подписей.' }, 403);
    }

    // 2. Валидируем тело запроса
    const body = (await req.json().catch(() => null)) as {
      album?: unknown;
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

    const mimeType =
      typeof body.mimeType === 'string' && ALLOWED_MIMES.has(body.mimeType)
        ? body.mimeType
        : '';

    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

    if (!mimeType || !imageBase64) {
      return jsonResponse({ error: 'Передай изображение в формате JPEG, PNG или WebP.' }, 400);
    }

    if (imageBase64.length > MAX_BASE64_LENGTH) {
      return jsonResponse({ error: 'Изображение слишком большое для анализа ИИ.' }, 413);
    }

    // 3. Отправляем мультимодальный запрос в быструю модель Gemini с фолбэком
    const prompt = buildPrompt(album);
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
        prompt,
        mimeType,
        imageBase64,
      });

      finalStatus = result.status;
      finalPayload = result.payload;

      if (result.status >= 200 && result.status < 300) {
        console.log(`Gemini ok [${candidate.model}] ${Date.now() - startedAt}ms`);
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
          { error: 'Слишком много запросов к Gemini. Попробуй через минуту или отредактируй вручную.' },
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
      return jsonResponse({ error: 'ИИ не смог придумать подпись для этого кадра.' }, 502);
    }

    let parsed: { title?: unknown; caption?: unknown };
    try {
      parsed = JSON.parse(rawText) as { title?: unknown; caption?: unknown };
    } catch {
      console.error('Gemini non-JSON text:', rawText.slice(0, 300));
      return jsonResponse({ error: 'ИИ вернул неожиданный формат ответа.' }, 502);
    }

    const title = cleanText(parsed.title, 80);
    const caption = cleanText(parsed.caption, 240);

    if (!title) {
      return jsonResponse({ error: 'ИИ вернул пустое название. Попробуй перегенерировать.' }, 502);
    }

    return jsonResponse({ title, caption }, 200);
  } catch (err) {
    console.error('Unexpected generate-photo-caption error:', err);
    return jsonResponse({ error: 'Внутренняя ошибка генерации подписи.' }, 500);
  }
});
