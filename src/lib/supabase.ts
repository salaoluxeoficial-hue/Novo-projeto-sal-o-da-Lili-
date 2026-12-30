import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isSecretSupabaseKey, isValidSupabaseUrl, toSafeUserError } from './security';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const rawPublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

const normalizedUrl = rawUrl ? rawUrl.replace(/\/+$/, '') : '';
const candidateKey = rawPublishableKey || '';

// Hard fail-closed guards: never initialize browser client with service_role/secret key or insecure HTTP
const hasSecretKey = isSecretSupabaseKey(candidateKey);
const hasValidUrl = normalizedUrl ? isValidSupabaseUrl(normalizedUrl) : false;

export const supabaseUrl = hasValidUrl ? normalizedUrl : '';
export const supabasePublishableKey = hasSecretKey ? '' : candidateKey;

export const supabaseConfigWarning: string | null = hasSecretKey
  ? 'Configuração bloqueada por segurança: chave privilegiada detectada no frontend.'
  : normalizedUrl && !hasValidUrl
  ? 'Configuração bloqueada por segurança: a URL do Supabase precisa usar HTTPS.'
  : null;

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabasePublishableKey && !hasSecretKey && hasValidUrl
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;

export interface SupabaseHealthResult {
  ok: boolean;
  status: number;
  error?: string;
}

export async function checkSupabaseAuthSettings(): Promise<SupabaseHealthResult> {
  if (supabaseConfigWarning) {
    return {
      ok: false,
      status: 0,
      error: supabaseConfigWarning,
    };
  }
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      status: 0,
      error: 'Conexão com o banco ainda não configurada neste ambiente.',
    };
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      method: 'GET',
      headers: {
        apikey: supabasePublishableKey,
      },
    });
    return {
      ok: response.ok,
      status: response.status,
      error: response.ok ? undefined : toSafeUserError(undefined, response.status),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: toSafeUserError(err instanceof Error ? err.message : undefined, 0),
    };
  }
}
