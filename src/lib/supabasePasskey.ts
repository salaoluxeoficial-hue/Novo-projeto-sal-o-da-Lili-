import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { checkRateLimit, recordRateLimitAttempt, resetRateLimit, toSafeUserError } from './security';

export interface PasskeySummary {
  id: string;
  friendlyName: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface PasskeySupportInfo {
  supported: boolean;
  platformAuthenticatorAvailable: boolean;
  inIframe: boolean;
  reason?: string;
}

const PASSKEY_LOGIN_RL_KEY = 'auth_passkey_login';

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function getPasskeySupport(): Promise<PasskeySupportInfo> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      inIframe: false,
      reason: 'Ambiente sem navegador.',
    };
  }

  const inIframe = isRunningInIframe();

  if (!window.isSecureContext) {
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      inIframe,
      reason: 'Passkeys exigem conexão HTTPS segura.',
    };
  }

  if (typeof window.PublicKeyCredential === 'undefined') {
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      inIframe,
      reason: 'Este navegador não oferece suporte a Passkeys/biometria.',
    };
  }

  let platformAvailable = false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      platformAvailable =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    platformAvailable = false;
  }

  return {
    supported: true,
    platformAuthenticatorAvailable: platformAvailable,
    inIframe,
    reason: inIframe ? 'Indisponível neste modo de visualização.' : undefined,
  };
}

function mapPasskeyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (lower.includes('cancel') || lower.includes('abort') || lower.includes('notallowed')) {
    return 'Operação biométrica cancelada ou não autorizada no dispositivo.';
  }
  if (lower.includes('disabled') || lower.includes('not enabled') || lower.includes('not found') || lower.includes('404')) {
    return 'Passkeys ainda não estão disponíveis neste ambiente. Use e-mail e senha.';
  }
  if (lower.includes('challenge_expired') || lower.includes('expired')) {
    return 'Tempo limite da verificação biométrica expirado. Tente novamente.';
  }
  if (lower.includes('securityerror') || lower.includes('origin') || lower.includes('relying party') || lower.includes('rp id')) {
    return 'Domínio não autorizado para Passkey neste ambiente. Use o aplicativo publicado/PWA ou e-mail e senha.';
  }
  return toSafeUserError(raw);
}

export async function signInWithSupabasePasskey(): Promise<{
  session: Session | null;
  user: User | null;
  error: string | null;
}> {
  if (!supabase) {
    return { session: null, user: null, error: 'Autenticação indisponível no momento.' };
  }

  const support = await getPasskeySupport();
  if (!support.supported) {
    return { session: null, user: null, error: support.reason || 'Passkey indisponível neste dispositivo.' };
  }

  const rl = checkRateLimit(PASSKEY_LOGIN_RL_KEY, 6, 60_000);
  if (!rl.allowed) {
    return {
      session: null,
      user: null,
      error: `Muitas tentativas seguidas. Aguarde ${rl.retryAfterSeconds}s e tente novamente.`,
    };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPasskey();
    if (error || !data?.session) {
      recordRateLimitAttempt(PASSKEY_LOGIN_RL_KEY, 6, 60_000, 2 * 60_000);
      return {
        session: null,
        user: null,
        error: error ? mapPasskeyError(error) : 'Não foi possível concluir o login com Passkey.',
      };
    }
    resetRateLimit(PASSKEY_LOGIN_RL_KEY);
    return { session: data.session, user: data.user ?? null, error: null };
  } catch (err) {
    recordRateLimitAttempt(PASSKEY_LOGIN_RL_KEY, 6, 60_000, 2 * 60_000);
    return { session: null, user: null, error: mapPasskeyError(err) };
  }
}

export async function registerSupabasePasskey(): Promise<{
  ok: boolean;
  error: string | null;
}> {
  if (!supabase) {
    return { ok: false, error: 'Autenticação indisponível no momento.' };
  }

  const support = await getPasskeySupport();
  if (!support.supported) {
    return { ok: false, error: support.reason || 'Passkey indisponível neste dispositivo.' };
  }

  try {
    const { error } = await supabase.auth.registerPasskey();
    if (error) {
      return { ok: false, error: mapPasskeyError(error) };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: mapPasskeyError(err) };
  }
}

export async function listSupabasePasskeys(): Promise<{
  passkeys: PasskeySummary[];
  error: string | null;
}> {
  if (!supabase) return { passkeys: [], error: null };
  try {
    const { data, error } = await supabase.auth.passkey.list();
    if (error) {
      return { passkeys: [], error: mapPasskeyError(error) };
    }
    return {
      passkeys: (data || []).map((p) => ({
        id: p.id,
        friendlyName: p.friendly_name || 'Passkey do dispositivo',
        createdAt: p.created_at,
        lastUsedAt: p.last_used_at,
      })),
      error: null,
    };
  } catch (err) {
    return { passkeys: [], error: mapPasskeyError(err) };
  }
}

export async function deleteSupabasePasskey(
  passkeyId: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!supabase) return { ok: false, error: 'Autenticação indisponível.' };
  try {
    const { error } = await supabase.auth.passkey.delete({ passkeyId });
    if (error) {
      return { ok: false, error: mapPasskeyError(error) };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: mapPasskeyError(err) };
  }
}
