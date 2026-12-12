export type AuthRole = 'viewer' | 'editor';

export type AuthProviderMode = 'supabase-edge' | 'local-hash';

export interface AuthSession {
  readonly role: 'editor';
  readonly mode: AuthProviderMode;
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
  readonly expiresAt: number;
}

export interface AuthState {
  readonly role: AuthRole;
  readonly mode: AuthProviderMode;
  readonly session: AuthSession | null;
}

export interface AuthVerifyResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly cooldownSeconds?: number;
}

export type AuthChangeListener = (state: AuthState) => void;
