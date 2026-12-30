// Free Have I Been Pwned (Pwned Passwords) k-anonymity check.
// Computes SHA-1 locally and sends ONLY the first 5 hex characters.
// Never sends the password or the full hash over the network.

export interface HibpCheckResult {
  checked: boolean;
  pwned: boolean;
  count: number;
  error?: string;
}

const HIBP_RANGE_ENDPOINT = 'https://api.pwnedpasswords.com/range/';
const HIBP_TIMEOUT_MS = 5000;

export async function sha1HexUpper(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-1', bytes);
    return Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, '0')
    )
      .join('')
      .toUpperCase();
  }
  // Fallback strictly for Node test runtimes without WebCrypto subtle
  const nodeCrypto = await import('node:crypto');
  return nodeCrypto.createHash('sha1').update(input, 'utf8').digest('hex').toUpperCase();
}

export async function checkPasswordPwned(
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<HibpCheckResult> {
  if (!password) {
    return { checked: false, pwned: false, count: 0 };
  }

  let fullHash = '';
  try {
    fullHash = await sha1HexUpper(password);
  } catch {
    return {
      checked: false,
      pwned: false,
      count: 0,
      error: 'Não foi possível verificar a segurança da senha neste navegador.',
    };
  }

  const prefix = fullHash.slice(0, 5);
  const suffix = fullHash.slice(5);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HIBP_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${HIBP_RANGE_ENDPOINT}${prefix}`, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        checked: false,
        pwned: false,
        count: 0,
        error: 'Serviço de verificação de vazamentos temporariamente indisponível.',
      };
    }

    const body = await response.text();
    const lines = body.split(/\r?\n/);
    for (const line of lines) {
      const [lineSuffix, countStr] = line.trim().split(':');
      if (lineSuffix && lineSuffix.toUpperCase() === suffix) {
        const count = Number.parseInt(countStr || '0', 10);
        if (Number.isFinite(count) && count > 0) {
          return { checked: true, pwned: true, count };
        }
      }
    }

    return { checked: true, pwned: false, count: 0 };
  } catch {
    // Fail-open on network/timeout so temporary HIBP outages never lock users out
    return {
      checked: false,
      pwned: false,
      count: 0,
      error: 'Não foi possível consultar a lista de senhas vazadas agora.',
    };
  } finally {
    clearTimeout(timer);
  }
}
