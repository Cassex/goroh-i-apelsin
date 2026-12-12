/**
 * Supabase Edge Function: verify-secret-code
 *
 * Проверяет секретный код редактора на стороне сервера (секрет не попадает в браузер)
 * и выдаёт реальную JWT-сессию Supabase Auth для внутреннего аккаунта владельца,
 * чтобы RLS (Row Level Security) защищал таблицы и Storage.
 *
 * Необходимые секреты в Supabase (supabase secrets set ...):
 * - OWNER_SECRET_CODE   — секретный код для входа в режим редактирования
 * - OWNER_EMAIL         — email технического аккаунта владельца в Supabase Auth
 * - OWNER_PASSWORD      — сложный пароль этого аккаунта (известен только серверу)
 * - SUPABASE_URL        — предоставляется Supabase автоматически
 * - SUPABASE_ANON_KEY   — предоставляется Supabase автоматически
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const { code } = (await req.json()) as { code?: string };
    const expectedCode = Deno.env.get('OWNER_SECRET_CODE') ?? '';
    const ownerEmail = Deno.env.get('OWNER_EMAIL') ?? '';
    const ownerPassword = Deno.env.get('OWNER_PASSWORD') ?? '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    if (!expectedCode || !ownerEmail || !ownerPassword || !supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({ error: 'Сервер авторизации ещё не настроен.' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (typeof code !== 'string' || !timingSafeEqual(code.trim(), expectedCode)) {
      return new Response(
        JSON.stringify({ error: 'Неверный секретный код.' }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: ownerEmail,
      password: ownerPassword,
    });

    if (error || !data.session) {
      return new Response(
        JSON.stringify({ error: 'Не удалось создать сессию редактора.' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(
      JSON.stringify({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: 'Некорректный формат запроса.' }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
