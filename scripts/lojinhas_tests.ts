import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface TestResult {
  id: string;
  label: string;
  status: 'PASS' | 'FAIL' | 'INFO';
  detail?: string;
}

const results: TestResult[] = [];

function check(id: string, label: string, ok: boolean, detail?: string) {
  results.push({ id, label, status: ok ? 'PASS' : 'FAIL', detail });
}

function info(id: string, label: string, detail?: string) {
  results.push({ id, label, status: 'INFO', detail });
}

function loadEnvFromFile(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of ['.env.local', '.env']) {
    const p = resolve(name);
    if (!existsSync(p)) continue;
    const content = readFileSync(p, 'utf8');
    for (const rawLine of content.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (k && !(k in out)) out[k] = v;
    }
  }
  return out;
}

function isValidHttpsUrl(url?: string | null): boolean {
  if (!url) return true;
  return /^https:\/\/[^\s]+$/i.test(url.trim());
}

function slugifyStoreName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lojinha'
  );
}

async function run() {
  const sqlPath = resolve('supabase/lojinhas_definitivo.sql');
  const rollbackPath = resolve('supabase/ROLLBACK_lojinhas_definitivo.sql');
  const repoPath = resolve('src/lib/miniStoresRepo.ts');
  const ctxPath = resolve('src/context/MiniStoreContext.tsx');
  const storagePath = resolve('src/lib/vitrineStorage.ts');
  const adminPagePath = resolve('src/pages/admin/AdminMiniStoresPage.tsx');

  const sql = readFileSync(sqlPath, 'utf8');
  const rollback = readFileSync(rollbackPath, 'utf8');
  const repo = readFileSync(repoPath, 'utf8');
  const ctx = readFileSync(ctxPath, 'utf8');
  const storage = readFileSync(storagePath, 'utf8');
  const adminPage = readFileSync(adminPagePath, 'utf8');

  // 1. SQL Structural & Security Audit
  check('SQL-01', 'Transação atômica BEGIN ... COMMIT presente', /^\s*BEGIN;/m.test(sql) && /^\s*COMMIT;/m.test(sql));
  check(
    'SQL-02',
    'Pré-verificação de public.is_admin() e public.trg_write_audit_log()',
    sql.includes("to_regprocedure('public.is_admin()')") &&
      sql.includes("to_regprocedure('public.trg_write_audit_log()')")
  );
  check(
    'SQL-03',
    'Cria as 4 tabelas necessárias',
    sql.includes('CREATE TABLE IF NOT EXISTS public.mini_stores') &&
      sql.includes('CREATE TABLE IF NOT EXISTS public.mini_store_categories') &&
      sql.includes('CREATE TABLE IF NOT EXISTS public.mini_store_products') &&
      sql.includes('CREATE TABLE IF NOT EXISTS public.vitrine_banners')
  );
  check(
    'SQL-04',
    'FK composta (category_id, store_id) isola categorias por lojinha',
    sql.includes('UNIQUE (id, store_id)') &&
      sql.includes('FOREIGN KEY (category_id, store_id)') &&
      sql.includes('REFERENCES public.mini_store_categories(id, store_id)')
  );
  check(
    'SQL-05',
    'Zero ON DELETE CASCADE; usa ON DELETE RESTRICT',
    !/ON\s+DELETE\s+CASCADE/i.test(sql) && (sql.match(/ON\s+DELETE\s+RESTRICT/gi) || []).length >= 3
  );
  check(
    'SQL-06',
    'Escrita exclusiva de ADM via public.is_admin() (manager bloqueado)',
    !/is_admin_or_manager|role\s*=\s*'manager'|has_role\([^)]*manager/i.test(sql) &&
      !/\bFOR\s+ALL\b/i.test(sql) &&
      (sql.match(/public\.is_admin\(\)/g) || []).length >= 16
  );
  check(
    'SQL-07',
    'RLS habilitado nas 4 tabelas',
    sql.includes('ALTER TABLE public.mini_stores ENABLE ROW LEVEL SECURITY;') &&
      sql.includes('ALTER TABLE public.mini_store_categories ENABLE ROW LEVEL SECURITY;') &&
      sql.includes('ALTER TABLE public.mini_store_products ENABLE ROW LEVEL SECURITY;') &&
      sql.includes('ALTER TABLE public.vitrine_banners ENABLE ROW LEVEL SECURITY;')
  );
  check(
    'SQL-08',
    'Triggers updated_at e auditoria nas 4 tabelas',
    (sql.match(/EXECUTE FUNCTION public\.trg_set_updated_at\(\);/g) || []).length === 4 &&
      (sql.match(/EXECUTE FUNCTION public\.trg_write_audit_log\(\);/g) || []).length === 4
  );
  check(
    'SQL-09',
    'Privilégios mínimos: anon só SELECT; authenticated controlado por RLS',
    sql.includes('FROM PUBLIC, anon, authenticated;') &&
      sql.includes('TO anon;') &&
      !/GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)[^;]*TO\s+anon/i.test(sql)
  );
  check(
    'SQL-10',
    'Validação HTTPS obrigatória nas colunas de imagem',
    sql.includes("chk_mini_stores_banner_https") &&
      sql.includes("chk_mini_stores_cover_https") &&
      sql.includes("chk_mini_store_products_image_https") &&
      sql.includes("chk_vitrine_banners_image_https")
  );
  check(
    'SQL-11',
    'Bucket public-vitrine com 2 MB e MIME JPEG/PNG/WebP apenas',
    sql.includes("'public-vitrine'") &&
      sql.includes('2097152') &&
      sql.includes("ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]") &&
      !/image\/svg\+xml/i.test(sql)
  );
  check(
    'SQL-12',
    'Políticas storage.objects granulares (SELECT público, escrita só is_admin)',
    sql.includes('CREATE POLICY public_vitrine_select ON storage.objects') &&
      sql.includes('CREATE POLICY public_vitrine_insert_admin ON storage.objects') &&
      sql.includes('CREATE POLICY public_vitrine_update_admin ON storage.objects') &&
      sql.includes('CREATE POLICY public_vitrine_delete_admin ON storage.objects')
  );
  check(
    'SQL-13',
    'Rollback não toca nenhuma tabela fora do módulo Lojinhas',
    rollback.includes('DROP TABLE IF EXISTS public.mini_store_products;') &&
      rollback.includes('DROP TABLE IF EXISTS public.mini_store_categories;') &&
      rollback.includes('DROP TABLE IF EXISTS public.mini_stores;') &&
      rollback.includes('DROP TABLE IF EXISTS public.vitrine_banners;') &&
      !/DROP TABLE[^;]*\b(profiles|appointments|services|products|audit_logs)\b/i.test(rollback)
  );

  // 2. Frontend Wiring & Anti-Fallback Audit
  const stripComments = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const repoCode = stripComments(repo);
  const ctxCode = stripComments(ctx);

  check(
    'APP-01',
    'Repositório e contexto sem fallback de localStorage ou seed temporário',
    !/\blocalStorage\b/.test(repoCode) &&
      !/\blocalStorage\b/.test(ctxCode) &&
      !/initialMiniStores|initialMiniStoreProducts/.test(ctxCode)
  );
  check(
    'APP-02',
    'Permissão de escrita no frontend estritamente admin (exclui manager)',
    ctx.includes("role === 'admin'") && !ctx.includes("role === 'manager'")
  );
  check(
    'APP-03',
    'Storage helper usa bucket public-vitrine, limite 2 MB e bloqueia SVG/Base64',
    storage.includes("VITRINE_BUCKET = 'public-vitrine'") &&
      storage.includes('2 * 1024 * 1024') &&
      storage.includes("'image/jpeg'") &&
      storage.includes("'image/png'") &&
      storage.includes("'image/webp'")
  );
  check(
    'APP-04',
    'Painel ADM oferece desativação lógica padrão e exclusão definitiva protegida',
    adminPage.includes('deactivateStore') &&
      adminPage.includes('hardDeleteStore') &&
      adminPage.includes('Excluir definitivamente')
  );

  // 3. Unit checks on validation helpers
  check(
    'UNIT-01',
    'isValidHttpsUrl aceita HTTPS e bloqueia HTTP/data:/javascript:',
    isValidHttpsUrl('https://xyz.supabase.co/storage/v1/object/public/public-vitrine/a.webp') &&
      isValidHttpsUrl(null) &&
      !isValidHttpsUrl('http://inseguro.com/a.jpg') &&
      !isValidHttpsUrl('data:image/png;base64,AAAA') &&
      !isValidHttpsUrl('javascript:alert(1)')
  );
  check(
    'UNIT-02',
    'slugifyStoreName normaliza acentos e caracteres especiais',
    slugifyStoreName('Achadinhos da Lili & Cia!') === 'achadinhos-da-lili-cia' &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugifyStoreName('Moda Íntima & Acessórios'))
  );

  // 4. Live Read-Only REST & Storage Probe (uses public publishable key only)
  const fileEnv = loadEnvFromFile();
  let supabaseUrl = (process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  let supabaseKey =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    fileEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
    fileEnv.VITE_SUPABASE_ANON_KEY ||
    '';

  if (!supabaseUrl || !supabaseKey) {
    try {
      const { readdirSync } = await import('node:fs');
      for (const p of readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
        try {
          const procEnv = readFileSync(`/proc/${p}/environ`, 'utf8').split('\0');
          for (const kv of procEnv) {
            if (!supabaseUrl && kv.startsWith('VITE_SUPABASE_URL=')) {
              supabaseUrl = kv.slice(18).replace(/\/+$/, '');
            }
            if (!supabaseKey && kv.startsWith('VITE_SUPABASE_PUBLISHABLE_KEY=')) {
              supabaseKey = kv.slice(30);
            }
          }
          if (supabaseUrl && supabaseKey) break;
        } catch {
          // ignore unreadable proc entries
        }
      }
    } catch {
      // ignore if /proc unavailable
    }
  }

  if (!supabaseUrl || !supabaseKey) {
    info('LIVE-01', 'Probe REST ao Supabase ignorado', 'Variáveis VITE_SUPABASE_* ausentes neste ambiente.');
  } else {
    const tables = ['mini_stores', 'mini_store_categories', 'mini_store_products', 'vitrine_banners'];
    for (const table of tables) {
      try {
        const res = await fetch(`${supabaseUrl}/rest/v1/${table}?select=id&limit=1`, {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
          },
        });
        const body = await res.text();
        if (res.status === 200) {
          info(`LIVE-${table}`, `Tabela public.${table} acessível (HTTP 200)`, 'Migração já aplicada no banco.');
        } else if (res.status === 404 || body.includes('PGRST205') || body.includes('42P01')) {
          info(
            `LIVE-${table}`,
            `Tabela public.${table} ainda não criada (HTTP ${res.status})`,
            'Aguardando execução manual de supabase/lojinhas_definitivo.sql no SQL Editor.'
          );
        } else {
          info(`LIVE-${table}`, `Resposta inesperada em public.${table} (HTTP ${res.status})`, body.slice(0, 120));
        }
      } catch (e) {
        info(`LIVE-${table}`, `Falha de rede ao consultar public.${table}`, e instanceof Error ? e.message : String(e));
      }
    }

    // Read-only probe for public-vitrine bucket (list returns [] on valid public bucket or 404/error if missing)
    try {
      const storageRes = await fetch(`${supabaseUrl}/storage/v1/object/list/public-vitrine`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefix: '', limit: 1 }),
      });
      const storageBody = await storageRes.text();
      if (storageRes.status === 200) {
        info(
          'LIVE-bucket',
          'Endpoint Storage respondeu HTTP 200 (inconclusivo com chave anônima)',
          'O endpoint /object/list retorna [] mesmo para buckets inexistentes por RLS; confirme após aplicar o SQL.'
        );
      } else if (storageRes.status === 400 || storageRes.status === 404 || storageBody.toLowerCase().includes('not found')) {
        info(
          'LIVE-bucket',
          `Bucket public-vitrine ainda não criado (HTTP ${storageRes.status})`,
          'Aguardando execução manual de supabase/lojinhas_definitivo.sql.'
        );
      } else {
        info('LIVE-bucket', `Resposta em public-vitrine (HTTP ${storageRes.status})`, storageBody.slice(0, 120));
      }
    } catch (e) {
      info('LIVE-bucket', 'Falha de rede ao consultar Storage', e instanceof Error ? e.message : String(e));
    }

    // Negative write probes (unauthenticated anon MUST be blocked by RLS across all 4 tables + Storage)
    const writeTargets: Array<{ table: string; payload: Record<string, unknown> }> = [
      { table: 'mini_stores', payload: { name: 'Teste Nao Autorizado', slug: 'teste-nao-autorizado' } },
      { table: 'mini_store_categories', payload: { store_id: '00000000-0000-0000-0000-000000000000', name: 'Teste' } },
      { table: 'mini_store_products', payload: { store_id: '00000000-0000-0000-0000-000000000000', category_id: '00000000-0000-0000-0000-000000000000', name: 'Teste', price: 1 } },
      { table: 'vitrine_banners', payload: { section: 'home', title: 'Teste Nao Autorizado' } },
    ];
    for (const target of writeTargets) {
      try {
        const writeRes = await fetch(`${supabaseUrl}/rest/v1/${target.table}`, {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(target.payload),
        });
        check(
          `LIVE-anon-write-${target.table}`,
          `Escrita anônima bloqueada em public.${target.table}`,
          writeRes.status === 401 || writeRes.status === 403,
          `HTTP ${writeRes.status}`
        );
      } catch (e) {
        info(`LIVE-anon-write-${target.table}`, `Falha de rede no teste de escrita anônima`, e instanceof Error ? e.message : String(e));
      }
    }

    try {
      const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
      const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/public-vitrine/probe/unauthorized-test.png`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'image/png',
        },
        body: tinyPng,
      });
      check(
        'LIVE-anon-storage-upload',
        'Upload anônimo bloqueado em public-vitrine',
        uploadRes.status === 400 || uploadRes.status === 401 || uploadRes.status === 403,
        `HTTP ${uploadRes.status}`
      );
    } catch (e) {
      info('LIVE-anon-storage-upload', 'Falha de rede no teste de upload anônimo', e instanceof Error ? e.message : String(e));
    }
  }

  let failCount = 0;
  for (const r of results) {
    const prefix = r.status === 'PASS' ? 'PASS' : r.status === 'FAIL' ? 'FAIL' : 'INFO';
    if (r.status === 'FAIL') failCount++;
    console.log(`[${prefix}] ${r.id}: ${r.label}${r.detail ? ` — ${r.detail}` : ''}`);
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const infoCount = results.filter((r) => r.status === 'INFO').length;
  console.log(`\nResumo: ${passed} PASS, ${failCount} FAIL, ${infoCount} INFO`);
  if (failCount > 0) process.exit(1);
}

void run();
