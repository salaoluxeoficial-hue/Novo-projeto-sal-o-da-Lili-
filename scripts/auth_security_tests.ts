import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { checkPasswordPwned, sha1HexUpper } from '../src/lib/hibp';
import { checkRateLimit, recordRateLimitAttempt, resetRateLimit } from '../src/lib/security';

let pass = 0;
let fail = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    pass++;
  } catch (err) {
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : String(err)}`);
    fail++;
  }
}

async function main() {
  // 1. Local SHA-1 vector
  await test('HIBP-01: SHA-1 local matches NIST/RFC vector for "password"', async () => {
    const hash = await sha1HexUpper('password');
    assert.equal(hash, '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
    assert.equal(hash.slice(0, 5), '5BAA6');
  });

  // 2. K-anonymity spy (only 5 prefix chars leave client)
  await test('HIBP-02: Only 5-char SHA-1 prefix sent; password/full hash/suffix never transmitted', async () => {
    const sample = 'MyS3cr3t!P@ssword#2026';
    const fullHash = await sha1HexUpper(sample);
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);

    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: unknown = undefined;

    const spyFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = Object.fromEntries(new Headers(init?.headers).entries());
      capturedBody = init?.body;
      return new Response('00000000000000000000000000000000000:0\n', { status: 200 });
    };

    const res = await checkPasswordPwned(sample, spyFetch);
    assert.equal(res.checked, true);
    assert.equal(res.pwned, false);
    assert.equal(capturedUrl, `https://api.pwnedpasswords.com/range/${prefix}`);
    assert.equal(capturedHeaders['add-padding'], 'true');
    assert.equal(capturedBody, undefined);
    assert.ok(!capturedUrl.includes(sample));
    assert.ok(!capturedUrl.includes(fullHash));
    assert.ok(!capturedUrl.includes(suffix));
  });

  // 3. Fail-open on HTTP 503
  await test('HIBP-03: Fail-open when HIBP returns HTTP 503', async () => {
    const errFetch: typeof fetch = async () => new Response('down', { status: 503 });
    const res = await checkPasswordPwned('password', errFetch);
    assert.equal(res.checked, false);
    assert.equal(res.pwned, false);
    assert.equal(res.count, 0);
    assert.ok(Boolean(res.error));
  });

  // 4. Fail-open on network exception
  await test('HIBP-04: Fail-open on network throw', async () => {
    const throwFetch: typeof fetch = async () => {
      throw new Error('network down');
    };
    const res = await checkPasswordPwned('password', throwFetch);
    assert.equal(res.checked, false);
    assert.equal(res.pwned, false);
    assert.equal(res.count, 0);
    assert.ok(Boolean(res.error));
  });

  // 5. LIVE HIBP test — compromised password
  await test('HIBP-05 (LIVE): Detects compromised password "password"', async () => {
    const res = await checkPasswordPwned('password');
    assert.equal(res.checked, true, `Expected checked=true, got error=${res.error}`);
    assert.equal(res.pwned, true);
    assert.ok(res.count > 1000, `Expected large breach count, got ${res.count}`);
    console.log(`      -> LIVE count for "password": ${res.count}`);
  });

  // 6. LIVE HIBP test — strong random uncompromised password
  await test('HIBP-06 (LIVE): Allows strong random uncompromised password', async () => {
    const randomPw = `Lili!${crypto.randomBytes(18).toString('base64url')}#9Z`;
    const res = await checkPasswordPwned(randomPw);
    assert.equal(res.checked, true, `Expected checked=true, got error=${res.error}`);
    assert.equal(res.pwned, false);
    assert.equal(res.count, 0);
  });

  // 7. Passkey support graceful fallback outside browser + source contract
  await test('PASSKEY-01: supabasePasskey checks isSecureContext, PublicKeyCredential, and iframe safely', () => {
    const src = readFileSync('src/lib/supabasePasskey.ts', 'utf8');
    assert.ok(src.includes("typeof window === 'undefined'"));
    assert.ok(src.includes('window.isSecureContext'));
    assert.ok(src.includes('window.PublicKeyCredential'));
    assert.ok(src.includes('isUserVerifyingPlatformAuthenticatorAvailable'));
    assert.ok(src.includes('supabase.auth.signInWithPasskey()'));
    assert.ok(src.includes('supabase.auth.registerPasskey()'));
    assert.ok(src.includes('supabase.auth.passkey.list()'));
    assert.ok(src.includes('supabase.auth.passkey.delete({ passkeyId })'));
  });

  // 7b. Verify session expiration & submit-only HIBP invariants
  await test('SESSION-01: supabaseAuth enforces expiration check, rate limits, neutral reset, and submit-only HIBP', () => {
    const authSrc = readFileSync('src/lib/supabaseAuth.ts', 'utf8');
    assert.ok(authSrc.includes('data.session.expires_at * 1000 < Date.now()'));
    assert.ok(authSrc.includes('resetPasswordForEmail'));
    assert.ok(authSrc.includes('checkRateLimit'));
    assert.ok(authSrc.includes('checkPasswordPwned(password)'));
    const mfaSrc = readFileSync('src/lib/supabaseMfa.ts', 'utf8');
    assert.ok(mfaSrc.includes('supabase.auth.mfa.enroll'));
    assert.ok(mfaSrc.includes('supabase.auth.mfa.challenge'));
    assert.ok(mfaSrc.includes('supabase.auth.mfa.verify'));
    assert.ok(mfaSrc.includes('supabase.auth.mfa.listFactors'));
    assert.ok(mfaSrc.includes('supabase.auth.mfa.unenroll'));
    assert.ok(mfaSrc.includes('supabase.auth.mfa.getAuthenticatorAssuranceLevel'));
    assert.ok(mfaSrc.includes('MFA_RATE_PREFIX'));
  });

  // 8. Installed @supabase/supabase-js exposes real MFA + Passkey APIs
  await test('SDK-01: @supabase/supabase-js exposes real MFA TOTP and native Passkey methods', async () => {
    const client = createClient('https://example.supabase.co', 'anon-key-placeholder');
    assert.equal(typeof client.auth.mfa.enroll, 'function');
    assert.equal(typeof client.auth.mfa.challenge, 'function');
    assert.equal(typeof client.auth.mfa.verify, 'function');
    assert.equal(typeof client.auth.mfa.listFactors, 'function');
    assert.equal(typeof client.auth.mfa.unenroll, 'function');
    assert.equal(typeof client.auth.mfa.getAuthenticatorAssuranceLevel, 'function');

    assert.equal(typeof client.auth.signInWithPasskey, 'function');
    assert.equal(typeof client.auth.registerPasskey, 'function');
    assert.equal(typeof client.auth.passkey.list, 'function');
    assert.equal(typeof client.auth.passkey.delete, 'function');
  });

  // 9. MFA verify rate-limit lockout logic (5 attempts / 5 min)
  await test('MFA-01: Rate limit locks out after 5 failed MFA verify attempts', () => {
    const key = 'auth_mfa_verify_test_factor';
    resetRateLimit(key);
    for (let i = 0; i < 4; i++) {
      const s = recordRateLimitAttempt(key, 5, 5 * 60_000, 5 * 60_000);
      assert.equal(s.allowed, true);
    }
    const locked = recordRateLimitAttempt(key, 5, 5 * 60_000, 5 * 60_000);
    assert.equal(locked.allowed, false);
    assert.ok(locked.retryAfterSeconds > 0);
    const check = checkRateLimit(key, 5, 5 * 60_000);
    assert.equal(check.allowed, false);
    resetRateLimit(key);
  });

  console.log(`\nSummary: ${pass} PASS, ${fail} FAIL`);
  if (fail > 0) process.exit(1);
}

void main();
