-- =============================================================================
-- BELEZA & ESTILO — MIGRAÇÃO DEFINITIVA: LOJINHAS, CATEGORIAS, BANNERS & STORAGE
-- =============================================================================
-- Decisões aprovadas:
--   1. Escrita EXCLUSIVA de ADM autorizado via public.is_admin() (manager bloqueado).
--   2. Categorias normalizadas em public.mini_store_categories com FK composta
--      (category_id, store_id) garantindo isolamento absoluto entre lojinhas.
--   3. Banners de vitrine em public.vitrine_banners ('home', 'loja', 'servicos').
--   4. Bucket public-vitrine (JPEG, PNG, WebP | máx. 2 MB | escrita só ADM).
--   5. Desativação lógica (is_active = false) como padrão; ON DELETE RESTRICT
--      impede exclusão acidental em cascata de categorias e produtos.
--   6. Reutiliza public.is_admin() e public.trg_write_audit_log() existentes.
--   7. NÃO altera nenhuma das 21 tabelas existentes do salão.
--
-- Reversão segura: supabase/ROLLBACK_lojinhas_definitivo.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. PRÉ-VERIFICAÇÃO: reutiliza funções de segurança existentes (sem duplicar)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.is_admin()') IS NULL THEN
    RAISE EXCEPTION 'Função obrigatória public.is_admin() não encontrada. Aplique security_free_tier.sql primeiro.';
  END IF;
  IF to_regprocedure('public.trg_write_audit_log()') IS NULL THEN
    RAISE EXCEPTION 'Função obrigatória public.trg_write_audit_log() não encontrada. Aplique security_free_tier.sql primeiro.';
  END IF;
END $$;

-- Função auxiliar genérica para updated_at automático
CREATE OR REPLACE FUNCTION public.trg_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. TABELAS NOVAS (100% ISOLADAS DAS 21 TABELAS DO SALÃO)
-- -----------------------------------------------------------------------------

-- 1.1 Lojinhas independentes
CREATE TABLE IF NOT EXISTS public.mini_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  banner_url TEXT,
  cover_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_mini_stores_name_nonempty CHECK (btrim(name) <> ''),
  CONSTRAINT chk_mini_stores_slug_format CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT chk_mini_stores_sort_nonneg CHECK (sort_order >= 0),
  CONSTRAINT chk_mini_stores_banner_https CHECK (banner_url IS NULL OR banner_url ~* '^https://'),
  CONSTRAINT chk_mini_stores_cover_https CHECK (cover_url IS NULL OR cover_url ~* '^https://')
);

CREATE INDEX IF NOT EXISTS idx_mini_stores_active_order
  ON public.mini_stores (is_active, sort_order);

-- 1.2 Categorias por lojinha (ON DELETE RESTRICT evita perda acidental)
CREATE TABLE IF NOT EXISTS public.mini_store_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.mini_stores(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_mini_store_categories_id_store UNIQUE (id, store_id),
  CONSTRAINT uq_mini_store_categories_store_name UNIQUE (store_id, name),
  CONSTRAINT chk_mini_store_categories_name_nonempty CHECK (btrim(name) <> ''),
  CONSTRAINT chk_mini_store_categories_sort_nonneg CHECK (sort_order >= 0)
);

CREATE INDEX IF NOT EXISTS idx_mini_store_categories_store_active_order
  ON public.mini_store_categories (store_id, is_active, sort_order);

-- 1.3 Produtos das lojinhas (FK composta impede cruzar categoria de outra lojinha)
CREATE TABLE IF NOT EXISTS public.mini_store_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.mini_stores(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price NUMERIC(10, 2) NOT NULL,
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_mini_store_products_category_store
    FOREIGN KEY (category_id, store_id)
    REFERENCES public.mini_store_categories(id, store_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_mini_store_products_name_nonempty CHECK (btrim(name) <> ''),
  CONSTRAINT chk_mini_store_products_price_nonneg CHECK (price >= 0),
  CONSTRAINT chk_mini_store_products_sort_nonneg CHECK (sort_order >= 0),
  CONSTRAINT chk_mini_store_products_image_https CHECK (image_url IS NULL OR image_url ~* '^https://')
);

CREATE INDEX IF NOT EXISTS idx_mini_store_products_store_cat_order
  ON public.mini_store_products (store_id, category_id, is_active, sort_order);

-- 1.4 Banners de vitrine ('home', 'loja', 'servicos')
CREATE TABLE IF NOT EXISTS public.vitrine_banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  cta_label TEXT NOT NULL DEFAULT '',
  cta_route TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT 'silk-gold',
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_vitrine_banners_section CHECK (section IN ('home', 'loja', 'servicos')),
  CONSTRAINT chk_vitrine_banners_theme CHECK (theme IN ('silk-gold', 'velvet-dark', 'champagne-glow')),
  CONSTRAINT chk_vitrine_banners_title_nonempty CHECK (btrim(title) <> ''),
  CONSTRAINT chk_vitrine_banners_sort_nonneg CHECK (sort_order >= 0),
  CONSTRAINT chk_vitrine_banners_image_https CHECK (image_url IS NULL OR image_url ~* '^https://')
);

CREATE INDEX IF NOT EXISTS idx_vitrine_banners_section_active_order
  ON public.vitrine_banners (section, is_active, sort_order);

-- -----------------------------------------------------------------------------
-- 2. TRIGGERS: updated_at + AUDITORIA AUTOMÁTICA (reusa trg_write_audit_log)
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_updated_at_mini_stores ON public.mini_stores;
CREATE TRIGGER trg_updated_at_mini_stores
  BEFORE UPDATE ON public.mini_stores
  FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_updated_at_mini_store_categories ON public.mini_store_categories;
CREATE TRIGGER trg_updated_at_mini_store_categories
  BEFORE UPDATE ON public.mini_store_categories
  FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_updated_at_mini_store_products ON public.mini_store_products;
CREATE TRIGGER trg_updated_at_mini_store_products
  BEFORE UPDATE ON public.mini_store_products
  FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_updated_at_vitrine_banners ON public.vitrine_banners;
CREATE TRIGGER trg_updated_at_vitrine_banners
  BEFORE UPDATE ON public.vitrine_banners
  FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_audit_mini_stores ON public.mini_stores;
CREATE TRIGGER trg_audit_mini_stores
  AFTER INSERT OR UPDATE OR DELETE ON public.mini_stores
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_mini_store_categories ON public.mini_store_categories;
CREATE TRIGGER trg_audit_mini_store_categories
  AFTER INSERT OR UPDATE OR DELETE ON public.mini_store_categories
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_mini_store_products ON public.mini_store_products;
CREATE TRIGGER trg_audit_mini_store_products
  AFTER INSERT OR UPDATE OR DELETE ON public.mini_store_products
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_vitrine_banners ON public.vitrine_banners;
CREATE TRIGGER trg_audit_vitrine_banners
  AFTER INSERT OR UPDATE OR DELETE ON public.vitrine_banners
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

-- -----------------------------------------------------------------------------
-- 3. PRIVILÉGIOS MÍNIMOS (LEAST PRIVILEGE)
-- -----------------------------------------------------------------------------
REVOKE ALL ON TABLE
  public.mini_stores,
  public.mini_store_categories,
  public.mini_store_products,
  public.vitrine_banners
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
  public.mini_stores,
  public.mini_store_categories,
  public.mini_store_products,
  public.vitrine_banners
TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.mini_stores,
  public.mini_store_categories,
  public.mini_store_products,
  public.vitrine_banners
TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. RLS GRANULAR (ESCRITA EXCLUSIVA DE public.is_admin() — MANAGER BLOQUEADO)
-- -----------------------------------------------------------------------------
ALTER TABLE public.mini_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mini_store_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mini_store_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vitrine_banners ENABLE ROW LEVEL SECURITY;

-- mini_stores
DROP POLICY IF EXISTS mini_stores_select ON public.mini_stores;
CREATE POLICY mini_stores_select ON public.mini_stores
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS mini_stores_insert_admin ON public.mini_stores;
CREATE POLICY mini_stores_insert_admin ON public.mini_stores
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS mini_stores_update_admin ON public.mini_stores;
CREATE POLICY mini_stores_update_admin ON public.mini_stores
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS mini_stores_delete_admin ON public.mini_stores;
CREATE POLICY mini_stores_delete_admin ON public.mini_stores
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- mini_store_categories
DROP POLICY IF EXISTS mini_store_categories_select ON public.mini_store_categories;
CREATE POLICY mini_store_categories_select ON public.mini_store_categories
  FOR SELECT TO anon, authenticated
  USING (
    public.is_admin()
    OR (
      is_active = true
      AND EXISTS (
        SELECT 1 FROM public.mini_stores s
        WHERE s.id = mini_store_categories.store_id
          AND s.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS mini_store_categories_insert_admin ON public.mini_store_categories;
CREATE POLICY mini_store_categories_insert_admin ON public.mini_store_categories
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS mini_store_categories_update_admin ON public.mini_store_categories;
CREATE POLICY mini_store_categories_update_admin ON public.mini_store_categories
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS mini_store_categories_delete_admin ON public.mini_store_categories;
CREATE POLICY mini_store_categories_delete_admin ON public.mini_store_categories
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- mini_store_products
DROP POLICY IF EXISTS mini_store_products_select ON public.mini_store_products;
CREATE POLICY mini_store_products_select ON public.mini_store_products
  FOR SELECT TO anon, authenticated
  USING (
    public.is_admin()
    OR (
      is_active = true
      AND EXISTS (
        SELECT 1 FROM public.mini_stores s
        WHERE s.id = mini_store_products.store_id
          AND s.is_active = true
      )
      AND EXISTS (
        SELECT 1 FROM public.mini_store_categories c
        WHERE c.id = mini_store_products.category_id
          AND c.store_id = mini_store_products.store_id
          AND c.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS mini_store_products_insert_admin ON public.mini_store_products;
CREATE POLICY mini_store_products_insert_admin ON public.mini_store_products
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS mini_store_products_update_admin ON public.mini_store_products;
CREATE POLICY mini_store_products_update_admin ON public.mini_store_products
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS mini_store_products_delete_admin ON public.mini_store_products;
CREATE POLICY mini_store_products_delete_admin ON public.mini_store_products
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- vitrine_banners
DROP POLICY IF EXISTS vitrine_banners_select ON public.vitrine_banners;
CREATE POLICY vitrine_banners_select ON public.vitrine_banners
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS vitrine_banners_insert_admin ON public.vitrine_banners;
CREATE POLICY vitrine_banners_insert_admin ON public.vitrine_banners
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS vitrine_banners_update_admin ON public.vitrine_banners;
CREATE POLICY vitrine_banners_update_admin ON public.vitrine_banners
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS vitrine_banners_delete_admin ON public.vitrine_banners;
CREATE POLICY vitrine_banners_delete_admin ON public.vitrine_banners
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE: BUCKET public-vitrine (JPEG, PNG, WebP | máx. 2 MB)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'public-vitrine',
  'public-vitrine',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[];

DROP POLICY IF EXISTS public_vitrine_select ON storage.objects;
CREATE POLICY public_vitrine_select ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'public-vitrine');

DROP POLICY IF EXISTS public_vitrine_insert_admin ON storage.objects;
CREATE POLICY public_vitrine_insert_admin ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'public-vitrine' AND public.is_admin());

DROP POLICY IF EXISTS public_vitrine_update_admin ON storage.objects;
CREATE POLICY public_vitrine_update_admin ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'public-vitrine' AND public.is_admin())
  WITH CHECK (bucket_id = 'public-vitrine' AND public.is_admin());

DROP POLICY IF EXISTS public_vitrine_delete_admin ON storage.objects;
CREATE POLICY public_vitrine_delete_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'public-vitrine' AND public.is_admin());

COMMIT;
