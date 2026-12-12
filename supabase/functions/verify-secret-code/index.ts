/**
 * Supabase Edge Function: verify-secret-code
 *
 * Проверяет секретный код редактора на стороне сервера (OWNER_SECRET_CODE
 * хранится только в секретах Supabase) и выдаёт реальную JWT-сессию Supabase Auth
 * для внутреннего аккаунта редактора с app_metadata.role = 'editor'.
 *
 * Требуемый пользовательский секрет:
 * - OWNER_SECRET_CODE — секретный код для входа в режим редактирования.
 *
 * Встроенные переменные Supabase (подставляются автоматически):
 * - SUPABASE_URL
 * - SUPABASE_ANON_KEY
 * - SUPABASE_SERVICE_ROLE_KEY
 */

import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const EDITOR_EMAIL = 'editor@goroh-apelsin.internal';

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

function timingSafeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const { code } = (await req.json()) as { code?: unknown };
    const expectedCode = (Deno.env.get('OWNER_SECRET_CODE') ?? '').trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!expectedCode || !supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      return jsonResponse({ error: 'Сервер авторизации ещё не настроен.' }, 500);
    }

    if (typeof code !== 'string' || !timingSafeEqual(code.trim(), expectedCode)) {
      return jsonResponse({ error: 'Неверный секретный код.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Гарантируем существование внутреннего аккаунта редактора с app_metadata.role = 'editor'
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: EDITOR_EMAIL,
    });

    let hashedToken = linkData?.properties?.hashed_token ?? null;
    let userId = linkData?.user?.id ?? null;

    if (linkError || !hashedToken) {
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: EDITOR_EMAIL,
        email_confirm: true,
        app_metadata: { role: 'editor' },
      });

      if (createErr && !createErr.message.toLowerCase().includes('already')) {
        return jsonResponse({ error: 'Не удалось создать профиль редактора.' }, 500);
      }

      userId = created?.user?.id ?? userId;

      const retry = await adminClient.auth.admin.generateLink({
        type: 'magiclink',
        email: EDITOR_EMAIL,
      });

      if (retry.error || !retry.data?.properties?.hashed_token) {
        return jsonResponse({ error: 'Не удалось выдать токен редактора.' }, 500);
      }

      hashedToken = retry.data.properties.hashed_token;
      userId = retry.data.user?.id ?? userId;
    }

    // Убеждаемся, что у пользователя точно установлена роль editor в app_metadata
    if (userId) {
      await adminClient.auth.admin.updateUserById(userId, {
        app_metadata: { role: 'editor' },
      });
    }

    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: sessionData, error: verifyErr } = await anonClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: 'email',
    });

    if (verifyErr || !sessionData.session) {
      return jsonResponse({ error: 'Не удалось подтвердить сессию редактора.' }, 500);
    }

    return jsonResponse(
      {
        access_token: sessionData.session.access_token,
        refresh_token: sessionData.session.refresh_token,
        expires_at: sessionData.session.expires_at,
      },
      200
    );
  } catch {
    return jsonResponse({ error: 'Некорректный формат запроса.' }, 400);
  }
});
