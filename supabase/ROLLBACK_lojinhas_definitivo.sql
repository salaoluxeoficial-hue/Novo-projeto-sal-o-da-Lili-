-- =============================================================================
-- ROLLBACK SEGURO — MÓDULO LOJINHAS & VITRINE BANNERS
-- =============================================================================
-- ATENÇÃO: remove APENAS os objetos criados por lojinhas_definitivo.sql.
-- NÃO toca em nenhuma das 21 tabelas originais do salão.
-- Execute somente se precisar reverter a migração.
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS public_vitrine_delete_admin ON storage.objects;
DROP POLICY IF EXISTS public_vitrine_update_admin ON storage.objects;
DROP POLICY IF EXISTS public_vitrine_insert_admin ON storage.objects;
DROP POLICY IF EXISTS public_vitrine_select ON storage.objects;

DROP TABLE IF EXISTS public.mini_store_products;
DROP TABLE IF EXISTS public.mini_store_categories;
DROP TABLE IF EXISTS public.mini_stores;
DROP TABLE IF EXISTS public.vitrine_banners;

DROP FUNCTION IF EXISTS public.trg_set_updated_at();

-- Nota: o bucket public-vitrine só pode ser removido via painel/API após esvaziar
-- os arquivos, evitando perda acidental de imagens enviadas.

COMMIT;
