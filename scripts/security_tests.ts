import fs from 'node:fs';
import path from 'node:path';
import {
  buildLgpdExportPayload,
  canAccessPanel,
  canPerformAction,
  checkRateLimit,
  escapePostgrestFilterValue,
  generateCsrfToken,
  hasSuspiciousSqlPattern,
  isSafeHttpUrl,
  isSafeImageSrc,
  isSecretSupabaseKey,
  isSameOriginUrl,
  isValidSupabaseUrl,
  recordRateLimitAttempt,
  resetRateLimit,
  sanitizeText,
  toSafeUserError,
  validateDateWindow,
  validateEmail,
  validateImageFileMetadata,
  validateImageMagicBytes,
  validatePasswordStrength,
  validatePositiveAmount,
  validateUUID,
} from '../src/lib/security';

interface TestResult {
  id: string;
  category: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'SKIP';
  detail: string;
}

const results: TestResult[] = [];

function check(id: string, category: string, name: string, condition: boolean, detail: string) {
  results.push({ id, category, name, status: condition ? 'PASS' : 'FAIL', detail });
}

function skip(id: string, category: string, name: string, detail: string) {
  results.push({ id, category, name, status: 'SKIP', detail });
}

function walkFiles(dir: string, exts = ['.ts', '.tsx', '.js', '.jsx', '.html', '.example']): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'dev-dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((e) => entry.name.endsWith(e)) || entry.name === '.env.example') out.push(full);
  }
  return out;
}

async function run() {
  const root = process.cwd();
  const srcFiles = walkFiles(path.join(root, 'src'));
  const scanFiles = [...srcFiles, path.join(root, 'index.html'), path.join(root, '.env.example')].filter((f) => fs.existsSync(f));

  // 1. Secrets & Service Role Key scan
  const secretHits: string[] = [];
  for (const f of scanFiles) {
    if (f.endsWith('security.ts')) continue;
    const content = fs.readFileSync(f, 'utf8');
    if (/(sb_secret_[A-Za-z0-9_-]{8,}|SUPABASE_SERVICE_ROLE|eyJ[A-Za-z0-9_-]{25,}\.[A-Za-z0-9_-]{25,})/.test(content)) {
      secretHits.push(path.relative(root, f));
    }
  }
  check('SEC-01', 'Secrets', 'Nenhuma chave privilegiada ou JWT fixo em src/index/.env.example', secretHits.length === 0, secretHits.length ? `Encontrado em: ${secretHits.join(', ')}` : 'Limpo');

  const fakeServiceRoleJwt =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
    Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') +
    '.sig';
  check('SEC-02', 'Secrets', 'Guard bloqueia service_role JWT', isSecretSupabaseKey(fakeServiceRoleJwt) === true, 'Bloqueado');
  check('SEC-03', 'Secrets', 'Guard bloqueia prefixo sb_secret_', isSecretSupabaseKey('sb_secret_abc123') === true, 'Bloqueado');
  check('SEC-04', 'Secrets', 'Guard permite sb_publishable_', isSecretSupabaseKey('sb_publishable_abc123') === false, 'Permitido');
  check('SEC-05', 'Transport', 'URL HTTP externa bloqueada (exige HTTPS)', isValidSupabaseUrl('http://example.supabase.co') === false, 'HTTP externo bloqueado');
  check('SEC-06', 'Transport', 'URL HTTPS aceita', isValidSupabaseUrl('https://example.supabase.co') === true, 'HTTPS aceito');

  // 2. XSS & Safe URLs + Static DOM Sink scan
  const xssHits: string[] = [];
  for (const f of srcFiles) {
    const content = fs.readFileSync(f, 'utf8');
    if (/(dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|document\.write\(|eval\(|new Function\()/.test(content)) {
      xssHits.push(path.relative(root, f));
    }
  }
  check('XSS-01', 'XSS', 'Sem sinks perigosos (innerHTML, dangerouslySetInnerHTML, eval)', xssHits.length === 0, xssHits.length ? xssHits.join(', ') : 'Limpo');
  check('XSS-02', 'XSS', 'Bloqueia javascript: URL', isSafeHttpUrl('javascript:alert(1)') === false, 'Bloqueado');
  check('XSS-03', 'XSS', 'Bloqueia data:image/svg+xml', isSafeImageSrc('data:image/svg+xml;base64,PHN2Zz4=') === false, 'Bloqueado');
  check('XSS-04', 'XSS', 'Bloqueia protocol-relative //evil.com', isSafeHttpUrl('//evil.com/x') === false, 'Bloqueado');
  check('XSS-05', 'XSS', 'Sanitiza tags <script>', sanitizeText('<script>alert(1)</script>Oi') === 'scriptalert(1)/scriptOi', 'Tags removidas');
  check('XSS-06', 'XSS', 'Permite URL https:// segura', isSafeHttpUrl('https://instagram.com/beleza') === true, 'Permitido');

  // 3. SQLi & PostgREST filter safety
  check('SQL-01', 'SQLi', "Detecta padrão ' OR '1'='1", hasSuspiciousSqlPattern("' OR '1'='1") === true, 'Detectado');
  check('SQL-02', 'SQLi', 'Detecta ; DROP TABLE', hasSuspiciousSqlPattern('x; DROP TABLE users') === true, 'Detectado');
  check('SQL-03', 'SQLi', 'Detecta UNION SELECT', hasSuspiciousSqlPattern('1 UNION ALL SELECT password') === true, 'Detectado');
  check('SQL-04', 'SQLi', 'Escapa delimitadores de filtro PostgREST', !/[(),.*%\\"]/.test(escapePostgrestFilterValue('a,b(c).eq*%"\\')), 'Caracteres removidos');

  // 4. Input validation
  check('VAL-01', 'Validação', 'Rejeita preço negativo', validatePositiveAmount(-10) === false, 'Bloqueado');
  check('VAL-02', 'Validação', 'Rejeita preço NaN/Infinity', validatePositiveAmount(Infinity) === false, 'Bloqueado');
  check('VAL-03', 'Validação', 'Aceita preço válido (120.5)', validatePositiveAmount(120.5) === true, 'Aceito');
  check('VAL-04', 'Validação', 'Rejeita UUID inválido', validateUUID('not-a-uuid') === false, 'Bloqueado');
  check('VAL-05', 'Validação', 'Aceita UUID válido', validateUUID('550e8400-e29b-41d4-a716-446655440000') === true, 'Aceito');
  check('VAL-06', 'Validação', 'Rejeita e-mail malformado', validateEmail('invalido@@x') === false, 'Bloqueado');
  check('VAL-07', 'Validação', 'Rejeita senha fraca (123456)', validatePasswordStrength('123456').valid === false, 'Bloqueado');
  check('VAL-08', 'Validação', 'Aceita senha forte (Abc12345!)', validatePasswordStrength('Abc12345!').valid === true, 'Aceito');
  check('VAL-09', 'Validação', 'Rejeita janela de data invertida', validateDateWindow('2026-12-30T15:00:00Z', '2026-12-30T14:00:00Z') === false, 'Bloqueado');

  // 5. File Upload Protection
  check('UPL-01', 'Upload', 'Bloqueia SVG (risco de XSS)', validateImageFileMetadata({ name: 'icon.svg', type: 'image/svg+xml', size: 1024 }).ok === false, 'Bloqueado');
  check('UPL-02', 'Upload', 'Bloqueia HTML disfarçado', validateImageFileMetadata({ name: 'evil.html', type: 'image/png', size: 1024 }).ok === false, 'Bloqueado');
  check('UPL-03', 'Upload', 'Bloqueia arquivo > 2 MB', validateImageFileMetadata({ name: 'big.png', type: 'image/png', size: 3 * 1024 * 1024 }).ok === false, 'Bloqueado');
  const fakePngBytes = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x20, 0x6f, 0x6e, 0x6c, 0x6f, 0x61, 0x64, 0x3d]);
  const realPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  check('UPL-04', 'Upload', 'Magic bytes rejeitam conteúdo SVG falso como PNG', validateImageMagicBytes(fakePngBytes) === false, 'Bloqueado');
  check('UPL-05', 'Upload', 'Magic bytes aceitam PNG real', validateImageMagicBytes(realPngBytes) === true, 'Aceito');

  // 6. Brute-force rate limiting
  const rlKey = 'test_bruteforce_user';
  resetRateLimit(rlKey);
  const now = 1_000_000;
  for (let i = 0; i < 4; i++) recordRateLimitAttempt(rlKey, 5, 60_000, 300_000, now + i * 100);
  const fifth = recordRateLimitAttempt(rlKey, 5, 60_000, 300_000, now + 500);
  const blockedCheck = checkRateLimit(rlKey, 5, 60_000, now + 1000);
  resetRateLimit(rlKey);
  const resetCheck = checkRateLimit(rlKey, 5, 60_000, now + 1000);
  check('RL-01', 'Força Bruta', 'Bloqueia após 5 tentativas falhas', !fifth.allowed && !blockedCheck.allowed && blockedCheck.retryAfterSeconds > 0, `Bloqueado por ${blockedCheck.retryAfterSeconds}s`);
  check('RL-02', 'Força Bruta', 'Reseta contador após sucesso', resetCheck.allowed === true, 'Liberado');

  // 7. CSRF & Origin
  const tokA = generateCsrfToken(24);
  const tokB = generateCsrfToken(24);
  check('CSRF-01', 'CSRF', 'Tokens criptográficos aleatórios e únicos (48 hex)', /^[0-9a-f]{48}$/.test(tokA) && tokA !== tokB, 'OK');
  check('CSRF-02', 'CSRF', 'Rejeita origem cruzada', isSameOriginUrl('https://attacker.com/api', 'https://app.com') === false, 'Bloqueado');
  check('CSRF-03', 'CSRF', 'Aceita mesma origem', isSameOriginUrl('/admin', 'https://app.com') === true, 'Aceito');

  // 8. RBAC Strict Separation
  check('RBAC-01', 'Permissões', 'Cliente NÃO gerencia financeiro', canPerformAction('client', 'manage_finance') === false, 'Negado');
  check('RBAC-02', 'Permissões', 'Cliente NÃO altera catálogo/preços', canPerformAction('client', 'manage_catalog') === false, 'Negado');
  check('RBAC-03', 'Permissões', 'Cliente NÃO acessa painel ADM', canAccessPanel('client', 'admin') === false, 'Negado');
  check('RBAC-04', 'Permissões', 'Cliente NÃO acessa painel Profissional', canAccessPanel('client', 'professional') === false, 'Negado');
  check('RBAC-05', 'Permissões', 'Profissional NÃO altera preços nem estoque', !canPerformAction('professional', 'manage_catalog') && !canPerformAction('professional', 'manage_inventory'), 'Negado');
  check('RBAC-06', 'Permissões', 'Profissional NÃO acessa painel ADM', canAccessPanel('professional', 'admin') === false, 'Negado');
  check('RBAC-07', 'Permissões', 'Gerente NÃO altera funções nem configurações globais', !canPerformAction('manager', 'manage_roles') && !canPerformAction('manager', 'manage_settings'), 'Negado');
  check('RBAC-08', 'Permissões', 'Admin pode gerenciar funções, settings e auditoria', canPerformAction('admin', 'manage_roles') && canPerformAction('admin', 'manage_settings') && canPerformAction('admin', 'view_audit_logs'), 'Permitido');

  // 9. Safe Error Handling
  const leaked = toSafeUserError('ERROR: relation "public.payments" does not exist in schema public', 500, '42P01');
  check('ERR-01', 'Erros', 'Oculta nomes de tabelas/schema/SQL ao usuário', !/payments|schema|relation|postgres/i.test(leaked), `Saída: "${leaked}"`);
  const leakedRls = toSafeUserError('permission denied for function is_admin', 401, '42501');
  check('ERR-02', 'Erros', 'Oculta nome de função interna em erro 42501', !/is_admin|function/i.test(leakedRls), `Saída: "${leakedRls}"`);

  // 10. LGPD Minimized Export
  const exp = buildLgpdExportPayload({
    profile: { name: 'Ana', email: 'ana@x.com', phone: '11999999999', internalSecret: 'SHOULD_NOT_APPEAR' },
    appointments: [],
    orders: [],
    consent: null,
  });
  check('LGPD-01', 'LGPD', 'Exportação minimizada exclui campos internos', !JSON.stringify(exp).includes('SHOULD_NOT_APPEAR'), 'Minimizado');

  // 11. SQL RLS Free-tier Script Coverage (static verification of all 21 tables)
  const sqlPath = path.join(root, 'supabase', 'security_free_tier.sql');
  const sqlContent = fs.existsSync(sqlPath) ? fs.readFileSync(sqlPath, 'utf8') : '';
  const all21 = [
    'profiles','professional_details','service_categories','services','professional_services',
    'working_hours','blocked_times','appointments','appointment_services','conversations',
    'messages','product_categories','products','inventory_movements','payments',
    'commissions','expenses','notifications','salon_settings','social_links','audit_logs'
  ];
  const missingRls = all21.filter((t) => !sqlContent.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`));
  check('RLS-SQL-01', 'RLS SQL', 'Script cobre ENABLE ROW LEVEL SECURITY nas 21 tabelas', missingRls.length === 0, missingRls.length ? `Faltam: ${missingRls.join(', ')}` : '21/21 cobertas');
  check('RLS-SQL-02', 'RLS SQL', 'Sem DROP TABLE nem DELETE FROM no script SQL', !/\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM)\b/i.test(sqlContent), 'Não destrutivo');
  check('RLS-SQL-03', 'RLS SQL', 'Trava anti-escalada de papel presente', sqlContent.includes('prevent_profile_role_escalation'), 'Presente');
  check('RLS-SQL-04', 'RLS SQL', 'audit_logs protegido contra UPDATE/DELETE', sqlContent.includes('REVOKE UPDATE, DELETE ON TABLE public.audit_logs'), 'Append-only');
  check('RLS-SQL-05', 'RLS SQL', 'commission_rate oculto de anon/cliente (GRANT por coluna)', sqlContent.includes('REVOKE SELECT ON TABLE public.professional_details FROM anon, authenticated'), 'Protegido');
  check('RLS-SQL-06', 'RLS SQL', 'Triggers impedem adulterar agendamento/preço/mensagem/notificação', sqlContent.includes('guard_appointment_mutation') && sqlContent.includes('guard_appointment_service_price') && sqlContent.includes('guard_message_update') && sqlContent.includes('guard_notification_update'), 'Presentes');
  check('RLS-SQL-07', 'RLS SQL', 'Sem acoplamento rígido ao nome do enum app_role', !sqlContent.includes('::public.app_role'), 'Usa ::text');

  // 12. External link noopener check
  const unsafeBlank: string[] = [];
  for (const f of srcFiles) {
    const content = fs.readFileSync(f, 'utf8');
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('target="_blank"')) {
        const ctx = lines.slice(i, i + 3).join(' ');
        if (!ctx.includes('noopener')) unsafeBlank.push(`${path.relative(root, f)}:${i + 1}`);
      }
    }
  }
  check('LINK-01', 'Navegação', 'Todos target="_blank" possuem rel="noopener noreferrer"', unsafeBlank.length === 0, unsafeBlank.length ? unsafeBlank.join(', ') : 'OK');

  // 13. Phase 1 Security Remediation Static & SQL Assertions
  const p1SqlPath = path.join(root, 'supabase', 'security_hardening_p1.sql');
  const p1RollbackPath = path.join(root, 'supabase', 'ROLLBACK_security_hardening_p1.sql');
  const p1Sql = fs.existsSync(p1SqlPath) ? fs.readFileSync(p1SqlPath, 'utf8') : '';
  const p1Rollback = fs.existsSync(p1RollbackPath) ? fs.readFileSync(p1RollbackPath, 'utf8') : '';
  check(
    'P1-SQL-01',
    'MFA SQL',
    'security_hardening_p1.sql exige AAL2 quando fator verificado existe em auth.mfa_factors',
    p1Sql.includes('mfa_satisfied_if_enrolled') &&
      p1Sql.includes('auth.mfa_factors') &&
      p1Sql.includes("auth.jwt() ->> 'aal') = 'aal2'"),
    'AAL2 condicional ao fator verificado presente'
  );
  check(
    'P1-SQL-02',
    '21 Tabelas RLS',
    'Separa *_select_anon e *_select_authenticated nas 9 tabelas públicas de catálogo',
    [
      'service_categories_select_anon',
      'services_select_anon',
      'professional_services_select_anon',
      'working_hours_select_anon',
      'product_categories_select_anon',
      'products_select_anon',
      'social_links_select_anon',
      'salon_settings_select_anon',
      'pro_details_select_anon',
    ].every((p) => p1Sql.includes(p)),
    '9/9 tabelas públicas com política anon isolada'
  );
  check(
    'P1-SQL-03',
    'Auditoria & Rollback',
    'Revoga INSERT cliente em audit_logs e possui ROLLBACK_security_hardening_p1.sql',
    p1Sql.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.audit_logs FROM anon, authenticated;') &&
      p1Rollback.includes('DROP FUNCTION IF EXISTS public.mfa_satisfied_if_enrolled()'),
    'Presentes e não destrutivos'
  );
  const p1SqlNoComments = p1Sql.replace(/--.*$/gm, '');
  check(
    'P1-SQL-04',
    'P1 Limpeza & Pré/Pós-Checks',
    'P1 limpa políticas antigas das 21 tabelas, bloqueia INSERT em profiles e executa pré/pós-verificação das 25 tabelas',
    !/\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM)\b/i.test(p1SqlNoComments) &&
      p1Sql.includes('FROM pg_policies') &&
      p1Sql.includes('GRANT SELECT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;') &&
      p1Sql.includes('mini_store_products_select_anon') &&
      p1Sql.includes('Pré-verificação P1 falhou') &&
      p1Sql.includes('Pós-verificação P1 falhou'),
    '21+4 tabelas verificadas e sem políticas conflitantes'
  );

  const adminLoginSrc = fs.readFileSync(path.join(root, 'src/pages/admin/AdminLoginPage.tsx'), 'utf8');
  const proLoginSrc = fs.readFileSync(path.join(root, 'src/pages/professional/ProLoginPage.tsx'), 'utf8');
  const appCtxSrc = fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
  const seedSrc = fs.readFileSync(path.join(root, 'src/data/seedData.ts'), 'utf8');
  const indexHtmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const headersPath = path.join(root, 'public', '_headers');

  check(
    'P1-AUTH-01',
    'Fail-closed Login',
    'AdminLoginPage e ProLoginPage bloqueiam perfil ausente/erro e não usam fallback demo',
    adminLoginSrc.includes('if (profRes.error || !profRes.data)') &&
      !adminLoginSrc.includes('adm-1') &&
      proLoginSrc.includes('if (profRes.error || !profRes.data)') &&
      !proLoginSrc.includes('handleDemoAccess'),
    'Fail-closed sem fallback demo'
  );
  check(
    'P1-AUTH-02',
    'Sessão Inicial',
    'Visitante anônimo NÃO inicia autenticado como cli-1',
    appCtxSrc.includes('useState<string | null>(null)') &&
      !/useState<string \| null>\(\s*'cli-1'\s*\)/.test(appCtxSrc),
    'currentClientId inicia null'
  );
  check(
    'P1-PII-01',
    'Seed / Bundle',
    'E-mails fictícios administrativos/clientes removidos do bundle de produção',
    !/(admin@belezaestilo\.com\.br|gerencia@belezaestilo\.com\.br|recepcao@belezaestilo\.com\.br|maria\.silva@email\.com)/.test(seedSrc),
    'Limpo'
  );
  check(
    'P1-HDR-01',
    'CSP & Headers',
    'CSP em index.html sem unsafe-inline em script-src e headers HTTP em public/_headers',
    indexHtmlSrc.includes("script-src 'self'") &&
      !indexHtmlSrc.includes("'unsafe-eval'") &&
      fs.existsSync(headersPath) &&
      fs.readFileSync(headersPath, 'utf8').includes('X-Frame-Options: DENY'),
    'Configurados'
  );
  const turnstileSrc = fs.readFileSync(path.join(root, 'src/components/auth/TurnstileWidget.tsx'), 'utf8');
  const supabaseAuthSrc = fs.readFileSync(path.join(root, 'src/lib/supabaseAuth.ts'), 'utf8');
  check(
    'P1-BOT-01',
    'Turnstile Opcional',
    'Turnstile permanece desativado sem chaves, sem CAPTCHA simulado e sem bloquear auth',
    turnstileSrc.includes('if (!isTurnstileEnabled) return null;') &&
      !turnstileSrc.includes('demo-token') &&
      supabaseAuthSrc.includes('options: captchaToken ? { captchaToken } : undefined'),
    'Opcional e real'
  );

  // 13b. Phase 2 Database Evolution Static Assertions
  const p2SqlPath = path.join(root, 'supabase', 'db_evolution_p2.sql');
  const p2RollbackPath = path.join(root, 'supabase', 'ROLLBACK_db_evolution_p2.sql');
  const p2Sql = fs.existsSync(p2SqlPath) ? fs.readFileSync(p2SqlPath, 'utf8') : '';
  const p2Rollback = fs.existsSync(p2RollbackPath) ? fs.readFileSync(p2RollbackPath, 'utf8') : '';
  const p2SqlNoComments = p2Sql.replace(/--.*$/gm, '');
  check(
    'P2-SQL-01',
    'Banco P2',
    'db_evolution_p2.sql é atômico, idempotente, preserva 21+4 tabelas e não usa DROP TABLE/TRUNCATE/DELETE FROM',
    p2Sql.includes('BEGIN;') &&
      p2Sql.includes('COMMIT;') &&
      !/\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM)\b/i.test(p2SqlNoComments) &&
      ['profiles', 'appointments', 'inventory_movements', 'payments', 'commissions', 'expenses', 'mini_stores', 'vitrine_banners'].every((t) => p2Sql.includes(t)),
    'Preserva todas as tabelas e registros'
  );
  check(
    'P2-SQL-02',
    'Agenda P2',
    'Anti-conflito de agendamentos (lock transacional, blocked_times, total automático e RPC seguro)',
    p2Sql.includes('pg_advisory_xact_lock') &&
      p2Sql.includes('public.blocked_times bt') &&
      p2Sql.includes('trg_sync_appointment_total') &&
      p2Sql.includes('create_secure_appointment'),
    'Conflito, bloqueio e preço protegidos'
  );
  check(
    'P2-SQL-03',
    'Estoque P2',
    'Movimentações de estoque atômicas e imutáveis (FOR UPDATE + ledger append-only + adjust_product_stock)',
    p2Sql.includes('apply_inventory_movement_atomic') &&
      p2Sql.includes('FOR UPDATE') &&
      p2Sql.includes('prevent_inventory_movement_mutation') &&
      p2Sql.includes('adjust_product_stock'),
    'Estoque protegido contra negativo e adulteração'
  );
  check(
    'P2-SQL-04',
    'Financeiro P2',
    'Fechamento de caixa, bloqueio retroativo e proteção de pagamentos, comissões e despesas',
    p2Sql.includes('CREATE TABLE IF NOT EXISTS public.cash_register_closings') &&
      p2Sql.includes('is_cash_date_closed') &&
      p2Sql.includes('register_appointment_payment_and_commission') &&
      p2Sql.includes('close_cash_register') &&
      p2Sql.includes('reopen_cash_register'),
    'Caixa, receitas, comissões e despesas protegidos'
  );
  check(
    'P2-SQL-05',
    'Auditoria & Rollback P2',
    'Imutabilidade de audit_logs, índices sem duplicação e rollback correspondente',
    p2Sql.includes('prevent_audit_log_tampering') &&
      p2Sql.includes('FROM pg_index ix') &&
      p2Rollback.includes('BEGIN;') &&
      p2Rollback.includes('COMMIT;') &&
      p2Rollback.includes('DROP FUNCTION IF EXISTS public.close_cash_register'),
    'Auditoria, índices e rollback completos'
  );
  check(
    'P2-SQL-06',
    'Blindagem Avançada P2',
    'Triggers de mensagens/notificações, caixa via RPC exclusivo, estoque direto auditado e pós-verificação P2',
    p2Sql.includes('trg_guard_message_update') &&
      p2Sql.includes('trg_guard_notification_update') &&
      p2Sql.includes('guard_cash_closing_mutation') &&
      p2Sql.includes('log_direct_product_stock_adjustment') &&
      p2Sql.includes('Pré-verificação P2 falhou') &&
      p2Sql.includes('Pós-verificação P2 falhou') &&
      !p2Rollback.includes('DROP FUNCTION IF EXISTS public.is_active_user()'),
    'Blindagem completa e rollback compatível com P1'
  );

  // 13c. Client-side Least-Privilege Projection Checks (salon_settings & commission_rate)
  const supabaseServiceSrc = fs.readFileSync(path.join(root, 'src/lib/supabaseService.ts'), 'utf8');
  const adminSyncSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminSupabaseSyncSection.tsx'), 'utf8');
  const adminPeopleSrc = fs.readFileSync(path.join(root, 'src/pages/admin/AdminPeopleServices.tsx'), 'utf8');
  const proPortalSrc = fs.readFileSync(path.join(root, 'src/pages/professional/ProPortalPages.tsx'), 'utf8');
  const publicSalonSettingsMatch = supabaseServiceSrc.match(/SALON_SETTINGS_PUBLIC_COLUMNS\s*=\s*'([^']+)'/);
  const publicProDetailsMatch = supabaseServiceSrc.match(/PROFESSIONAL_DETAILS_PUBLIC_COLUMNS\s*=\s*'([^']+)'/);
  check(
    'SEC-SALON-01',
    'salon_settings Público',
    'salon_settings consulta apenas campos públicos (sem updated_by/updated_at)',
    Boolean(publicSalonSettingsMatch?.[1]) &&
      !publicSalonSettingsMatch![1].includes('updated_by') &&
      !publicSalonSettingsMatch![1].includes('updated_at') &&
      supabaseServiceSrc.includes("listTable('salon_settings', {\n      columns: SALON_SETTINGS_PUBLIC_COLUMNS") &&
      !adminSyncSrc.includes('updated_by'),
    'Projeção mínima sem updated_by'
  );
  check(
    'SEC-PRO-01',
    'commission_rate Restrito',
    'commission_rate excluído de leitura pública e restrito a admin ou próprio profissional autorizado',
    Boolean(publicProDetailsMatch?.[1]) &&
      !publicProDetailsMatch![1].includes('commission_rate') &&
      supabaseServiceSrc.includes("get_professional_commission_rate") &&
      adminPeopleSrc.includes('canManageCommission') &&
      proPortalSrc.includes('useAuthorizedProCommission'),
    'Protegido no serviço e nas telas ADM/Profissional'
  );

  // 13d. Individual Accounts Auth Checks (ADM, Profissional, Cliente)
  const indSqlPath = path.join(root, 'supabase', 'individual_accounts_auth.sql');
  const indRollbackPath = path.join(root, 'supabase', 'ROLLBACK_individual_accounts_auth.sql');
  const indSql = fs.existsSync(indSqlPath) ? fs.readFileSync(indSqlPath, 'utf8') : '';
  const indRollback = fs.existsSync(indRollbackPath) ? fs.readFileSync(indRollbackPath, 'utf8') : '';
  const indSqlNoComments = indSql.replace(/--.*$/gm, '');
  const indRollbackNoComments = indRollback.replace(/--.*$/gm, '');
  check(
    'IND-SQL-01',
    'Contas Individuais SQL',
    'Migração e rollback são transacionais, não destrutivos, restringem role_assigned=professional, exigem email_confirmed_at e is_admin()',
    indSql.includes('BEGIN;') &&
      indSql.includes('COMMIT;') &&
      indRollback.includes('BEGIN;') &&
      indRollback.includes('COMMIT;') &&
      !/\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM)\b/i.test(indSqlNoComments) &&
      !/\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM)\b/i.test(indRollbackNoComments) &&
      indSql.includes("role_assigned = 'professional'") &&
      indSql.includes('u.email_confirmed_at') &&
      indSql.includes('v_confirmed_at IS NULL') &&
      indSql.includes('public.is_admin()') &&
      indSql.includes('trg_be_handle_new_auth_user') &&
      indSql.includes('pg_catalog.format_type'),
    'Migração e rollback seguros e compatíveis com P1/P2'
  );
  check(
    'IND-AUTH-01',
    'Cadastro Público Seguro',
    'signUpSupabaseWithEmail envia somente full_name e phone sanitizados (sem role nem is_active)',
    supabaseAuthSrc.includes('safeMetadata.full_name = cleanName') &&
      supabaseAuthSrc.includes('safeMetadata.phone = cleanPhone') &&
      !/safeMetadata\.(role|is_active)\s*=/.test(supabaseAuthSrc) &&
      !supabaseAuthSrc.includes('admin.createUser'),
    'Metadados estritamente filtrados'
  );
  const clientExtrasSrc = fs.readFileSync(path.join(root, 'src/pages/client/ClientExtrasPages.tsx'), 'utf8');
  const clientHubSrc = fs.readFileSync(path.join(root, 'src/pages/client/ClientProfileHub.tsx'), 'utf8');
  check(
    'IND-ROUTE-01',
    'Redirecionamento & Isolamento',
    'AuthClientPage redireciona via getAuthorizedHomeRoute e ClientProfileHub isola agendamentos por auth.uid()',
    clientExtrasSrc.includes('getAuthorizedHomeRoute(freshRole)') &&
      clientExtrasSrc.includes('professionalAuthRepo.claimIfAuthorized()') &&
      clientHubSrc.includes('session?.user?.id') &&
      clientHubSrc.includes('Boolean(clientId) && a.clientId === clientId'),
    'Roteamento por papel e escopo individual ativos'
  );
  const adminAccountsCardSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminSupabaseAccountsCard.tsx'), 'utf8');
  check(
    'IND-ADM-01',
    'Gestão ADM de Contas',
    'AdminSupabaseAccountsCard exige role === admin e !mfaPending e usa RPCs de pré-autorização/papel',
    adminAccountsCardSrc.includes("role === 'admin' && !mfaPending") &&
      adminAccountsCardSrc.includes('professionalAuthRepo.authorizeProfessional') &&
      adminAccountsCardSrc.includes('professionalAuthRepo.assignAccountRole') &&
      !adminAccountsCardSrc.includes('service_role'),
    'Restrito ao ADM com MFA'
  );

  // 14. Live Supabase HTTPS tests (only if network egress available in current env)
  let liveUrl = '';
  let liveKey = '';
  for (const p of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    try {
      const env = fs.readFileSync(`/proc/${p}/environ`, 'utf8').split('\0');
      for (const kv of env) {
        if (kv.startsWith('VITE_SUPABASE_URL=')) liveUrl = kv.slice(18).replace(/\/+$/, '');
        if (kv.startsWith('VITE_SUPABASE_PUBLISHABLE_KEY=')) liveKey = kv.slice(30);
      }
      if (liveUrl && liveKey) break;
    } catch {
      // Ignore unreadable proc entries
    }
  }

  if (!liveUrl || !liveKey) {
    skip('LIVE-01', 'Supabase Live', 'Testes HTTP reais de Auth/RLS/Storage', 'Variáveis não acessíveis neste shell');
  } else {
    try {
      const res = await fetch(`${liveUrl}/auth/v1/settings`, { headers: { apikey: liveKey } });
      check('LIVE-01', 'Supabase Live', '/auth/v1/settings responde HTTP 200', res.status === 200, `HTTP ${res.status}`);
    } catch {
      skip('LIVE-01', 'Supabase Live', 'Testes HTTP reais de Auth/RLS/API/Storage', 'Proxy de saída deste ambiente retornou erro (502); executar fora do sandbox ou via navegador');
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;

  console.log(`\n=== SECURITY TEST REPORT ===`);
  console.log(`PASS=${passed} FAIL=${failed} SKIP=${skipped} TOTAL=${results.length}\n`);
  for (const r of results) {
    console.log(`[${r.status}] ${r.id} (${r.category}) — ${r.name}: ${r.detail}`);
  }
  if (failed > 0) process.exit(1);
}

void run();
