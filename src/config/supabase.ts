/**
 * Публичная конфигурация Supabase для статического фронтенда (GitHub Pages).
 *
 * URL и publishable-ключ безопасны для браузера — все права на запись/удаление
 * контролируются на стороне Supabase через политики RLS и Edge Function.
 */
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL?.trim() || 'https://klnmoktdxmnjccfkascz.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  'sb_publishable_HGVcdRcrquJk9jM9iEZQUw_6DMjuNHY';
