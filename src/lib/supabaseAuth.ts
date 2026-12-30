import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { checkPasswordPwned } from './hibp';
import {
  checkRateLimit,
  recordRateLimitAttempt,
  resetRateLimit,
  sanitizeText,
  toSafeUserError,
  validateEmail,
  validatePasswordStrength,
} from './security';

export interface SupabaseAuthResult<T = Session | null> {
  data: T;
  error: string | null;
  retryAfterSeconds?: number;
  pwnedWarning?: string | null;
}

const LOGIN_RATE_KEY_PREFIX = 'auth_login_';
const SIGNUP_RATE_KEY = 'auth_signup_global';
export const DEFAULT_AUTH_TIMEOUT_MS = 12_000;

export async function withAuthTimeout<T>(
  promise: Promise<T>,
  timeoutMs = DEFAULT_AUTH_TIMEOUT_MS,
  timeoutMessage = 'A conexão demorou mais que o esperado. Verifique sua internet e tente novamente.'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function getSupabaseSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  // Treat already-expired sessions as signed out
  if (data.session?.expires_at && data.session.expires_at * 1000 < Date.now()) {
    return null;
  }
  return data.session;
}

export async function getSupabaseUser(): Promise<User | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await withAuthTimeout(
      supabase.auth.getUser(),
      DEFAULT_AUTH_TIMEOUT_MS,
      'Tempo esgotado ao validar sua sessão.'
    );
    if (error) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function signInSupabaseWithEmail(
  email: string,
  password: string,
  captchaToken?: string,
  onPwnedWarning?: (warning: string) => void
): Promise<SupabaseAuthResult<Session | null>> {
  if (!supabase) {
    return { data: null, error: 'Autenticação indisponível no momento.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!validateEmail(cleanEmail)) {
    return { data: null, error: 'Informe um e-mail válido.' };
  }
  if (!password || password.length < 1) {
    return { data: null, error: 'Informe sua senha.' };
  }

  // Client-side UX throttle (complements authoritative Supabase Auth server rate limits)
  const rateKey = `${LOGIN_RATE_KEY_PREFIX}${cleanEmail}`;
  const status = checkRateLimit(rateKey, 5, 60_000);
  if (!status.allowed) {
    return {
      data: null,
      error: `Muitas tentativas consecutivas. Aguarde ${status.retryAfterSeconds}s e tente novamente.`,
      retryAfterSeconds: status.retryAfterSeconds,
    };
  }

  let data: { session: Session | null };
  let error: { message: string; status?: number } | null;
  try {
    const res = await withAuthTimeout(
      supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
        options: captchaToken ? { captchaToken } : undefined,
      }),
      DEFAULT_AUTH_TIMEOUT_MS
    );
    data = res.data;
    error = res.error;
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Tempo esgotado ao tentar entrar. Tente novamente.',
    };
  }

  if (error) {
    const updated = recordRateLimitAttempt(rateKey, 5, 60_000, 5 * 60_000);
    return {
      data: null,
      error:
        !updated.allowed
          ? `Acesso temporariamente pausado por ${updated.retryAfterSeconds}s após várias tentativas.`
          : toSafeUserError(error.message, error.status),
      retryAfterSeconds: updated.retryAfterSeconds || undefined,
    };
  }

  resetRateLimit(rateKey);

  // Non-blocking advisory HIBP check: never delays login completion or redirect
  if (onPwnedWarning) {
    void checkPasswordPwned(password)
      .then((hibp) => {
        if (hibp.checked && hibp.pwned) {
          onPwnedWarning(
            'Atenção: esta senha apareceu em vazamentos públicos conhecidos. Recomendamos alterá-la em breve.'
          );
        }
      })
      .catch(() => undefined);
  }

  return { data: data.session, error: null, pwnedWarning: null };
}

export interface SignUpProfileData {
  fullName?: string;
  phone?: string;
}

export async function signUpSupabaseWithEmail(
  email: string,
  password: string,
  captchaToken?: string,
  profileData?: SignUpProfileData
): Promise<SupabaseAuthResult<Session | null>> {
  if (!supabase) {
    return { data: null, error: 'Cadastro indisponível no momento.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!validateEmail(cleanEmail)) {
    return { data: null, error: 'Informe um e-mail válido.' };
  }

  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.valid) {
    return { data: null, error: pwCheck.message };
  }

  const rate = checkRateLimit(SIGNUP_RATE_KEY, 4, 10 * 60_000);
  if (!rate.allowed) {
    return {
      data: null,
      error: `Muitas solicitações de cadastro. Aguarde ${rate.retryAfterSeconds}s.`,
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  // Block leaked passwords on signup submit using k-anonymity (only 5 SHA-1 prefix chars sent)
  const hibp = await checkPasswordPwned(password);
  if (hibp.checked && hibp.pwned) {
    return {
      data: null,
      error: 'Esta senha já apareceu em vazamentos conhecidos. Escolha outra senha mais segura.',
    };
  }

  recordRateLimitAttempt(SIGNUP_RATE_KEY, 4, 10 * 60_000, 10 * 60_000);

  // Strictly whitelist non-privileged profile fields — NEVER send role or is_active from client
  const safeMetadata: Record<string, string> = {};
  if (profileData?.fullName) {
    const cleanName = sanitizeText(profileData.fullName, 120);
    if (cleanName) safeMetadata.full_name = cleanName;
  }
  if (profileData?.phone) {
    const cleanPhone = sanitizeText(profileData.phone, 24);
    if (cleanPhone) safeMetadata.phone = cleanPhone;
  }

  const signUpOptions: {
    captchaToken?: string;
    data?: Record<string, string>;
    emailRedirectTo?: string;
  } = {};
  if (captchaToken) signUpOptions.captchaToken = captchaToken;
  if (Object.keys(safeMetadata).length > 0) signUpOptions.data = safeMetadata;
  if (typeof window !== 'undefined' && window.location?.origin) {
    signUpOptions.emailRedirectTo = `${window.location.origin}/#/entrar`;
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: Object.keys(signUpOptions).length > 0 ? signUpOptions : undefined,
  });
  return {
    data: data.session,
    error: error ? toSafeUserError(error.message, error.status) : null,
  };
}

export async function requestPasswordResetEmail(
  email: string,
  captchaToken?: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!supabase) {
    return { ok: false, error: 'Recuperação de senha indisponível no momento.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!validateEmail(cleanEmail)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  const rate = checkRateLimit('auth_reset_' + cleanEmail, 3, 10 * 60_000);
  if (!rate.allowed) {
    return {
      ok: false,
      error: `Aguarde ${rate.retryAfterSeconds}s antes de solicitar novo link.`,
    };
  }
  recordRateLimitAttempt('auth_reset_' + cleanEmail, 3, 10 * 60_000, 10 * 60_000);
  await supabase.auth.resetPasswordForEmail(
    cleanEmail,
    captchaToken ? { captchaToken } : undefined
  );
  // Neutral response to prevent account enumeration
  return { ok: true, error: null };
}

export async function signOutSupabase(): Promise<{ error: string | null }> {
  if (!supabase) return { error: null };
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  return { error: error ? toSafeUserError(error.message, error.status) : null };
}

export async function signOutSupabaseGlobal(): Promise<{ error: string | null }> {
  if (!supabase) return { error: null };
  const { error } = await supabase.auth.signOut({ scope: 'global' });
  return { error: error ? toSafeUserError(error.message, error.status) : null };
}

export function onSupabaseAuthChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  if (!supabase) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange(callback);
  return () => data.subscription.unsubscribe();
}
