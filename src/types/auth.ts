export type AuthRole = 'viewer' | 'editor';

export interface AuthState {
  readonly role: AuthRole;
  readonly isReady: boolean;
}

export interface AuthVerifyResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly cooldownSeconds?: number;
}

export type AuthChangeListener = (state: AuthState) => void;
