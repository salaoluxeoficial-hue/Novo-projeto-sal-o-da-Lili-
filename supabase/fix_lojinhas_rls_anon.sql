-- =============================================================================
-- BELEZA & ESTILO — CORREÇÃO CIRÚRGICA DE LEITURA PÚBLICA (RLS anon)
-- =============================================================================
-- Causa raiz detectada ao vivo (HTTP 401 / SQLSTATE 42501):
--   "permission denied for function current_role"
--
-- Motivo:
--   As políticas SELECT das 4 tabelas novas usavam `TO anon, authenticated`
--   com `OR public.is_admin()`, que chama `public.current_role()` sem permissão
--   EXECUTE para `anon`.
--
-- Correção mínima (privilégio mínimo):
--   - NÃO recria tabelas, NÃO remove dados, NÃO altera as 21 tabelas do salão.
--   - NÃO concede EXECUTE em public.current_role() para anon.
--   - Separa SELECT em duas políticas granulares:
--       * anon: somente registros ativos (sem chamar is_admin()/current_role()).
--       * authenticated: registros ativos OU public.is_admin().
-- =============================================================================

BEGIN;

-- 1. mini_stores
DROP POLICY IF EXISTS mini_stores_select ON public.mini_stores;
DROP POLICY IF EXISTS mini_stores_select_anon ON public.mini_stores;
DROP POLICY IF EXISTS mini_stores_select_authenticated ON public.mini_stores;

CREATE POLICY mini_stores_select_anon ON public.mini_stores
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY mini_stores_select_authenticated ON public.mini_stores
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

-- 2. mini_store_categories
DROP POLICY IF EXISTS mini_store_categories_select ON public.mini_store_categories;
DROP POLICY IF EXISTS mini_store_categories_select_anon ON public.mini_store_categories;
DROP POLICY IF EXISTS mini_store_categories_select_authenticated ON public.mini_store_categories;

CREATE POLICY mini_store_categories_select_anon ON public.mini_store_categories
  FOR SELECT TO anon
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.mini_stores s
      WHERE s.id = mini_store_categories.store_id
        AND s.is_active = true
    )
  );

CREATE POLICY mini_store_categories_select_authenticated ON public.mini_store_categories
  FOR SELECT TO authenticated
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

-- 3. mini_store_products
DROP POLICY IF EXISTS mini_store_products_select ON public.mini_store_products;
DROP POLICY IF EXISTS mini_store_products_select_anon ON public.mini_store_products;
DROP POLICY IF EXISTS mini_store_products_select_authenticated ON public.mini_store_products;

CREATE POLICY mini_store_products_select_anon ON public.mini_store_products
  FOR SELECT TO anon
  USING (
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
  );

CREATE POLICY mini_store_products_select_authenticated ON public.mini_store_products
  FOR SELECT TO authenticated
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

-- 4. vitrine_banners
DROP POLICY IF EXISTS vitrine_banners_select ON public.vitrine_banners;
DROP POLICY IF EXISTS vitrine_banners_select_anon ON public.vitrine_banners;
DROP POLICY IF EXISTS vitrine_banners_select_authenticated ON public.vitrine_banners;

CREATE POLICY vitrine_banners_select_anon ON public.vitrine_banners
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY vitrine_banners_select_authenticated ON public.vitrine_banners
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

COMMIT;
