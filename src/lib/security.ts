import type { AppRole } from './supabaseSchema';

// ==================== 1. SECRETS & KEY SAFETY ====================
export function isSecretSupabaseKey(key: string): boolean {
  const k = (key || '').trim();
  if (!k) return false;
  if (k.startsWith('sb_secret_')) return true;
  if (k.toLowerCase().includes('service_role')) return true;
  // Decode JWT payload safely (without trusting signature) strictly to block accidental service_role key usage in browser
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const jsonStr =
        typeof atob === 'function'
          ? atob(padded)
          : Buffer.from(padded, 'base64').toString('utf8');
      const payload = JSON.parse(jsonStr) as { role?: string };
      if (payload.role === 'service_role' || payload.role === 'supabase_admin') {
        return true;
      }
    } catch {
      // Ignore non-JWT publishable keys
    }
  }
  return false;
}

export function isValidSupabaseUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'https:') return true;
    // Allow plain HTTP strictly on localhost for local dev
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ==================== 2. XSS & SAFE URLS ====================
const BLOCKED_URL_SCHEMES = /^\s*(javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*image\/svg)/i;

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || BLOCKED_URL_SCHEMES.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageSrc(src: string | null | undefined): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (BLOCKED_URL_SCHEMES.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  if (trimmed.startsWith('blob:')) return true;
  return isSafeHttpUrl(trimmed);
}

export function sanitizeText(value: string, maxLength = 500): string {
  if (typeof value !== 'string') return '';
  return value
    // Remove ASCII control characters except tab/newline
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    // Strip angle brackets commonly used for injected HTML/script tags
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

// ==================== 3. SQLI / POSTGREST FILTER SAFETY ====================
export function hasSuspiciousSqlPattern(input: string): boolean {
  if (!input) return false;
  const normalized = input.toLowerCase();
  const patterns = [
    /('\s*or\s+'?1'?\s*=\s*'?1)/i,
    /(;\s*(drop|delete|truncate|alter|update|insert|grant|revoke)\b)/i,
    /(\bunion\s+all?\s*select\b)/i,
    /(--\s*$|\/\*|\*\/)/,
  ];
  return patterns.some((re) => re.test(normalized));
}

export function escapePostgrestFilterValue(value: string): string {
  return value.replace(/[(),.*%\\"]/g, '').trim().slice(0, 120);
}

// ==================== 4. INPUT VALIDATION ====================
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateUUID(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  return UUID_RE.test(id.trim());
}

export function validateEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length > 254) return false;
  return EMAIL_RE.test(trimmed);
}

export function validatePhone(phone: string): boolean {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export interface PasswordValidationResult {
  valid: boolean;
  score: number;
  message: string;
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  if (typeof password !== 'string' || password.length < 8) {
    return {
      valid: false,
      score: 0,
      message: 'A senha deve ter pelo menos 8 caracteres.',
    };
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const score = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (password.length >= 8 && score >= 3) {
    return { valid: true, score, message: 'Senha forte.' };
  }
  return {
    valid: false,
    score,
    message: 'Use ao menos 3 tipos entre: letras maiúsculas, minúsculas, números e símbolos.',
  };
}

export function validatePositiveAmount(amount: unknown, max = 100_000): boolean {
  return (
    typeof amount === 'number' &&
    Number.isFinite(amount) &&
    amount >= 0 &&
    amount <= max
  );
}

export function validateIntegerRange(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

export function validateDateWindow(startsAt: string, endsAt: string): boolean {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  return Number.isFinite(start) && Number.isFinite(end) && end > start;
}

// ==================== 5. FILE UPLOAD SECURITY ====================
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const BLOCKED_EXTENSIONS = /\.(svg|svgz|html|htm|js|mjs|cjs|php|exe|sh|bat|xml)$/i;

export interface FileValidationResult {
  ok: boolean;
  error?: string;
}

export function validateImageFileMetadata(file: {
  name: string;
  type: string;
  size: number;
}): FileValidationResult {
  if (BLOCKED_EXTENSIONS.test(file.name || '')) {
    return {
      ok: false,
      error: 'Tipo de arquivo bloqueado por segurança. Envie apenas JPG, PNG, WEBP ou GIF.',
    };
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has((file.type || '').toLowerCase())) {
    return {
      ok: false,
      error: 'Formato não permitido. Utilize apenas imagens JPG, PNG, WEBP ou GIF.',
    };
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'A imagem deve ter no máximo 2 MB.',
    };
  }
  return { ok: true };
}

export function validateImageMagicBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 12) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return true;
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  // GIF: 47 49 46 38 (GIF87a / GIF89a)
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return true;
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

export async function validateImageFile(file: File): Promise<FileValidationResult> {
  const meta = validateImageFileMetadata(file);
  if (!meta.ok) return meta;
  try {
    const header = await file.slice(0, 16).arrayBuffer();
    if (!validateImageMagicBytes(new Uint8Array(header))) {
      return {
        ok: false,
        error: 'O conteúdo real do arquivo não corresponde a uma imagem válida.',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Não foi possível validar o arquivo enviado.' };
  }
}

// ==================== 6. BRUTE-FORCE & RATE LIMITING ====================
interface RateLimitBucket {
  attempts: number[];
  lockedUntil: number;
}

const memoryBuckets = new Map<string, RateLimitBucket>();

const RL_PREFIX = 'be_sec_rl_';

function readBucket(key: string): RateLimitBucket {
  const mem = memoryBuckets.get(key);
  if (mem) return mem;
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(RL_PREFIX + key);
      if (raw) {
        const parsed = JSON.parse(raw) as RateLimitBucket;
        if (Array.isArray(parsed.attempts) && typeof parsed.lockedUntil === 'number') {
          memoryBuckets.set(key, parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return { attempts: [], lockedUntil: 0 };
}

function writeBucket(key: string, bucket: RateLimitBucket): void {
  memoryBuckets.set(key, bucket);
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(RL_PREFIX + key, JSON.stringify(bucket));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export interface RateLimitStatus {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  maxAttempts = 5,
  windowMs = 60_000,
  now = Date.now()
): RateLimitStatus {
  const bucket = readBucket(key);
  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      remainingAttempts: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
    };
  }
  const recent = bucket.attempts.filter((t) => now - t < windowMs);
  return {
    allowed: recent.length < maxAttempts,
    remainingAttempts: Math.max(0, maxAttempts - recent.length),
    retryAfterSeconds: 0,
  };
}

export function recordRateLimitAttempt(
  key: string,
  maxAttempts = 5,
  windowMs = 60_000,
  lockoutMs = 5 * 60_000,
  now = Date.now()
): RateLimitStatus {
  const bucket = readBucket(key);
  const recent = bucket.attempts.filter((t) => now - t < windowMs);
  recent.push(now);
  const lockedUntil = recent.length >= maxAttempts ? now + lockoutMs : 0;
  writeBucket(key, { attempts: recent, lockedUntil });
  if (lockedUntil > now) {
    return {
      allowed: false,
      remainingAttempts: 0,
      retryAfterSeconds: Math.ceil(lockoutMs / 1000),
    };
  }
  return {
    allowed: true,
    remainingAttempts: Math.max(0, maxAttempts - recent.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(key: string): void {
  memoryBuckets.delete(key);
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(RL_PREFIX + key);
    } catch {
      // Ignore
    }
  }
}

// ==================== 7. CSRF & ORIGIN HELPERS ====================
export function generateCsrfToken(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    throw new Error('Gerador criptográfico seguro indisponível.');
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreateSessionCsrfToken(): string {
  const key = 'be_sec_csrf_token';
  if (typeof sessionStorage !== 'undefined') {
    try {
      const existing = sessionStorage.getItem(key);
      if (existing && /^[0-9a-f]{48}$/.test(existing)) return existing;
      const token = generateCsrfToken(24);
      sessionStorage.setItem(key, token);
      return token;
    } catch {
      // Fallback to fresh ephemeral token
    }
  }
  return generateCsrfToken(24);
}

export function isSameOriginUrl(targetUrl: string, currentOrigin: string): boolean {
  try {
    const t = new URL(targetUrl, currentOrigin);
    return t.origin === currentOrigin;
  } catch {
    return false;
  }
}

// ==================== 8. SAFE ERROR SANITIZATION ====================
export function toSafeUserError(
  rawMessage: string | undefined | null,
  httpStatus?: number,
  code?: string
): string {
  const lower = (rawMessage || '').toLowerCase();

  if (code === '42501' || lower.includes('permission denied') || lower.includes('row-level security')) {
    return 'Acesso negado para esta operação. Verifique suas permissões.';
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid email or password')) {
    return 'E-mail ou senha inválidos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirme seu e-mail antes de acessar sua conta.';
  }
  if (lower.includes('user already registered') || code === '23505') {
    return 'Já existe um registro com estes dados.';
  }
  if (lower.includes('rate limit') || httpStatus === 429) {
    return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
  }
  if (lower.includes('jwt') || lower.includes('not authenticated') || httpStatus === 401) {
    return 'Sessão expirada ou não autenticada. Faça login novamente.';
  }
  if (httpStatus === 403) {
    return 'Você não tem permissão para realizar esta ação.';
  }
  if (code === '22P02' || code === '23502' || code === '23514') {
    return 'Dados inválidos. Revise os campos informados.';
  }
  if (lower.includes('fetch') || lower.includes('network') || httpStatus === 0) {
    return 'Não foi possível conectar ao servidor agora. Tente novamente em instantes.';
  }
  if (
    lower.includes('select ') ||
    lower.includes('postgres') ||
    lower.includes('relation "') ||
    lower.includes('column "') ||
    lower.includes('stack') ||
    lower.includes('sql') ||
    lower.includes('schema') ||
    lower.includes('function ')
  ) {
    return 'Não foi possível concluir a operação. Tente novamente ou contate o suporte.';
  }
  return 'Operação não pôde ser concluída. Tente novamente.';
}

// ==================== 9. STRICT RBAC MATRIX ====================
export type SecurityAction =
  | 'manage_roles'
  | 'manage_settings'
  | 'view_audit_logs'
  | 'manage_finance'
  | 'manage_catalog'
  | 'manage_inventory'
  | 'manage_social'
  | 'manage_promotions'
  | 'manage_schedule_all'
  | 'manage_schedule_own'
  | 'manage_notifications'
  | 'create_appointment'
  | 'chat_own'
  | 'edit_profile_own';

export const ROLE_PERMISSION_MATRIX: Record<AppRole, readonly SecurityAction[]> = {
  admin: [
    'manage_roles',
    'manage_settings',
    'view_audit_logs',
    'manage_finance',
    'manage_catalog',
    'manage_inventory',
    'manage_social',
    'manage_promotions',
    'manage_schedule_all',
    'manage_schedule_own',
    'manage_notifications',
    'create_appointment',
    'chat_own',
    'edit_profile_own',
  ],
  manager: [
    'manage_finance',
    'manage_catalog',
    'manage_inventory',
    'manage_social',
    'manage_promotions',
    'manage_schedule_all',
    'manage_schedule_own',
    'manage_notifications',
    'create_appointment',
    'chat_own',
    'edit_profile_own',
  ],
  professional: [
    'manage_schedule_own',
    'create_appointment',
    'chat_own',
    'edit_profile_own',
  ],
  client: [
    'create_appointment',
    'chat_own',
    'edit_profile_own',
  ],
};

export function canPerformAction(
  role: AppRole | null | undefined,
  action: SecurityAction
): boolean {
  if (!role) return false;
  return ROLE_PERMISSION_MATRIX[role]?.includes(action) ?? false;
}

export function canAccessPanel(
  role: AppRole | null | undefined,
  panel: 'admin' | 'professional' | 'client'
): boolean {
  if (!role) return false;
  if (panel === 'admin') return role === 'admin' || role === 'manager';
  if (panel === 'professional') {
    return role === 'admin' || role === 'manager' || role === 'professional';
  }
  return true;
}

export function getAuthorizedHomeRoute(
  role: AppRole | null | undefined
): '/admin' | '/profissional' | '/perfil' {
  if (role === 'admin' || role === 'manager') return '/admin';
  if (role === 'professional') return '/profissional';
  return '/perfil';
}

// ==================== 10. LGPD HELPERS ====================
export const LGPD_CONSENT_KEY = 'be_lgpd_consent_v1';
export const LGPD_CONSENT_VERSION = '2026-12-v1';

export interface LgpdConsentRecord {
  version: string;
  accepted: boolean;
  marketingAllowed: boolean;
  updatedAt: string;
}

export function getLgpdConsent(): LgpdConsentRecord | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LGPD_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LgpdConsentRecord;
    if (typeof parsed.accepted !== 'boolean') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLgpdConsent(accepted: boolean, marketingAllowed: boolean): LgpdConsentRecord {
  const record: LgpdConsentRecord = {
    version: LGPD_CONSENT_VERSION,
    accepted,
    marketingAllowed,
    updatedAt: new Date().toISOString(),
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LGPD_CONSENT_KEY, JSON.stringify(record));
    } catch {
      // Ignore quota
    }
  }
  return record;
}

export function buildLgpdExportPayload(input: {
  profile: Record<string, unknown>;
  appointments: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  consent: LgpdConsentRecord | null;
}) {
  return {
    exportadoEm: new Date().toISOString(),
    finalidade: 'Portabilidade e acesso aos dados pessoais (LGPD — Lei nº 13.709/2018)',
    consentimento: input.consent,
    titular: {
      nome: input.profile.name ?? null,
      email: input.profile.email ?? null,
      telefone: input.profile.phone ?? null,
      dataNascimento: input.profile.birthDate ?? null,
      preferencias: input.profile.preferences ?? null,
    },
    agendamentos: input.appointments.map((a) => ({
      data: a.date ?? a.starts_at ?? null,
      horario: a.time ?? null,
      status: a.status ?? null,
      valor: a.totalPrice ?? a.total_amount ?? null,
    })),
    pedidos: input.orders.map((o) => ({
      data: o.date ?? null,
      status: o.status ?? null,
      total: o.total ?? null,
    })),
  };
}
