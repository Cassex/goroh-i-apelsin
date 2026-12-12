import type {
  AuthChangeListener,
  AuthProviderMode,
  AuthSession,
  AuthState,
  AuthVerifyResult,
} from '../types/auth';

const STORAGE_KEY = 'goroh_apelsin_editor_session_v1';
const LOCAL_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 дней
const MAX_FAILED_ATTEMPTS = 4;
const COOLDOWN_MS = 10_000;

/**
 * Хэш SHA-256 секретного кода редактора для локального режима (если не заданы
 * VITE_SUPABASE_URL / VITE_OWNER_CODE_HASH). Сам код в исходниках не хранится.
 * В продакшене рекомендуется серверная проверка через Supabase Edge Function
 * (`supabase/functions/verify-secret-code`).
 */
const DEFAULT_DEV_CODE_HASH =
  'ceae0521466abf082387bbc33bbc6091a981350fba0b729f05385b89c48302b3';

interface EdgeVerifyResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  error?: string;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export class AuthService {
  private readonly supabaseUrl: string;
  private readonly supabaseAnonKey: string;
  private readonly localCodeHash: string;
  private readonly mode: AuthProviderMode;

  private session: AuthSession | null = null;
  private failedAttempts = 0;
  private lockedUntil = 0;
  private readonly listeners = new Set<AuthChangeListener>();

  constructor() {
    this.supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
    this.supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
    this.localCodeHash = (import.meta.env.VITE_OWNER_CODE_HASH ?? DEFAULT_DEV_CODE_HASH)
      .trim()
      .toLowerCase();

    this.mode =
      this.supabaseUrl.length > 0 && this.supabaseAnonKey.length > 0
        ? 'supabase-edge'
        : 'local-hash';

    this.session = this.restoreSession();
  }

  public getState(): AuthState {
    if (this.session && Date.now() >= this.session.expiresAt) {
      this.clearSession();
    }
    return {
      role: this.session ? 'editor' : 'viewer',
      mode: this.mode,
      session: this.session,
    };
  }

  public isEditor(): boolean {
    return this.getState().role === 'editor';
  }

  public getAccessToken(): string | null {
    return this.getState().session?.accessToken ?? null;
  }

  public subscribe(listener: AuthChangeListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async signInWithCode(rawCode: string): Promise<AuthVerifyResult> {
    const now = Date.now();
    if (now < this.lockedUntil) {
      const remaining = Math.ceil((this.lockedUntil - now) / 1000);
      return {
        ok: false,
        error: `Слишком много попыток. Подожди ${remaining} сек.`,
        cooldownSeconds: remaining,
      };
    }

    const code = rawCode.trim();
    if (!code) {
      return { ok: false, error: 'Введи секретный код.' };
    }

    const result =
      this.mode === 'supabase-edge'
        ? await this.verifyViaSupabaseEdge(code)
        : await this.verifyLocallyByHash(code);

    if (result.ok) {
      this.failedAttempts = 0;
      this.lockedUntil = 0;
      this.notify();
      return { ok: true };
    }

    this.failedAttempts += 1;
    if (this.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      this.lockedUntil = Date.now() + COOLDOWN_MS;
      this.failedAttempts = 0;
      const seconds = Math.ceil(COOLDOWN_MS / 1000);
      return {
        ok: false,
        error: `Код не подошёл. Подожди ${seconds} сек. перед следующей попыткой.`,
        cooldownSeconds: seconds,
      };
    }

    return result;
  }

  public signOut(): void {
    this.clearSession();
    this.notify();
  }

  private async verifyViaSupabaseEdge(code: string): Promise<AuthVerifyResult> {
    try {
      const response = await fetch(
        `${this.supabaseUrl}/functions/v1/verify-secret-code`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: this.supabaseAnonKey,
            Authorization: `Bearer ${this.supabaseAnonKey}`,
          },
          body: JSON.stringify({ code }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as EdgeVerifyResponse;

      if (!response.ok || !payload.access_token) {
        return {
          ok: false,
          error: payload.error || 'Неверный секретный код.',
        };
      }

      const expiresAt = payload.expires_at
        ? payload.expires_at * 1000
        : Date.now() + 1000 * 60 * 55;

      this.saveSession({
        role: 'editor',
        mode: 'supabase-edge',
        accessToken: payload.access_token,
        refreshToken: payload.refresh_token ?? null,
        expiresAt,
      });

      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Не удалось связаться с сервером авторизации. Проверь интернет.',
      };
    }
  }

  private async verifyLocallyByHash(code: string): Promise<AuthVerifyResult> {
    if (!crypto?.subtle) {
      return {
        ok: false,
        error: 'Браузер не поддерживает Web Crypto API для проверки кода.',
      };
    }

    const digest = await sha256Hex(code);
    if (!timingSafeEqual(digest, this.localCodeHash)) {
      return { ok: false, error: 'Неверный секретный код. Попробуй ещё раз!' };
    }

    this.saveSession({
      role: 'editor',
      mode: 'local-hash',
      accessToken: null,
      refreshToken: null,
      expiresAt: Date.now() + LOCAL_SESSION_TTL_MS,
    });

    return { ok: true };
  }

  private restoreSession(): AuthSession | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AuthSession>;
      if (
        parsed.role !== 'editor' ||
        parsed.mode !== this.mode ||
        typeof parsed.expiresAt !== 'number' ||
        Date.now() >= parsed.expiresAt
      ) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }

      return {
        role: 'editor',
        mode: parsed.mode,
        accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : null,
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
        expiresAt: parsed.expiresAt,
      };
    } catch {
      return null;
    }
  }

  private saveSession(session: AuthSession): void {
    this.session = session;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Игнорируем ошибки квоты или приватного режима браузера
    }
  }

  private clearSession(): void {
    this.session = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Игнорируем
    }
  }

  private notify(): void {
    const snapshot = this.getState();
    this.listeners.forEach((listener) => listener(snapshot));
  }
}

export const authService = new AuthService();
