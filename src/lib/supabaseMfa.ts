import { supabase } from './supabase';
import {
  checkRateLimit,
  recordRateLimitAttempt,
  resetRateLimit,
  toSafeUserError,
} from './security';

export interface MfaFactorSummary {
  id: string;
  friendlyName: string;
  status: 'verified' | 'unverified';
  factorType: string;
}

export interface MfaEnrollmentResult {
  factorId: string;
  totpUri: string;
  secret: string;
}

export type MfaAssuranceLevel = 'aal1' | 'aal2' | null;

const MFA_RATE_PREFIX = 'auth_mfa_verify_';

export async function getMfaAssuranceLevel(): Promise<{
  currentLevel: MfaAssuranceLevel;
  nextLevel: MfaAssuranceLevel;
  error: string | null;
}> {
  if (!supabase) return { currentLevel: null, nextLevel: null, error: null };
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) {
    return {
      currentLevel: null,
      nextLevel: null,
      error: toSafeUserError(error.message),
    };
  }
  return {
    currentLevel: (data.currentLevel as MfaAssuranceLevel) ?? null,
    nextLevel: (data.nextLevel as MfaAssuranceLevel) ?? null,
    error: null,
  };
}

export async function listTotpFactors(): Promise<{
  factors: MfaFactorSummary[];
  error: string | null;
}> {
  if (!supabase) return { factors: [], error: null };
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    return { factors: [], error: toSafeUserError(error.message) };
  }
  const factors: MfaFactorSummary[] = (data.totp || []).map((f) => ({
    id: f.id,
    friendlyName: f.friendly_name || 'Autenticador (TOTP)',
    status: f.status === 'verified' ? 'verified' : 'unverified',
    factorType: f.factor_type,
  }));
  return { factors, error: null };
}

export async function enrollTotpMfa(
  friendlyName = 'Salão da Lili — Autenticador'
): Promise<{ data: MfaEnrollmentResult | null; error: string | null }> {
  if (!supabase) {
    return { data: null, error: 'Serviço de autenticação indisponível no momento.' };
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName,
  });
  if (error || !data) {
    const raw = (error?.message || '').toLowerCase();
    if (raw.includes('already exists') || raw.includes('friendly name')) {
      return {
        data: null,
        error: 'Já existe um autenticador com este nome (ativo ou pendente). Remova o fator pendente antes de cadastrar outro.',
      };
    }
    if (raw.includes('disabled') || raw.includes('not enabled')) {
      return {
        data: null,
        error: 'Verificação em duas etapas (2FA) não está habilitada neste ambiente.',
      };
    }
    return {
      data: null,
      error: toSafeUserError(error?.message || 'Não foi possível ativar o MFA.'),
    };
  }
  return {
    data: {
      factorId: data.id,
      totpUri: data.totp.uri,
      secret: data.totp.secret,
    },
    error: null,
  };
}

export async function verifyTotpMfaCode(
  factorId: string,
  code: string
): Promise<{ ok: boolean; error: string | null; retryAfterSeconds?: number }> {
  if (!supabase) return { ok: false, error: 'Serviço de autenticação indisponível no momento.' };
  if (!factorId) return { ok: false, error: 'Fator MFA inválido.' };

  const cleanCode = code.replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: 'Digite o código de 6 dígitos do aplicativo autenticador.' };
  }

  const rateKey = `${MFA_RATE_PREFIX}${factorId}`;
  const rl = checkRateLimit(rateKey, 5, 5 * 60_000);
  if (!rl.allowed) {
    return {
      ok: false,
      error: `Muitas tentativas de código MFA. Aguarde ${rl.retryAfterSeconds}s e tente novamente.`,
      retryAfterSeconds: rl.retryAfterSeconds,
    };
  }

  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error || !challenge.data) {
    return { ok: false, error: toSafeUserError(challenge.error?.message) };
  }
  const verify = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: cleanCode,
  });
  if (verify.error) {
    const next = recordRateLimitAttempt(rateKey, 5, 5 * 60_000, 5 * 60_000);
    return {
      ok: false,
      error: !next.allowed
        ? `Código bloqueado temporariamente por ${next.retryAfterSeconds}s após várias tentativas.`
        : 'Código MFA inválido ou expirado.',
      retryAfterSeconds: next.retryAfterSeconds || undefined,
    };
  }
  resetRateLimit(rateKey);
  return { ok: true, error: null };
}

export async function unenrollTotpMfa(
  factorId: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!supabase) return { ok: false, error: 'Serviço de autenticação indisponível no momento.' };
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    return { ok: false, error: toSafeUserError(error.message) };
  }
  return { ok: true, error: null };
}
