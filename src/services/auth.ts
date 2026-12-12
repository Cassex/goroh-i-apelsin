import type { Session } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config/supabase';
import { supabase } from './supabase';
import type { AuthChangeListener, AuthState, AuthVerifyResult } from '../types/auth';

const MAX_FAILED_ATTEMPTS = 4;
const COOLDOWN_MS = 10_000;

interface EdgeVerifyResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  error?: string;
}

function isEditorSession(session: Session | null): boolean {
  const role = session?.user?.app_metadata?.role;
  return role === 'editor';
}

export class AuthService {
  private state: AuthState = { role: 'viewer', isReady: false };
  private failedAttempts = 0;
  private lockedUntil = 0;
  private readonly listeners = new Set<AuthChangeListener>();

  constructor() {
    void this.initSession();
    supabase.auth.onAuthStateChange((_event, session) => {
      this.setState({
        role: isEditorSession(session) ? 'editor' : 'viewer',
        isReady: true,
      });
    });
  }

  private async initSession(): Promise<void> {
    const { data } = await supabase.auth.getSession();
    this.setState({
      role: isEditorSession(data.session) ? 'editor' : 'viewer',
      isReady: true,
    });
  }

  public getState(): AuthState {
    return this.state;
  }

  public isEditor(): boolean {
    return this.state.role === 'editor';
  }

  public subscribe(listener: AuthChangeListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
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

    try {
      const response = await fetch(`${SUPABASE_URL}/functions/v1/verify-secret-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ code }),
      });

      const payload = (await response.json().catch(() => ({}))) as EdgeVerifyResponse;

      if (!response.ok || !payload.access_token || !payload.refresh_token) {
        return this.recordFailure(payload.error || 'Неверный секретный код.');
      }

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
      });

      if (sessionError) {
        return {
          ok: false,
          error: 'Не удалось активировать сессию редактора. Попробуй ещё раз.',
        };
      }

      this.failedAttempts = 0;
      this.lockedUntil = 0;
      this.setState({ role: 'editor', isReady: true });
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Не удалось связаться с сервером авторизации. Проверь интернет.',
      };
    }
  }

  public async signOut(): Promise<void> {
    await supabase.auth.signOut();
    this.setState({ role: 'viewer', isReady: true });
  }

  private recordFailure(message: string): AuthVerifyResult {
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
    return { ok: false, error: message };
  }

  private setState(next: AuthState): void {
    this.state = next;
    this.listeners.forEach((listener) => listener(next));
  }
}

export const authService = new AuthService();
