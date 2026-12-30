-- PROPOSTA DE ESTRUTURA (NÃO EXECUTADA AUTOMATICAMENTE)
-- Aplicativo: Beleza & Estilo — Salão de Beleza
-- Objetivo: Criar persistência real e isolada para múltiplas lojinhas ("Achadinhos",
-- "Moda e Vestuário", "Acessórios & Bolsas", etc.) sem misturar com as 21 tabelas
-- tradicionais do salão (services, products, inventory_movements, appointments).
--
-- ATENÇÃO:
-- 1. Este arquivo NÃO foi executado no Supabase.
-- 2. Revisar e aprovar manualmente antes de rodar no SQL Editor do projeto.
-- 3. Também é necessário definir um bucket de Storage (ex.: `public-vitrine`)
--    ou reutilizar bucket público existente para upload persistente de imagens
--    de banners e produtos das lojinhas.

BEGIN;

-- 1. Tabela de Lojinhas independentes
CREATE TABLE IF NOT EXISTS public.mini_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  banner_url TEXT,
  cover_url TEXT,
  categories TEXT[] NOT NULL DEFAULT ARRAY['Destaques']::TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mini_stores_active_order
  ON public.mini_stores (is_active, sort_order);

-- 2. Tabela de Produtos das Lojinhas (isolada do estoque do salão)
CREATE TABLE IF NOT EXISTS public.mini_store_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.mini_stores(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'Destaques',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mini_store_products_store_active_order
  ON public.mini_store_products (store_id, is_active, sort_order);

-- 3. Segurança RLS (somente leitura pública de ativos; escrita restrita a ADM/Gerente)
ALTER TABLE public.mini_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mini_store_products ENABLE ROW LEVEL SECURITY;

-- Leitura pública apenas de registros ativos
DROP POLICY IF EXISTS "mini_stores_public_read" ON public.mini_stores;
CREATE POLICY "mini_stores_public_read"
  ON public.mini_stores
  FOR SELECT
  USING (
    is_active = true
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text IN ('admin', 'manager')
    )
  );

DROP POLICY IF EXISTS "mini_store_products_public_read" ON public.mini_store_products;
CREATE POLICY "mini_store_products_public_read"
  ON public.mini_store_products
  FOR SELECT
  USING (
    (
      is_active = true
      AND EXISTS (
        SELECT 1 FROM public.mini_stores s
        WHERE s.id = mini_store_products.store_id
          AND s.is_active = true
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text IN ('admin', 'manager')
    )
  );

-- Escrita exclusiva para ADM / Gerente (Cliente e Profissional bloqueados)
DROP POLICY IF EXISTS "mini_stores_admin_write" ON public.mini_stores;
CREATE POLICY "mini_stores_admin_write"
  ON public.mini_stores
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text IN ('admin', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text IN ('admin', 'manager')
    )
  );

DROP POLICY IF EXISTS "mini_store_products_admin_write" ON public.mini_store_products;
CREATE POLICY "mini_store_products_admin_write"
  ON public.mini_store_products
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text IN ('admin', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text IN ('admin', 'manager')
    )
  );

COMMIT;

-- NOTA SOBRE BANNERS DE INÍCIO, LOJA E SERVIÇOS:
-- O projeto Supabase atual possui 21 tabelas e não inclui uma tabela dedicada `banners`.
-- Caso deseje persistir banners multi-dispositivo no banco, recomenda-se criar também
-- uma tabela `public.vitrine_banners` com:
--   id UUID, section TEXT CHECK (section IN ('home','loja','servicos')),
--   title TEXT, subtitle TEXT, image_url TEXT, is_active BOOLEAN, sort_order INT,
-- com as mesmas políticas RLS acima (SELECT público de ativos; escrita apenas ADM/Gerente).
