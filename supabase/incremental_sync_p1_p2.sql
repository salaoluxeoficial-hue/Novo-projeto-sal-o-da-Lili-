-- =============================================================================
-- BELEZA & ESTILO (LILI TRANÇAS) — CORREÇÃO INCREMENTAL ÚNICA E IDEMPOTENTE (P1 + P2)
-- =============================================================================
-- Projeto Supabase alvo: ltkcfsvpwpguptxzslgq
--
-- O QUE ESTE SCRIPT FAZ (SOMENTE PENDÊNCIAS E CORREÇÕES REAIS):
--   1. Preserva integralmente as 25 tabelas existentes (21 do salão + 4 Lojinhas),
--      todos os registros existentes, credenciais e permissões funcionais das
--      4 tabelas do módulo Lojinhas (que já operam com HTTP 200 para anon) e o
--      bucket público 'public-vitrine'.
--   2. Corrige os erros HTTP 401/42501 detectados ao vivo nas 9 tabelas públicas
--      do salão (separando políticas anon vs authenticated e restaurando GRANT
--      SELECT mínimo sem expor professional_details.commission_rate).
--   3. Implanta diretamente a versão consolidada final (P1 + P2) das funções
--      SECURITY DEFINER com SET search_path = '' e exigência de AAL2 quando o
--      usuário possuir MFA verificado em auth.mfa_factors (compatível 100% com
--      Supabase Free Tier, HIBP k-anonymity no cliente e Cloudflare Turnstile).
--   4. Garante proteção contra auto-escalação de role/is_active em public.profiles
--      (via política WITH CHECK + trigger trg_prevent_profile_role_escalation).
--   5. Provisiona de forma condicional o bucket privado 'private-documents' e suas
--      políticas AAL2 por pasta do titular (sem afetar 'public-vitrine').
--   6. Cria a tabela e RPCs de fechamento de caixa (cash_register_closings,
--      close_cash_register, reopen_cash_register, is_cash_date_closed), além das
--      RPCs ausentes (create_secure_appointment, adjust_product_stock,
--      register_appointment_payment_and_commission, request_account_anonymization).
--   7. Evita duplicar políticas, triggers de auditoria/updated_at, constraints ou
--      índices já existentes no catálogo do PostgreSQL (pg_policies, pg_trigger,
--      pg_constraint, pg_index).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. PRÉ-VERIFICAÇÃO NÃO DESTRUTIVA (25 TABELAS + AUTH MFA + STORAGE)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_missing text[];
BEGIN
  SELECT array_agg(t ORDER BY t) INTO v_missing
  FROM unnest(ARRAY[
    'profiles','professional_details','service_categories','services','professional_services',
    'working_hours','blocked_times','appointments','appointment_services','conversations',
    'messages','product_categories','products','inventory_movements','payments',
    'commissions','expenses','notifications','salon_settings','social_links','audit_logs',
    'mini_stores','mini_store_categories','mini_store_products','vitrine_banners'
  ]) AS t
  WHERE to_regclass('public.' || t) IS NULL;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Pré-verificação falhou — tabelas ausentes no schema public: %', array_to_string(v_missing, ', ');
  END IF;

  IF to_regclass('auth.mfa_factors') IS NULL THEN
    RAISE EXCEPTION 'Pré-verificação falhou — tabela auth.mfa_factors não encontrada.';
  END IF;

  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Pré-verificação falhou — tabelas storage.buckets/storage.objects não encontradas.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 1. PRESERVAÇÃO INTEGRAL DO MÓDULO LOJINHAS (4 TABELAS JÁ ATIVAS AO VIVO)
-- -----------------------------------------------------------------------------
-- Garante RLS ativo apenas se ainda estiver desligado, garante privilégio mínimo
-- (anon apenas SELECT) e cria políticas separadas SOMENTE se ausentes.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mini_stores','mini_store_categories','mini_store_products','vitrine_banners']
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_tables pt
      WHERE pt.schemaname = 'public' AND pt.tablename = t AND pt.rowsecurity = false
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.mini_stores,
  public.mini_store_categories,
  public.mini_store_products,
  public.vitrine_banners
FROM PUBLIC, anon;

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
-- 2. FUNÇÕES DE SEGURANÇA CONSOLIDADAS (VERSÃO FINAL P1+P2, SEARCH_PATH TRAVADO)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role_text()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role::text
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.mfa_satisfied_if_enrolled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN EXISTS (
      SELECT 1
      FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid()
        AND f.status::text = 'verified'
    ) THEN COALESCE((auth.jwt() ->> 'aal') = 'aal2', false)
    ELSE true
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.current_user_role_text() = 'admin'
    AND public.mfa_satisfied_if_enrolled(),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.current_user_role_text() IN ('admin', 'manager')
    AND public.mfa_satisfied_if_enrolled(),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.current_user_role_text() IN ('admin', 'manager', 'professional')
    AND public.mfa_satisfied_if_enrolled(),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.get_professional_commission_rate(p_user_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pd.commission_rate
  FROM public.professional_details pd
  WHERE pd.user_id = p_user_id
    AND (
      (p_user_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
      OR public.is_admin_or_manager()
    )
  LIMIT 1;
$$;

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

REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_role_text() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mfa_satisfied_if_enrolled() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin_or_manager() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_professional_commission_rate(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role_text() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mfa_satisfied_if_enrolled() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_or_manager() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_professional_commission_rate(uuid) TO authenticated;

-- Restringe função legada public.current_role(), se presente
DO $$
BEGIN
  IF to_regprocedure('public.current_role()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.current_role() FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.current_role() TO authenticated';
    BEGIN
      EXECUTE 'ALTER FUNCTION public.current_role() SET search_path = ''''';
    EXCEPTION
      WHEN insufficient_privilege THEN NULL;
    END;
  END IF;
END $$;

-- Garante políticas separadas nas 4 tabelas de Lojinhas somente se alguma política legada combinada existir ou faltar separação
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_stores' AND policyname = 'mini_stores_select') THEN
    DROP POLICY IF EXISTS mini_stores_select ON public.mini_stores;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_stores' AND policyname = 'mini_stores_select_anon') THEN
    CREATE POLICY mini_stores_select_anon ON public.mini_stores FOR SELECT TO anon USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_stores' AND policyname = 'mini_stores_select_authenticated') THEN
    CREATE POLICY mini_stores_select_authenticated ON public.mini_stores FOR SELECT TO authenticated USING (is_active = true OR public.is_admin());
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_store_categories' AND policyname = 'mini_store_categories_select') THEN
    DROP POLICY IF EXISTS mini_store_categories_select ON public.mini_store_categories;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_store_categories' AND policyname = 'mini_store_categories_select_anon') THEN
    CREATE POLICY mini_store_categories_select_anon ON public.mini_store_categories
      FOR SELECT TO anon
      USING (is_active = true AND EXISTS (SELECT 1 FROM public.mini_stores s WHERE s.id = mini_store_categories.store_id AND s.is_active = true));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_store_categories' AND policyname = 'mini_store_categories_select_authenticated') THEN
    CREATE POLICY mini_store_categories_select_authenticated ON public.mini_store_categories
      FOR SELECT TO authenticated
      USING (public.is_admin() OR (is_active = true AND EXISTS (SELECT 1 FROM public.mini_stores s WHERE s.id = mini_store_categories.store_id AND s.is_active = true)));
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_store_products' AND policyname = 'mini_store_products_select') THEN
    DROP POLICY IF EXISTS mini_store_products_select ON public.mini_store_products;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_store_products' AND policyname = 'mini_store_products_select_anon') THEN
    CREATE POLICY mini_store_products_select_anon ON public.mini_store_products
      FOR SELECT TO anon
      USING (
        is_active = true
        AND EXISTS (SELECT 1 FROM public.mini_stores s WHERE s.id = mini_store_products.store_id AND s.is_active = true)
        AND EXISTS (SELECT 1 FROM public.mini_store_categories c WHERE c.id = mini_store_products.category_id AND c.store_id = mini_store_products.store_id AND c.is_active = true)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mini_store_products' AND policyname = 'mini_store_products_select_authenticated') THEN
    CREATE POLICY mini_store_products_select_authenticated ON public.mini_store_products
      FOR SELECT TO authenticated
      USING (
        public.is_admin()
        OR (
          is_active = true
          AND EXISTS (SELECT 1 FROM public.mini_stores s WHERE s.id = mini_store_products.store_id AND s.is_active = true)
          AND EXISTS (SELECT 1 FROM public.mini_store_categories c WHERE c.id = mini_store_products.category_id AND c.store_id = mini_store_products.store_id AND c.is_active = true)
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vitrine_banners' AND policyname = 'vitrine_banners_select') THEN
    DROP POLICY IF EXISTS vitrine_banners_select ON public.vitrine_banners;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vitrine_banners' AND policyname = 'vitrine_banners_select_anon') THEN
    CREATE POLICY vitrine_banners_select_anon ON public.vitrine_banners FOR SELECT TO anon USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vitrine_banners' AND policyname = 'vitrine_banners_select_authenticated') THEN
    CREATE POLICY vitrine_banners_select_authenticated ON public.vitrine_banners FOR SELECT TO authenticated USING (is_active = true OR public.is_admin());
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. ENDURECIMENTO DAS 21 TABELAS DO SALÃO (PRIVILÉGIOS + MALHA RLS ÚNICA P1+P2)
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_times ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salon_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 3.1 Privilégios mínimos nas 21 tabelas do salão
REVOKE ALL ON TABLE
  public.profiles,
  public.blocked_times,
  public.appointments,
  public.appointment_services,
  public.conversations,
  public.messages,
  public.inventory_movements,
  public.payments,
  public.commissions,
  public.expenses,
  public.notifications,
  public.audit_logs
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE
  public.service_categories,
  public.services,
  public.professional_services,
  public.working_hours,
  public.product_categories,
  public.products,
  public.social_links,
  public.salon_settings
FROM PUBLIC, anon, authenticated;

-- Corrige os 401 ao vivo das 8 tabelas públicas + colunas públicas de professional_details
GRANT SELECT ON TABLE
  public.service_categories,
  public.services,
  public.professional_services,
  public.working_hours,
  public.product_categories,
  public.products,
  public.social_links,
  public.salon_settings
TO anon;

REVOKE ALL ON TABLE public.professional_details FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, bio, specialties, color_hex, accepts_online_booking, created_at, updated_at)
  ON TABLE public.professional_details TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.professional_details TO authenticated;

-- profiles: sem INSERT direto; apenas leitura/edição/exclusão via RLS
GRANT SELECT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

-- audit_logs: leitura exclusiva de admin (escrita somente via triggers/RPCs SECURITY DEFINER)
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

-- inventory_movements: append-only (sem UPDATE/DELETE para authenticated)
GRANT SELECT, INSERT ON TABLE public.inventory_movements TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.service_categories,
  public.services,
  public.professional_services,
  public.working_hours,
  public.blocked_times,
  public.appointments,
  public.appointment_services,
  public.conversations,
  public.messages,
  public.product_categories,
  public.products,
  public.payments,
  public.commissions,
  public.expenses,
  public.notifications,
  public.salon_settings,
  public.social_links
TO authenticated;

-- 3.2 Remove políticas antigas/conflitantes APENAS nas 21 tabelas do salão
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles','professional_details','service_categories','services','professional_services',
        'working_hours','blocked_times','appointments','appointment_services','conversations',
        'messages','product_categories','products','inventory_movements','payments',
        'commissions','expenses','notifications','salon_settings','social_links','audit_logs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 3.3 Recriação canônica final (P1 + P2 sem duplicidade) nas 21 tabelas do salão
CREATE POLICY profiles_select_own_or_staff ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND public.mfa_satisfied_if_enrolled()
      AND (
        role::text = 'professional'
        OR EXISTS (
          SELECT 1 FROM public.appointments a
          WHERE a.customer_id = profiles.id AND a.professional_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY profiles_update_own_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    (id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin()
  )
  WITH CHECK (
    (
      id = auth.uid()
      AND public.is_active_user()
      AND public.mfa_satisfied_if_enrolled()
      AND role::text = public.current_user_role_text()
      AND is_active = true
    )
    OR public.is_admin()
  );

CREATE POLICY profiles_delete_admin ON public.profiles
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY pro_details_select_anon ON public.professional_details
  FOR SELECT TO anon
  USING (accepts_online_booking = true);

CREATE POLICY pro_details_select_authenticated ON public.professional_details
  FOR SELECT TO authenticated
  USING (
    accepts_online_booking = true
    OR (user_id = auth.uid() AND public.is_active_user())
    OR public.is_admin_or_manager()
  );

CREATE POLICY pro_details_insert_mgr ON public.professional_details
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY pro_details_update_mgr_or_self ON public.professional_details
  FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND user_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND user_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY pro_details_delete_admin ON public.professional_details
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY service_categories_select_anon ON public.service_categories
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY service_categories_select_authenticated ON public.service_categories
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin_or_manager());

CREATE POLICY service_categories_insert_mgr ON public.service_categories
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY service_categories_update_mgr ON public.service_categories
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY service_categories_delete_mgr ON public.service_categories
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY services_select_anon ON public.services
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY services_select_authenticated ON public.services
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin_or_manager());

CREATE POLICY services_insert_mgr ON public.services
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY services_update_mgr ON public.services
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY services_delete_mgr ON public.services
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY professional_services_select_anon ON public.professional_services
  FOR SELECT TO anon
  USING (true);

CREATE POLICY professional_services_select_authenticated ON public.professional_services
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY professional_services_insert_mgr ON public.professional_services
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY professional_services_update_mgr ON public.professional_services
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY professional_services_delete_mgr ON public.professional_services
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY working_hours_select_anon ON public.working_hours
  FOR SELECT TO anon
  USING (true);

CREATE POLICY working_hours_select_authenticated ON public.working_hours
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY working_hours_insert ON public.working_hours
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY working_hours_update ON public.working_hours
  FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY working_hours_delete ON public.working_hours
  FOR DELETE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY blocked_times_select ON public.blocked_times
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY blocked_times_insert ON public.blocked_times
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY blocked_times_update ON public.blocked_times
  FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY blocked_times_delete ON public.blocked_times
  FOR DELETE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY appointments_select ON public.appointments
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY appointments_insert ON public.appointments
  FOR INSERT TO authenticated
  WITH CHECK (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled() AND status::text = 'pending')
    OR public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
  );

CREATE POLICY appointments_update ON public.appointments
  FOR UPDATE TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY appointments_delete ON public.appointments
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY appointment_services_select ON public.appointment_services
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND (
          (a.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (a.professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
        )
    )
  );

CREATE POLICY appointment_services_insert ON public.appointment_services
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND (
          (a.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled() AND a.status::text = 'pending')
          OR (a.professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled() AND a.status::text NOT IN ('completed', 'cancelled', 'no_show'))
        )
    )
  );

CREATE POLICY appointment_services_update ON public.appointment_services
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY appointment_services_delete ON public.appointment_services
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY conversations_select ON public.conversations
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY conversations_insert ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND public.mfa_satisfied_if_enrolled()
    AND (
      customer_id = auth.uid()
      OR (professional_id = auth.uid() AND public.current_user_role_text() = 'professional')
      OR public.is_admin_or_manager()
    )
  );

CREATE POLICY conversations_update ON public.conversations
  FOR UPDATE TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY conversations_delete ON public.conversations
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY messages_select ON public.messages
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          (c.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (c.professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
        )
    )
  );

CREATE POLICY messages_insert ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND public.mfa_satisfied_if_enrolled()
    AND sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          c.customer_id = auth.uid()
          OR (c.professional_id = auth.uid() AND public.current_user_role_text() = 'professional')
          OR public.is_admin_or_manager()
        )
    )
  );

CREATE POLICY messages_update_read ON public.messages
  FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          (c.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (c.professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
        )
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          (c.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (c.professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
        )
    )
  );

CREATE POLICY messages_delete ON public.messages
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY product_categories_select_anon ON public.product_categories
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY product_categories_select_authenticated ON public.product_categories
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin_or_manager());

CREATE POLICY product_categories_insert_mgr ON public.product_categories
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY product_categories_update_mgr ON public.product_categories
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY product_categories_delete_mgr ON public.product_categories
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY products_select_anon ON public.products
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY products_select_authenticated ON public.products
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin_or_manager());

CREATE POLICY products_insert_mgr ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY products_update_mgr ON public.products
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY products_delete_mgr ON public.products
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY inventory_movements_select_mgr ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY inventory_movements_insert_mgr ON public.inventory_movements
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY payments_select ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = payments.appointment_id
        AND a.customer_id = auth.uid()
        AND public.is_active_user()
        AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY payments_insert_mgr ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY payments_update_mgr ON public.payments
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY payments_delete_admin ON public.payments
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY commissions_select ON public.commissions
  FOR SELECT TO authenticated
  USING (
    (professional_id = auth.uid() AND public.current_user_role_text() = 'professional' AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY commissions_insert_mgr ON public.commissions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY commissions_update_mgr ON public.commissions
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY commissions_delete_admin ON public.commissions
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY expenses_select_mgr ON public.expenses
  FOR SELECT TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY expenses_insert_mgr ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY expenses_update_mgr ON public.expenses
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY expenses_delete_admin ON public.expenses
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (
    (user_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY notifications_insert_mgr ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (
    (user_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    (user_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR public.is_admin_or_manager()
  );

CREATE POLICY notifications_delete_admin ON public.notifications
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY salon_settings_select_anon ON public.salon_settings
  FOR SELECT TO anon
  USING (true);

CREATE POLICY salon_settings_select_authenticated ON public.salon_settings
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY salon_settings_insert_admin ON public.salon_settings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY salon_settings_update_admin ON public.salon_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY salon_settings_delete_admin ON public.salon_settings
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY social_links_select_anon ON public.social_links
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY social_links_select_authenticated ON public.social_links
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin_or_manager());

CREATE POLICY social_links_insert_mgr ON public.social_links
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY social_links_update_mgr ON public.social_links
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY social_links_delete_mgr ON public.social_links
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY audit_logs_read_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. ARMAZENAMENTO PRIVADO DE DOCUMENTOS ('private-documents', SEM TOCAR EM 'public-vitrine')
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'private-documents',
  'private-documents',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS private_docs_select_owner_or_admin ON storage.objects;
CREATE POLICY private_docs_select_owner_or_admin ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'private-documents'
    AND name NOT LIKE '%..%'
    AND (
      (
        COALESCE((storage.foldername(name))[1], '') = auth.uid()::text
        AND public.is_active_user()
        AND public.mfa_satisfied_if_enrolled()
      )
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS private_docs_insert_owner_or_admin ON storage.objects;
CREATE POLICY private_docs_insert_owner_or_admin ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'private-documents'
    AND name NOT LIKE '%..%'
    AND (
      (
        COALESCE((storage.foldername(name))[1], '') = auth.uid()::text
        AND public.is_active_user()
        AND public.mfa_satisfied_if_enrolled()
      )
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS private_docs_update_admin ON storage.objects;
CREATE POLICY private_docs_update_admin ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'private-documents' AND public.is_admin())
  WITH CHECK (bucket_id = 'private-documents' AND public.is_admin());

DROP POLICY IF EXISTS private_docs_delete_owner_or_admin ON storage.objects;
CREATE POLICY private_docs_delete_owner_or_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'private-documents'
    AND name NOT LIKE '%..%'
    AND (
      (
        COALESCE((storage.foldername(name))[1], '') = auth.uid()::text
        AND public.is_active_user()
        AND public.mfa_satisfied_if_enrolled()
      )
      OR public.is_admin()
    )
  );

-- -----------------------------------------------------------------------------
-- 5. FECHAMENTO DE CAIXA (cash_register_closings) & PROTEÇÕES FINANCEIRAS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cash_register_closings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  closing_date DATE NOT NULL UNIQUE,
  opening_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  gross_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
  refunds_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  expenses_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  commissions_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  net_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'closed',
  notes TEXT,
  closed_by UUID REFERENCES auth.users(id),
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reopened_by UUID REFERENCES auth.users(id),
  reopened_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_cash_closing_status CHECK (status IN ('closed', 'reopened')),
  CONSTRAINT chk_cash_closing_nonneg CHECK (
    opening_balance >= 0 AND gross_revenue >= 0 AND refunds_total >= 0
    AND expenses_total >= 0 AND commissions_total >= 0
  )
);

REVOKE ALL ON TABLE public.cash_register_closings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cash_register_closings TO authenticated;
ALTER TABLE public.cash_register_closings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cash_closings_select_mgr ON public.cash_register_closings;
CREATE POLICY cash_closings_select_mgr ON public.cash_register_closings
  FOR SELECT TO authenticated
  USING (public.is_admin_or_manager());

DROP POLICY IF EXISTS cash_closings_insert_mgr ON public.cash_register_closings;
DROP POLICY IF EXISTS cash_closings_update_admin ON public.cash_register_closings;

CREATE OR REPLACE FUNCTION public.is_cash_date_closed(p_date date)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.cash_register_closings c
    WHERE c.closing_date = p_date
      AND c.status = 'closed'
  );
$$;

REVOKE ALL ON FUNCTION public.is_cash_date_closed(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_cash_date_closed(date) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_cash_closing_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Registros de fechamento de caixa são imutáveis e não podem ser excluídos.';
  END IF;

  IF NOT (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin'))
     AND current_setting('app.cash_closing_rpc', true) <> '1' THEN
    RAISE EXCEPTION 'Fechamento e reabertura de caixa só podem ser executados pelas RPCs oficiais.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_payment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tz text := 'America/Sao_Paulo';
  v_old_date date;
  v_new_date date;
  v_appt_status text;
BEGIN
  SELECT COALESCE(NULLIF(btrim(timezone), ''), 'America/Sao_Paulo') INTO v_tz
  FROM public.salon_settings LIMIT 1;
  v_tz := COALESCE(v_tz, 'America/Sao_Paulo');

  IF TG_OP = 'DELETE' THEN
    IF OLD.status::text IN ('paid', 'refunded') THEN
      RAISE EXCEPTION 'Pagamentos confirmados ou estornados não podem ser excluídos; registre um estorno.';
    END IF;
    v_old_date := timezone(v_tz, COALESCE(OLD.paid_at, OLD.created_at))::date;
    PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || v_old_date::text));
    IF public.is_cash_date_closed(v_old_date) THEN
      RAISE EXCEPTION 'Caixa do dia % já está fechado. Reabra o caixa como administrador antes de alterar.', v_old_date;
    END IF;
    RETURN OLD;
  END IF;

  IF COALESCE(NEW.amount, 0) <= 0 THEN
    RAISE EXCEPTION 'O valor do pagamento deve ser maior que zero.';
  END IF;

  IF NEW.appointment_id IS NOT NULL THEN
    SELECT a.status::text INTO v_appt_status
    FROM public.appointments a
    WHERE a.id = NEW.appointment_id;

    IF v_appt_status IS NULL THEN
      RAISE EXCEPTION 'Agendamento vinculado ao pagamento não encontrado.';
    END IF;

    IF NEW.status::text = 'paid' AND v_appt_status IN ('cancelled', 'no_show') THEN
      RAISE EXCEPTION 'Não é possível confirmar pagamento para agendamento cancelado ou não comparecido.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
    IF NEW.status::text = 'paid' AND NEW.paid_at IS NULL THEN
      NEW.paid_at := now();
    END IF;
    IF NEW.status::text = 'paid' AND NEW.appointment_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.appointment_id = NEW.appointment_id
        AND p.status::text = 'paid'
    ) THEN
      RAISE EXCEPTION 'Este agendamento já possui um pagamento confirmado.';
    END IF;
  ELSE
    NEW.created_by := OLD.created_by;
    IF OLD.status::text IN ('paid', 'refunded') THEN
      IF NEW.amount IS DISTINCT FROM OLD.amount
         OR NEW.method IS DISTINCT FROM OLD.method
         OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
         OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Valor, forma, data de pagamento e vínculo de pagamento confirmado não podem ser alterados.';
      END IF;
      IF OLD.status::text = 'paid' AND NEW.status::text NOT IN ('paid', 'refunded') THEN
        RAISE EXCEPTION 'Um pagamento confirmado só pode permanecer pago ou ser estornado.';
      END IF;
      IF OLD.status::text = 'refunded' AND NEW.status::text <> 'refunded' THEN
        RAISE EXCEPTION 'Um pagamento estornado não pode ser reativado.';
      END IF;
    END IF;
    IF NEW.status::text = 'paid' AND NEW.paid_at IS NULL THEN
      NEW.paid_at := now();
    END IF;
    IF NEW.status::text = 'paid' AND OLD.status::text <> 'paid' AND NEW.appointment_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.appointment_id = NEW.appointment_id
        AND p.id <> OLD.id
        AND p.status::text = 'paid'
    ) THEN
      RAISE EXCEPTION 'Este agendamento já possui outro pagamento confirmado.';
    END IF;
  END IF;

  v_new_date := timezone(v_tz, COALESCE(NEW.paid_at, NEW.created_at, now()))::date;
  IF TG_OP = 'UPDATE' THEN
    v_old_date := timezone(v_tz, COALESCE(OLD.paid_at, OLD.created_at))::date;
    IF v_old_date <> v_new_date THEN
      PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || LEAST(v_old_date, v_new_date)::text));
      PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || GREATEST(v_old_date, v_new_date)::text));
    ELSE
      PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || v_new_date::text));
    END IF;
    IF public.is_cash_date_closed(v_old_date) THEN
      RAISE EXCEPTION 'Caixa do dia % já está fechado. Reabra o caixa como administrador antes de alterar pagamentos.', v_old_date;
    END IF;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || v_new_date::text));
  END IF;

  IF public.is_cash_date_closed(v_new_date) THEN
    RAISE EXCEPTION 'Caixa do dia % já está fechado. Reabra o caixa como administrador antes de lançar ou alterar pagamentos.', v_new_date;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_commission_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tz text := 'America/Sao_Paulo';
  v_comp_date date;
BEGIN
  SELECT COALESCE(NULLIF(btrim(timezone), ''), 'America/Sao_Paulo') INTO v_tz
  FROM public.salon_settings LIMIT 1;
  v_tz := COALESCE(v_tz, 'America/Sao_Paulo');

  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'paid' THEN
      RAISE EXCEPTION 'Comissões já pagas não podem ser excluídas.';
    END IF;
    v_comp_date := timezone(v_tz, COALESCE(OLD.created_at, now()))::date;
    IF public.is_cash_date_closed(v_comp_date) THEN
      RAISE EXCEPTION 'Caixa do dia % já está fechado. Reabra o caixa como administrador antes de excluir comissão.', v_comp_date;
    END IF;
    RETURN OLD;
  END IF;

  IF COALESCE(NEW.base_amount, -1) < 0 OR COALESCE(NEW.rate, -1) < 0 OR NEW.rate > 100 THEN
    RAISE EXCEPTION 'Base de cálculo ou alíquota de comissão inválidas.';
  END IF;

  IF NEW.status NOT IN ('pending', 'approved', 'paid', 'cancelled') THEN
    RAISE EXCEPTION 'Status de comissão inválido.';
  END IF;

  IF NEW.appointment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.appointments a WHERE a.id = NEW.appointment_id
  ) THEN
    RAISE EXCEPTION 'Agendamento vinculado à comissão não encontrado.';
  END IF;

  v_comp_date := timezone(v_tz, COALESCE(CASE WHEN TG_OP = 'UPDATE' THEN OLD.created_at ELSE NEW.created_at END, now()))::date;
  IF public.is_cash_date_closed(v_comp_date) THEN
    RAISE EXCEPTION 'Caixa do dia % já está fechado. Reabra o caixa como administrador antes de alterar comissões.', v_comp_date;
  END IF;

  IF NEW.appointment_id IS NOT NULL AND NEW.status <> 'cancelled' THEN
    PERFORM pg_advisory_xact_lock(hashtext('comm:' || NEW.appointment_id::text || ':' || NEW.professional_id::text));
    IF EXISTS (
      SELECT 1 FROM public.commissions c
      WHERE c.appointment_id = NEW.appointment_id
        AND c.professional_id = NEW.professional_id
        AND c.status <> 'cancelled'
        AND c.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
      RAISE EXCEPTION 'Já existe uma comissão ativa registrada para este atendimento e profissional.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.commission_amount := round((NEW.base_amount * NEW.rate / 100.0)::numeric, 2);
  ELSE
    IF OLD.status = 'paid' THEN
      IF NEW.base_amount IS DISTINCT FROM OLD.base_amount
         OR NEW.rate IS DISTINCT FROM OLD.rate
         OR NEW.commission_amount IS DISTINCT FROM OLD.commission_amount
         OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
         OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
         OR NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Comissão já paga é definitiva e não pode ter valores ou status alterados.';
      END IF;
    ELSE
      NEW.commission_amount := round((NEW.base_amount * NEW.rate / 100.0)::numeric, 2);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_expense_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || OLD.incurred_on::text));
    IF public.is_cash_date_closed(OLD.incurred_on) THEN
      RAISE EXCEPTION 'Caixa do dia % já está fechado. Reabra o caixa como administrador para excluir.', OLD.incurred_on;
    END IF;
    RETURN OLD;
  END IF;

  IF btrim(COALESCE(NEW.description, '')) = '' THEN
    RAISE EXCEPTION 'A descrição da despesa é obrigatória.';
  END IF;
  IF COALESCE(NEW.amount, 0) <= 0 THEN
    RAISE EXCEPTION 'O valor da despesa deve ser maior que zero.';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.incurred_on <> NEW.incurred_on THEN
    PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || LEAST(OLD.incurred_on, NEW.incurred_on)::text));
    PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || GREATEST(OLD.incurred_on, NEW.incurred_on)::text));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || NEW.incurred_on::text));
  END IF;

  IF public.is_cash_date_closed(NEW.incurred_on)
     OR (TG_OP = 'UPDATE' AND public.is_cash_date_closed(OLD.incurred_on)) THEN
    RAISE EXCEPTION 'Caixa desta data já está fechado. Reabra o caixa como administrador antes de alterar despesas.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  ELSE
    NEW.created_by := OLD.created_by;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_appointment_payment_and_commission(
  p_appointment_id uuid,
  p_amount numeric,
  p_method text,
  p_external_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pro_id uuid;
  v_appt_status text;
  v_rate numeric := 0;
  v_payment_id uuid;
  v_commission_id uuid;
  v_method_typed public.payments%ROWTYPE;
BEGIN
  IF NOT public.is_admin_or_manager() THEN
    RAISE EXCEPTION 'Acesso negado para registrar pagamento financeiro.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'O valor do pagamento deve ser maior que zero.';
  END IF;

  IF p_method IS NULL OR p_method NOT IN ('cash', 'pix', 'credit_card', 'debit_card', 'transfer', 'other') THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  SELECT professional_id, status::text
  INTO v_pro_id, v_appt_status
  FROM public.appointments
  WHERE id = p_appointment_id
  FOR UPDATE;

  IF v_pro_id IS NULL THEN
    RAISE EXCEPTION 'Agendamento não encontrado.';
  END IF;

  IF v_appt_status IN ('cancelled', 'no_show') THEN
    RAISE EXCEPTION 'Não é possível registrar pagamento para agendamento cancelado ou não comparecido.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.appointment_id = p_appointment_id
      AND p.status::text = 'paid'
  ) THEN
    RAISE EXCEPTION 'Este agendamento já possui um pagamento confirmado.';
  END IF;

  v_method_typed := jsonb_populate_record(
    NULL::public.payments,
    jsonb_build_object('method', p_method, 'status', 'paid')
  );

  INSERT INTO public.payments (
    appointment_id, amount, method, status, external_reference, paid_at, created_by
  ) VALUES (
    p_appointment_id, round(p_amount, 2), v_method_typed.method, v_method_typed.status,
    NULLIF(btrim(p_external_reference), ''), now(), auth.uid()
  )
  RETURNING id INTO v_payment_id;

  UPDATE public.appointments
  SET status = 'completed',
      updated_at = now()
  WHERE id = p_appointment_id
    AND status::text <> 'completed';

  SELECT COALESCE(pd.commission_rate, 0) INTO v_rate
  FROM public.professional_details pd
  WHERE pd.user_id = v_pro_id;

  IF COALESCE(v_rate, 0) > 0 AND NOT EXISTS (
    SELECT 1 FROM public.commissions c
    WHERE c.appointment_id = p_appointment_id
      AND c.professional_id = v_pro_id
      AND c.status <> 'cancelled'
  ) THEN
    INSERT INTO public.commissions (
      professional_id, appointment_id, base_amount, rate, commission_amount, status
    ) VALUES (
      v_pro_id, p_appointment_id, round(p_amount, 2), v_rate,
      round((p_amount * v_rate / 100.0)::numeric, 2), 'pending'
    )
    RETURNING id INTO v_commission_id;
  END IF;

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'commission_id', v_commission_id,
    'appointment_id', p_appointment_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.close_cash_register(
  p_closing_date date DEFAULT CURRENT_DATE,
  p_opening_balance numeric DEFAULT 0,
  p_notes text DEFAULT NULL
)
RETURNS public.cash_register_closings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tz text := 'America/Sao_Paulo';
  v_today date;
  v_existing public.cash_register_closings;
  v_gross numeric(12, 2) := 0;
  v_refunds numeric(12, 2) := 0;
  v_expenses numeric(12, 2) := 0;
  v_commissions numeric(12, 2) := 0;
  v_breakdown jsonb := '{}'::jsonb;
  v_net numeric(12, 2) := 0;
  v_result public.cash_register_closings;
BEGIN
  IF NOT public.is_admin_or_manager() THEN
    RAISE EXCEPTION 'Somente admin ou gerente podem fechar o caixa.';
  END IF;

  IF p_closing_date IS NULL THEN
    RAISE EXCEPTION 'Data de fechamento obrigatória.';
  END IF;

  IF COALESCE(p_opening_balance, 0) < 0 THEN
    RAISE EXCEPTION 'O saldo inicial não pode ser negativo.';
  END IF;

  SELECT COALESCE(NULLIF(btrim(timezone), ''), 'America/Sao_Paulo') INTO v_tz
  FROM public.salon_settings LIMIT 1;
  v_tz := COALESCE(v_tz, 'America/Sao_Paulo');
  v_today := timezone(v_tz, now())::date;

  IF p_closing_date > v_today THEN
    RAISE EXCEPTION 'Não é permitido fechar o caixa de uma data futura (%).', p_closing_date;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || p_closing_date::text));

  SELECT * INTO v_existing
  FROM public.cash_register_closings
  WHERE closing_date = p_closing_date
  FOR UPDATE;

  IF v_existing.id IS NOT NULL AND v_existing.status = 'closed' THEN
    RAISE EXCEPTION 'O caixa de % já está fechado.', p_closing_date;
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN p.status::text = 'paid' THEN p.amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN p.status::text = 'refunded' THEN p.amount ELSE 0 END), 0)
  INTO v_gross, v_refunds
  FROM public.payments p
  WHERE timezone(v_tz, COALESCE(p.paid_at, p.created_at))::date = p_closing_date;

  SELECT COALESCE(jsonb_object_agg(method_key, method_total), '{}'::jsonb)
  INTO v_breakdown
  FROM (
    SELECT p.method::text AS method_key, COALESCE(SUM(p.amount), 0) AS method_total
    FROM public.payments p
    WHERE p.status::text = 'paid'
      AND timezone(v_tz, COALESCE(p.paid_at, p.created_at))::date = p_closing_date
    GROUP BY p.method::text
  ) q;

  SELECT COALESCE(SUM(e.amount), 0)
  INTO v_expenses
  FROM public.expenses e
  WHERE e.incurred_on = p_closing_date;

  SELECT COALESCE(SUM(c.commission_amount), 0)
  INTO v_commissions
  FROM public.commissions c
  WHERE c.status <> 'cancelled'
    AND timezone(v_tz, c.created_at)::date = p_closing_date;

  v_net := COALESCE(p_opening_balance, 0) + v_gross - v_refunds - v_expenses;

  PERFORM set_config('app.cash_closing_rpc', '1', true);
  INSERT INTO public.cash_register_closings (
    closing_date, opening_balance, gross_revenue, refunds_total,
    expenses_total, commissions_total, net_balance, payment_breakdown,
    status, notes, closed_by, closed_at
  ) VALUES (
    p_closing_date, round(COALESCE(p_opening_balance, 0), 2), v_gross, v_refunds,
    v_expenses, v_commissions, v_net, COALESCE(v_breakdown, '{}'::jsonb),
    'closed', NULLIF(btrim(p_notes), ''), auth.uid(), now()
  )
  ON CONFLICT (closing_date) DO UPDATE SET
    opening_balance = EXCLUDED.opening_balance,
    gross_revenue = EXCLUDED.gross_revenue,
    refunds_total = EXCLUDED.refunds_total,
    expenses_total = EXCLUDED.expenses_total,
    commissions_total = EXCLUDED.commissions_total,
    net_balance = EXCLUDED.net_balance,
    payment_breakdown = EXCLUDED.payment_breakdown,
    status = 'closed',
    notes = COALESCE(EXCLUDED.notes, public.cash_register_closings.notes),
    closed_by = auth.uid(),
    closed_at = now(),
    updated_at = now()
  RETURNING * INTO v_result;
  PERFORM set_config('app.cash_closing_rpc', '0', true);

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_cash_register(
  p_closing_date date,
  p_reason text
)
RETURNS public.cash_register_closings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result public.cash_register_closings;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Somente administrador (ADM) pode reabrir um caixa fechado.';
  END IF;

  IF btrim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Informe o motivo obrigatório para reabertura do caixa.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('cash_date:' || p_closing_date::text));
  PERFORM set_config('app.cash_closing_rpc', '1', true);

  UPDATE public.cash_register_closings
  SET status = 'reopened',
      notes = concat_ws(E'\n', notes, '[Reaberto em ' || to_char(now(), 'YYYY-MM-DD HH24:MI') || '] ' || btrim(p_reason)),
      reopened_by = auth.uid(),
      reopened_at = now(),
      updated_at = now()
  WHERE closing_date = p_closing_date
    AND status = 'closed'
  RETURNING * INTO v_result;

  PERFORM set_config('app.cash_closing_rpc', '0', true);

  IF v_result.id IS NULL THEN
    RAISE EXCEPTION 'Nenhum caixa fechado encontrado para a data %.', p_closing_date;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    'REOPEN_CASH_REGISTER',
    'cash_register_closings',
    v_result.id::text,
    jsonb_build_object('closing_date', p_closing_date, 'reason', btrim(p_reason), 'at', now())
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.register_appointment_payment_and_commission(uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_cash_register(date, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reopen_cash_register(date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_appointment_payment_and_commission(uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_cash_register(date, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_cash_register(date, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. PERFIS, LGPD, AGENDA ANTI-CONFLITO, MENSAGENS, ESTOQUE E AUDITORIA (P2)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_active_admins integer;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Identificador e data de criação do perfil são imutáveis.';
  END IF;

  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active)
     AND NOT (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin'))
     AND NOT public.is_admin() THEN
    IF NOT (
      current_setting('app.lgpd_anonymizing', true) = '1'
      AND OLD.id = auth.uid()
      AND NEW.role IS NOT DISTINCT FROM OLD.role
      AND NEW.is_active = false
      AND NEW.full_name = 'Usuário Removido (LGPD)'
    ) THEN
      RAISE EXCEPTION 'Somente administradores podem alterar função ou status da conta.';
    END IF;
  END IF;

  IF OLD.role::text = 'admin' AND OLD.is_active = true
     AND (NEW.role::text <> 'admin' OR NEW.is_active = false) THEN
    SELECT count(*) INTO v_active_admins
    FROM public.profiles p
    WHERE p.role::text = 'admin'
      AND p.is_active = true
      AND p.id <> OLD.id;
    IF v_active_admins = 0 THEN
      RAISE EXCEPTION 'Não é permitido remover ou desativar o último administrador ativo.';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_professional_details_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_user_role_text();
  v_target_eligible boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin'))
       AND NOT public.is_admin_or_manager() THEN
      RAISE EXCEPTION 'Somente admin ou gerente podem cadastrar detalhes de profissional.';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.user_id
        AND p.is_active = true
        AND p.role::text IN ('professional', 'admin', 'manager')
    ) INTO v_target_eligible;
    IF NOT v_target_eligible THEN
      RAISE EXCEPTION 'O usuário vinculado ao perfil profissional deve estar ativo e ter papel de equipe.';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Vínculo e data de criação do profissional são imutáveis.';
    END IF;
    IF NOT (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin'))
       AND NOT public.is_admin_or_manager() THEN
      IF v_role IS DISTINCT FROM 'professional' OR OLD.user_id IS DISTINCT FROM auth.uid() OR NOT public.mfa_satisfied_if_enrolled() THEN
        RAISE EXCEPTION 'Permissão insuficiente para alterar dados do profissional.';
      END IF;
      IF NEW.commission_rate IS DISTINCT FROM OLD.commission_rate THEN
        RAISE EXCEPTION 'Somente admin ou gerente podem alterar a alíquota de comissão.';
      END IF;
    END IF;
  END IF;

  IF NEW.commission_rate < 0 OR NEW.commission_rate > 100 THEN
    RAISE EXCEPTION 'A comissão deve estar entre 0%% e 100%%.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_account_anonymization()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF NOT public.mfa_satisfied_if_enrolled() THEN
    RAISE EXCEPTION 'Verificação em duas etapas (MFA/AAL2) obrigatória para anonimizar a conta.';
  END IF;

  PERFORM set_config('app.lgpd_anonymizing', '1', true);
  UPDATE public.appointments
  SET customer_name = 'Cliente Removido (LGPD)',
      customer_phone = NULL,
      customer_notes = NULL,
      updated_at = now()
  WHERE customer_id = auth.uid();

  UPDATE public.profiles
  SET full_name = 'Usuário Removido (LGPD)',
      phone = NULL,
      avatar_url = NULL,
      is_active = false,
      updated_at = now()
  WHERE id = auth.uid();
  PERFORM set_config('app.lgpd_anonymizing', '0', true);

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    'LGPD_ANONYMIZE',
    'profiles',
    auth.uid()::text,
    jsonb_build_object('reason', 'user_request', 'at', now())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_account_anonymization() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_account_anonymization() TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_salon_settings_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF btrim(COALESCE(NEW.salon_name, '')) = '' THEN
    RAISE EXCEPTION 'O nome do salão é obrigatório.';
  END IF;
  IF NEW.booking_lead_time_minutes < 0 OR NEW.cancellation_limit_hours < 0 THEN
    RAISE EXCEPTION 'Prazos de agendamento e cancelamento não podem ser negativos.';
  END IF;
  IF NEW.logo_url IS NOT NULL AND btrim(NEW.logo_url) <> '' AND NEW.logo_url !~* '^(https://|/)' THEN
    RAISE EXCEPTION 'URL de logotipo deve ser HTTPS ou caminho relativo seguro.';
  END IF;
  NEW.timezone := COALESCE(NULLIF(btrim(NEW.timezone), ''), 'America/Sao_Paulo');
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_working_hours_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pro_ok boolean := false;
BEGIN
  IF NEW.weekday IS NULL OR NEW.weekday < 0 OR NEW.weekday > 6 THEN
    RAISE EXCEPTION 'Dia da semana inválido em working_hours (0 a 6).';
  END IF;
  IF NOT COALESCE(NEW.is_day_off, false) AND NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'O horário de término do expediente deve ser posterior ao início.';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.professional_id
      AND p.is_active = true
      AND p.role::text IN ('professional', 'admin', 'manager')
  ) INTO v_pro_ok;
  IF NOT v_pro_ok THEN
    RAISE EXCEPTION 'Profissional inválido ou inativo para configuração de horário.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_blocked_times_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pro_ok boolean := false;
BEGIN
  IF NEW.ends_at <= NEW.starts_at THEN
    RAISE EXCEPTION 'O término do bloqueio deve ser posterior ao início.';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.professional_id
      AND p.is_active = true
      AND p.role::text IN ('professional', 'admin', 'manager')
  ) INTO v_pro_ok;
  IF NOT v_pro_ok THEN
    RAISE EXCEPTION 'Profissional inválido ou inativo para bloqueio de agenda.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  ELSE
    NEW.created_by := OLD.created_by;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_appointment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_user_role_text();
  v_online_enabled boolean := true;
  v_lead_minutes integer := 0;
  v_cancel_hours integer := 0;
  v_accepts_online boolean := true;
  v_pro_active boolean := false;
  v_cust_active boolean := false;
  v_lock_first uuid;
  v_lock_second uuid;
BEGIN
  IF NEW.ends_at <= NEW.starts_at THEN
    RAISE EXCEPTION 'O término do agendamento deve ser posterior ao início.';
  END IF;

  IF btrim(COALESCE(NEW.customer_name, '')) = '' THEN
    RAISE EXCEPTION 'Nome do cliente é obrigatório no agendamento.';
  END IF;

  IF COALESCE(NEW.total_amount, 0) < 0 THEN
    RAISE EXCEPTION 'O valor total do agendamento não pode ser negativo.';
  END IF;

  IF NEW.status::text NOT IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show') THEN
    RAISE EXCEPTION 'Status de agendamento inválido.';
  END IF;

  IF auth.uid() IS NOT NULL AND v_role IS NULL THEN
    RAISE EXCEPTION 'Conta inativa ou sem permissão para alterar agendamentos.';
  END IF;

  IF TG_OP = 'UPDATE'
     AND current_setting('app.syncing_appointment_total', true) = '1'
     AND pg_trigger_depth() >= 2
     AND NEW.customer_id IS NOT DISTINCT FROM OLD.customer_id
     AND NEW.professional_id IS NOT DISTINCT FROM OLD.professional_id
     AND NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at
     AND NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.internal_notes IS NOT DISTINCT FROM OLD.internal_notes
     AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.customer_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.customer_id IS DISTINCT FROM OLD.customer_id) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.customer_id AND p.is_active = true
    ) INTO v_cust_active;
    IF NOT v_cust_active THEN
      RAISE EXCEPTION 'Cliente vinculado ao agendamento está inativo ou inexistente.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT'
     OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
     OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
     OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
     OR (OLD.status::text IN ('cancelled', 'no_show') AND NEW.status::text NOT IN ('cancelled', 'no_show')) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.professional_id
        AND p.is_active = true
        AND p.role::text IN ('professional', 'admin', 'manager')
    ) INTO v_pro_active;

    IF NOT v_pro_active THEN
      RAISE EXCEPTION 'Profissional selecionado está inativo ou indisponível.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_role = 'client' THEN
      SELECT COALESCE(s.online_booking_enabled, true), COALESCE(s.booking_lead_time_minutes, 0)
      INTO v_online_enabled, v_lead_minutes
      FROM public.salon_settings s
      LIMIT 1;

      IF NOT COALESCE(v_online_enabled, true) THEN
        RAISE EXCEPTION 'O agendamento online está temporariamente desativado.';
      END IF;

      SELECT COALESCE(pd.accepts_online_booking, true)
      INTO v_accepts_online
      FROM public.professional_details pd
      WHERE pd.user_id = NEW.professional_id;

      IF NOT COALESCE(v_accepts_online, true) THEN
        RAISE EXCEPTION 'Este profissional não está aceitando agendamentos online.';
      END IF;

      IF NEW.starts_at < (now() + make_interval(mins => GREATEST(0, COALESCE(v_lead_minutes, 0)))) THEN
        RAISE EXCEPTION 'Horário fora da antecedência mínima exigida para agendamento.';
      END IF;

      NEW.customer_id := auth.uid();
      NEW.status := 'pending';
      NEW.internal_notes := NULL;
      NEW.total_amount := 0;
      NEW.created_by := auth.uid();
    ELSIF v_role = 'professional' THEN
      IF NEW.professional_id <> auth.uid() THEN
        RAISE EXCEPTION 'Profissional só pode criar agendamentos na própria agenda.';
      END IF;
      NEW.created_by := auth.uid();
    ELSE
      NEW.created_by := COALESCE(NEW.created_by, auth.uid());
    END IF;
  ELSE
    NEW.created_by := OLD.created_by;

    IF v_role = 'client' THEN
      IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
         OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
         OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
         OR NEW.internal_notes IS DISTINCT FROM OLD.internal_notes
         OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
         OR NEW.ends_at IS DISTINCT FROM OLD.ends_at THEN
        RAISE EXCEPTION 'Clientes não podem alterar valores, profissional, horário ou notas internas.';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status::text <> 'cancelled' THEN
          RAISE EXCEPTION 'Clientes só podem cancelar o próprio agendamento.';
        END IF;
        IF OLD.status::text NOT IN ('pending', 'confirmed') THEN
          RAISE EXCEPTION 'Não é possível cancelar um agendamento já finalizado ou encerrado.';
        END IF;

        SELECT COALESCE(s.cancellation_limit_hours, 0)
        INTO v_cancel_hours
        FROM public.salon_settings s
        LIMIT 1;

        IF COALESCE(v_cancel_hours, 0) > 0
           AND OLD.starts_at < (now() + make_interval(hours => v_cancel_hours)) THEN
          RAISE EXCEPTION 'Prazo limite para cancelamento online expirado. Entre em contato com o salão.';
        END IF;
      END IF;
    ELSIF v_role = 'professional' THEN
      IF OLD.professional_id <> auth.uid() THEN
        RAISE EXCEPTION 'Profissional só pode alterar atendimentos da própria agenda.';
      END IF;
      IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
         OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
         OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
        RAISE EXCEPTION 'Somente admin ou gerente podem alterar cliente, profissional ou valor total.';
      END IF;
      IF OLD.status::text IN ('completed', 'cancelled', 'no_show') AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Atendimento encerrado (concluído, cancelado ou faltoso) só pode ser reaberto por admin ou gerente.';
      END IF;
      IF OLD.status::text IN ('completed', 'cancelled', 'no_show')
         AND (NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.ends_at IS DISTINCT FROM OLD.ends_at) THEN
        RAISE EXCEPTION 'Não é permitido alterar o horário de um atendimento já encerrado.';
      END IF;
    END IF;
  END IF;

  IF NEW.status::text NOT IN ('cancelled', 'no_show')
     AND (
       TG_OP = 'INSERT'
       OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
       OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
       OR (OLD.status::text IN ('cancelled', 'no_show') AND NEW.status::text NOT IN ('cancelled', 'no_show'))
     ) THEN
    IF TG_OP = 'UPDATE' AND OLD.professional_id IS DISTINCT FROM NEW.professional_id THEN
      v_lock_first := LEAST(OLD.professional_id, NEW.professional_id);
      v_lock_second := GREATEST(OLD.professional_id, NEW.professional_id);
      PERFORM pg_advisory_xact_lock(hashtext('appt:' || v_lock_first::text));
      PERFORM pg_advisory_xact_lock(hashtext('appt:' || v_lock_second::text));
    ELSE
      PERFORM pg_advisory_xact_lock(hashtext('appt:' || NEW.professional_id::text));
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.appointments a
      WHERE a.professional_id = NEW.professional_id
        AND a.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
        AND a.status::text NOT IN ('cancelled', 'no_show')
        AND a.starts_at < NEW.ends_at
        AND a.ends_at > NEW.starts_at
    ) THEN
      RAISE EXCEPTION 'Conflito de horário: já existe outro agendamento ativo para este profissional neste intervalo.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.blocked_times bt
      WHERE bt.professional_id = NEW.professional_id
        AND bt.starts_at < NEW.ends_at
        AND bt.ends_at > NEW.starts_at
    ) THEN
      RAISE EXCEPTION 'Horário indisponível: existe um bloqueio registrado na agenda deste profissional.';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_appointment_service_price()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_user_role_text();
  v_price numeric;
  v_duration integer;
  v_custom numeric;
  v_pro_id uuid;
  v_cust_id uuid;
  v_appt_status text;
  v_is_privileged boolean := false;
BEGIN
  SELECT a.professional_id, a.customer_id, a.status::text
  INTO v_pro_id, v_cust_id, v_appt_status
  FROM public.appointments a
  WHERE a.id = COALESCE(NEW.appointment_id, OLD.appointment_id);

  IF v_pro_id IS NULL THEN
    RAISE EXCEPTION 'Agendamento vinculado não encontrado.';
  END IF;

  IF auth.uid() IS NOT NULL AND v_role IS NULL THEN
    RAISE EXCEPTION 'Conta inativa ou sem permissão.';
  END IF;

  v_is_privileged := (COALESCE(v_role, '') IN ('admin', 'manager'))
                     OR (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin'));

  IF TG_OP = 'DELETE' THEN
    IF NOT v_is_privileged THEN
      IF v_role = 'client' THEN
        RAISE EXCEPTION 'Clientes não podem remover itens de serviços do agendamento.';
      END IF;
      IF v_appt_status IN ('completed', 'cancelled', 'no_show') THEN
        RAISE EXCEPTION 'Não é possível remover serviços de um agendamento encerrado.';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF NOT v_is_privileged THEN
    IF v_role = 'client' THEN
      IF TG_OP <> 'INSERT' OR v_cust_id IS DISTINCT FROM auth.uid() OR v_appt_status <> 'pending' THEN
        RAISE EXCEPTION 'Clientes só podem adicionar serviços em agendamentos próprios pendentes.';
      END IF;
    ELSIF v_role = 'professional' THEN
      IF v_pro_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Profissional só pode alterar serviços dos próprios atendimentos.';
      END IF;
      IF v_appt_status IN ('completed', 'cancelled', 'no_show') THEN
        RAISE EXCEPTION 'Não é possível alterar serviços de um agendamento encerrado.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Permissão insuficiente para alterar itens do agendamento.';
    END IF;
  END IF;

  IF v_is_privileged THEN
    IF COALESCE(NEW.unit_price, -1) < 0 OR COALESCE(NEW.duration_minutes, 0) <= 0 THEN
      RAISE EXCEPTION 'Preço ou duração inválidos para o serviço.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.service_id IS NULL THEN
    RAISE EXCEPTION 'Serviço inválido.';
  END IF;

  SELECT s.price, s.duration_minutes
  INTO v_price, v_duration
  FROM public.services s
  WHERE s.id = NEW.service_id AND s.is_active = true;

  IF v_price IS NULL THEN
    RAISE EXCEPTION 'Serviço indisponível.';
  END IF;

  SELECT ps.custom_price INTO v_custom
  FROM public.professional_services ps
  WHERE ps.professional_id = v_pro_id AND ps.service_id = NEW.service_id;

  NEW.unit_price := COALESCE(v_custom, v_price);
  NEW.duration_minutes := GREATEST(5, COALESCE(v_duration, NEW.duration_minutes, 0));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_appointment_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_appt_id uuid := COALESCE(NEW.appointment_id, OLD.appointment_id);
  v_sum numeric(12, 2);
BEGIN
  SELECT COALESCE(SUM(unit_price), 0) INTO v_sum
  FROM public.appointment_services
  WHERE appointment_id = v_appt_id;

  PERFORM set_config('app.syncing_appointment_total', '1', true);
  UPDATE public.appointments
  SET total_amount = v_sum,
      updated_at = now()
  WHERE id = v_appt_id;
  PERFORM set_config('app.syncing_appointment_total', '0', true);

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_secure_appointment(
  p_professional_id uuid,
  p_service_ids uuid[],
  p_starts_at timestamptz,
  p_customer_notes text DEFAULT NULL,
  p_customer_name text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL,
  p_customer_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := public.current_user_role_text();
  v_target_customer_id uuid;
  v_target_active boolean := false;
  v_total_minutes integer := 0;
  v_total_amount numeric(12, 2) := 0;
  v_ends_at timestamptz;
  v_appt_id uuid;
  v_cust_name text;
  v_cust_phone text;
  v_srv record;
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'Conta autenticada e ativa obrigatória para agendar.';
  END IF;

  IF p_professional_id IS NULL OR p_starts_at IS NULL THEN
    RAISE EXCEPTION 'Profissional e data/hora de início são obrigatórios.';
  END IF;

  IF NOT public.mfa_satisfied_if_enrolled() THEN
    RAISE EXCEPTION 'Verificação em duas etapas (MFA/AAL2) obrigatória para concluir o agendamento.';
  END IF;

  IF v_role = 'professional' AND p_professional_id <> v_uid THEN
    RAISE EXCEPTION 'Profissional só pode agendar na própria agenda.';
  END IF;

  v_target_customer_id := CASE WHEN v_role = 'client' THEN v_uid ELSE COALESCE(p_customer_id, v_uid) END;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_target_customer_id AND p.is_active = true
  ) INTO v_target_active;
  IF NOT v_target_active THEN
    RAISE EXCEPTION 'Conta de cliente inativa ou inexistente.';
  END IF;

  IF p_service_ids IS NULL OR COALESCE(array_length(p_service_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Selecione ao menos um serviço válido.';
  END IF;

  SELECT full_name, phone INTO v_cust_name, v_cust_phone
  FROM public.profiles
  WHERE id = v_target_customer_id;

  v_cust_name := COALESCE(NULLIF(btrim(p_customer_name), ''), NULLIF(btrim(v_cust_name), ''), 'Cliente');
  v_cust_phone := COALESCE(NULLIF(btrim(p_customer_phone), ''), v_cust_phone);

  FOR v_srv IN
    SELECT s.id, s.name, s.duration_minutes,
           COALESCE(ps.custom_price, s.price) AS effective_price
    FROM unnest(p_service_ids) AS sid
    JOIN public.services s ON s.id = sid AND s.is_active = true
    LEFT JOIN public.professional_services ps
      ON ps.service_id = s.id AND ps.professional_id = p_professional_id
  LOOP
    v_count := v_count + 1;
    v_total_minutes := v_total_minutes + GREATEST(5, v_srv.duration_minutes);
    v_total_amount := v_total_amount + v_srv.effective_price;
  END LOOP;

  IF v_count <> array_length(p_service_ids, 1) OR v_total_minutes <= 0 THEN
    RAISE EXCEPTION 'Um ou mais serviços selecionados estão indisponíveis.';
  END IF;

  v_ends_at := p_starts_at + make_interval(mins => v_total_minutes);

  INSERT INTO public.appointments (
    customer_id, professional_id, customer_name, customer_phone,
    starts_at, ends_at, status, customer_notes, total_amount, created_by
  ) VALUES (
    v_target_customer_id,
    p_professional_id, v_cust_name, v_cust_phone,
    p_starts_at, v_ends_at, 'pending', NULLIF(btrim(p_customer_notes), ''), v_total_amount, v_uid
  )
  RETURNING id INTO v_appt_id;

  INSERT INTO public.appointment_services (
    appointment_id, service_id, service_name, duration_minutes, unit_price
  )
  SELECT v_appt_id, s.id, s.name, s.duration_minutes, COALESCE(ps.custom_price, s.price)
  FROM unnest(p_service_ids) AS sid
  JOIN public.services s ON s.id = sid AND s.is_active = true
  LEFT JOIN public.professional_services ps
    ON ps.service_id = s.id AND ps.professional_id = p_professional_id;

  RETURN v_appt_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_secure_appointment(uuid, uuid[], timestamptz, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_secure_appointment(uuid, uuid[], timestamptz, text, text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_conversation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_user_role_text();
BEGIN
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Conta inativa ou não autorizada para mensagens.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_role = 'client' THEN
      NEW.customer_id := auth.uid();
      IF NEW.appointment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.appointments a
        WHERE a.id = NEW.appointment_id AND a.customer_id = auth.uid()
      ) THEN
        RAISE EXCEPTION 'Agendamento vinculado inválido para este cliente.';
      END IF;
    END IF;
  ELSE
    IF NOT public.is_admin_or_manager() THEN
      IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
         OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
         OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Os participantes da conversa não podem ser alterados.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_touch_conversation_on_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_message_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Conta inativa não pode atualizar mensagens.';
  END IF;
  IF NOT public.is_admin_or_manager() THEN
    IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
       OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Não é permitido alterar o conteúdo ou remetente de uma mensagem enviada.';
    END IF;
    IF OLD.sender_id = auth.uid() AND NEW.read_at IS DISTINCT FROM OLD.read_at THEN
      RAISE EXCEPTION 'Apenas o destinatário pode marcar a mensagem como lida.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_notification_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Conta inativa não pode atualizar notificações.';
  END IF;
  IF NOT public.is_admin_or_manager() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Somente a marcação de leitura é permitida.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_product_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF btrim(COALESCE(NEW.name, '')) = '' THEN
    RAISE EXCEPTION 'O nome do produto é obrigatório.';
  END IF;
  IF COALESCE(NEW.price, -1) < 0 OR COALESCE(NEW.stock_quantity, -1) < 0 THEN
    RAISE EXCEPTION 'Preço e estoque não podem ser negativos.';
  END IF;
  IF NEW.image_url IS NOT NULL AND btrim(NEW.image_url) <> '' AND NEW.image_url !~* '^(https://|/)' THEN
    RAISE EXCEPTION 'URL de imagem do produto deve ser HTTPS ou caminho relativo seguro.';
  END IF;
  IF NEW.sku IS NOT NULL AND btrim(NEW.sku) <> '' THEN
    NEW.sku := btrim(NEW.sku);
    IF EXISTS (
      SELECT 1 FROM public.products p
      WHERE lower(btrim(p.sku)) = lower(NEW.sku)
        AND p.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
      RAISE EXCEPTION 'Já existe outro produto cadastrado com este SKU.';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
     AND NOT (current_setting('app.syncing_inventory_stock', true) = '1' AND pg_trigger_depth() >= 2)
     AND NOT (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin'))
     AND NOT public.is_admin_or_manager() THEN
    RAISE EXCEPTION 'Somente admin ou gerente autenticados com MFA podem ajustar estoque.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_direct_product_stock_adjustment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_delta integer;
BEGIN
  IF NEW.stock_quantity IS NOT DISTINCT FROM OLD.stock_quantity
     OR COALESCE(current_setting('app.syncing_inventory_stock', true), '0') = '1' THEN
    RETURN NEW;
  END IF;

  v_delta := NEW.stock_quantity - OLD.stock_quantity;
  IF v_delta <> 0 THEN
    PERFORM set_config('app.direct_stock_logging', '1', true);
    INSERT INTO public.inventory_movements (product_id, quantity_delta, reason, created_by)
    VALUES (NEW.id, v_delta, 'Ajuste direto no cadastro do produto', auth.uid());
    PERFORM set_config('app.direct_stock_logging', '0', true);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_inventory_movement_atomic()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_current_stock integer;
  v_next_stock integer;
BEGIN
  IF NEW.quantity_delta IS NULL OR NEW.quantity_delta = 0 THEN
    RAISE EXCEPTION 'A movimentação de estoque deve ter quantidade diferente de zero.';
  END IF;

  IF current_setting('app.direct_stock_logging', true) = '1' AND pg_trigger_depth() >= 2 THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
    RETURN NEW;
  END IF;

  SELECT p.stock_quantity
  INTO v_current_stock
  FROM public.products p
  WHERE p.id = NEW.product_id
  FOR UPDATE;

  IF v_current_stock IS NULL THEN
    RAISE EXCEPTION 'Produto não encontrado para movimentação de estoque.';
  END IF;

  v_next_stock := v_current_stock + NEW.quantity_delta;
  IF v_next_stock < 0 THEN
    RAISE EXCEPTION 'Estoque insuficiente: saldo atual (%) não suporta baixa de %.', v_current_stock, abs(NEW.quantity_delta);
  END IF;

  PERFORM set_config('app.syncing_inventory_stock', '1', true);
  UPDATE public.products
  SET stock_quantity = v_next_stock,
      updated_at = now()
  WHERE id = NEW.product_id;
  PERFORM set_config('app.syncing_inventory_stock', '0', true);

  NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_inventory_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Movimentações de estoque são imutáveis. Registre uma nova movimentação de ajuste.';
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_product_id uuid,
  p_quantity_delta integer,
  p_reason text DEFAULT NULL,
  p_reference_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_stock integer;
BEGIN
  IF NOT public.is_admin_or_manager() THEN
    RAISE EXCEPTION 'Acesso negado: apenas admin ou gerente podem movimentar estoque.';
  END IF;

  INSERT INTO public.inventory_movements (product_id, quantity_delta, reason, reference_id, created_by)
  VALUES (p_product_id, p_quantity_delta, NULLIF(btrim(p_reason), ''), p_reference_id, auth.uid());

  SELECT stock_quantity INTO v_new_stock
  FROM public.products
  WHERE id = p_product_id;

  RETURN v_new_stock;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_product_stock(uuid, integer, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(uuid, integer, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_write_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_record_id text;
  v_old jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  v_new jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE '{}'::jsonb END;
  v_changed text[] := ARRAY[]::text[];
  v_k text;
  v_summary jsonb := '{}'::jsonb;
BEGIN
  v_record_id := COALESCE(
    CASE WHEN TG_OP = 'DELETE' THEN (v_old->>'id') ELSE (v_new->>'id') END,
    CASE WHEN TG_OP = 'DELETE' THEN (v_old->>'user_id') ELSE (v_new->>'user_id') END
  );

  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(array_agg(k ORDER BY k), ARRAY[]::text[])
    INTO v_changed
    FROM jsonb_object_keys(v_new) AS k
    WHERE (v_new -> k) IS DISTINCT FROM (v_old -> k)
      AND k NOT IN ('updated_at');
  END IF;

  FOR v_k IN SELECT unnest(ARRAY['status', 'role', 'is_active', 'amount', 'total_amount', 'commission_amount', 'quantity_delta', 'product_id', 'closing_date', 'method'])
  LOOP
    IF (v_new ? v_k) THEN
      v_summary := v_summary || jsonb_build_object(v_k, v_new -> v_k);
    ELSIF (v_old ? v_k) THEN
      v_summary := v_summary || jsonb_build_object(v_k, v_old -> v_k);
    END IF;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    TG_OP,
    TG_TABLE_NAME,
    v_record_id,
    jsonb_build_object(
      'op', TG_OP,
      'table', TG_TABLE_NAME,
      'actor_role', COALESCE(public.current_user_role_text(), 'system'),
      'aal', COALESCE(auth.jwt() ->> 'aal', 'none'),
      'changed_fields', to_jsonb(v_changed),
      'summary', v_summary,
      'at', now()
    )
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Logs de auditoria são estritamente imutáveis.';
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. VINCULAÇÃO INTELIGENTE DE TRIGGERS (EVITA DUPLICAR TRIGGERS LEGADOS)
-- -----------------------------------------------------------------------------
-- Triggers de guarda e sincronia (garante assinatura exata)
DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_role_escalation();

DROP TRIGGER IF EXISTS trg_guard_professional_details_mutation ON public.professional_details;
CREATE TRIGGER trg_guard_professional_details_mutation
  BEFORE INSERT OR UPDATE ON public.professional_details
  FOR EACH ROW EXECUTE FUNCTION public.guard_professional_details_mutation();

DROP TRIGGER IF EXISTS trg_guard_salon_settings_mutation ON public.salon_settings;
CREATE TRIGGER trg_guard_salon_settings_mutation
  BEFORE INSERT OR UPDATE ON public.salon_settings
  FOR EACH ROW EXECUTE FUNCTION public.guard_salon_settings_mutation();

DROP TRIGGER IF EXISTS trg_guard_working_hours_mutation ON public.working_hours;
CREATE TRIGGER trg_guard_working_hours_mutation
  BEFORE INSERT OR UPDATE ON public.working_hours
  FOR EACH ROW EXECUTE FUNCTION public.guard_working_hours_mutation();

DROP TRIGGER IF EXISTS trg_guard_blocked_times_mutation ON public.blocked_times;
CREATE TRIGGER trg_guard_blocked_times_mutation
  BEFORE INSERT OR UPDATE ON public.blocked_times
  FOR EACH ROW EXECUTE FUNCTION public.guard_blocked_times_mutation();

DROP TRIGGER IF EXISTS trg_guard_appointment_mutation ON public.appointments;
CREATE TRIGGER trg_guard_appointment_mutation
  BEFORE INSERT OR UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.guard_appointment_mutation();

DROP TRIGGER IF EXISTS trg_guard_appointment_service_price ON public.appointment_services;
CREATE TRIGGER trg_guard_appointment_service_price
  BEFORE INSERT OR UPDATE OR DELETE ON public.appointment_services
  FOR EACH ROW EXECUTE FUNCTION public.guard_appointment_service_price();

DROP TRIGGER IF EXISTS trg_sync_appointment_total ON public.appointment_services;
CREATE TRIGGER trg_sync_appointment_total
  AFTER INSERT OR UPDATE OR DELETE ON public.appointment_services
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_appointment_total();

DROP TRIGGER IF EXISTS trg_guard_conversation_mutation ON public.conversations;
CREATE TRIGGER trg_guard_conversation_mutation
  BEFORE INSERT OR UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_mutation();

DROP TRIGGER IF EXISTS trg_touch_conversation_on_message ON public.messages;
CREATE TRIGGER trg_touch_conversation_on_message
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_touch_conversation_on_message();

DROP TRIGGER IF EXISTS trg_guard_message_update ON public.messages;
CREATE TRIGGER trg_guard_message_update
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_message_update();

DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.notifications;
CREATE TRIGGER trg_guard_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_notification_update();

DROP TRIGGER IF EXISTS trg_guard_product_mutation ON public.products;
CREATE TRIGGER trg_guard_product_mutation
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_product_mutation();

DROP TRIGGER IF EXISTS trg_log_direct_product_stock_adjustment ON public.products;
CREATE TRIGGER trg_log_direct_product_stock_adjustment
  AFTER UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.log_direct_product_stock_adjustment();

DROP TRIGGER IF EXISTS trg_apply_inventory_movement_atomic ON public.inventory_movements;
CREATE TRIGGER trg_apply_inventory_movement_atomic
  BEFORE INSERT ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.apply_inventory_movement_atomic();

DROP TRIGGER IF EXISTS trg_prevent_inventory_movement_mutation ON public.inventory_movements;
CREATE TRIGGER trg_prevent_inventory_movement_mutation
  BEFORE UPDATE OR DELETE ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_inventory_movement_mutation();

DROP TRIGGER IF EXISTS trg_guard_cash_closing_mutation ON public.cash_register_closings;
CREATE TRIGGER trg_guard_cash_closing_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.cash_register_closings
  FOR EACH ROW EXECUTE FUNCTION public.guard_cash_closing_mutation();

DROP TRIGGER IF EXISTS trg_guard_payment_mutation ON public.payments;
CREATE TRIGGER trg_guard_payment_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_mutation();

DROP TRIGGER IF EXISTS trg_guard_commission_mutation ON public.commissions;
CREATE TRIGGER trg_guard_commission_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.commissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_commission_mutation();

DROP TRIGGER IF EXISTS trg_guard_expense_mutation ON public.expenses;
CREATE TRIGGER trg_guard_expense_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.guard_expense_mutation();

DROP TRIGGER IF EXISTS trg_prevent_audit_log_tampering ON public.audit_logs;
CREATE TRIGGER trg_prevent_audit_log_tampering
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_tampering();

-- Triggers updated_at e audit_logs: cria apenas se a tabela ainda não tiver trigger equivalente ativo
DO $$
DECLARE
  v_upd record;
  v_aud record;
BEGIN
  FOR v_upd IN
    SELECT * FROM (VALUES
      ('services', 'trg_updated_at_services'),
      ('products', 'trg_updated_at_products'),
      ('appointments', 'trg_updated_at_appointments'),
      ('professional_details', 'trg_updated_at_professional_details'),
      ('cash_register_closings', 'trg_updated_at_cash_closings')
    ) AS u(tbl_name, trg_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger tg
      JOIN pg_class c ON c.oid = tg.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_proc p ON p.oid = tg.tgfoid
      WHERE n.nspname = 'public'
        AND c.relname = v_upd.tbl_name
        AND NOT tg.tgisinternal
        AND tg.tgenabled <> 'D'
        AND p.proname = 'trg_set_updated_at'
    ) THEN
      EXECUTE format(
        'DROP TRIGGER IF EXISTS %I ON public.%I; CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();',
        v_upd.trg_name, v_upd.tbl_name, v_upd.trg_name, v_upd.tbl_name
      );
    END IF;
  END LOOP;

  FOR v_aud IN
    SELECT * FROM (VALUES
      ('profiles', 'trg_audit_profiles', 'AFTER UPDATE'),
      ('appointments', 'trg_audit_appointments', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('appointment_services', 'trg_audit_appointment_services', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('services', 'trg_audit_services', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('products', 'trg_audit_products', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('inventory_movements', 'trg_audit_inventory_movements', 'AFTER INSERT OR DELETE'),
      ('payments', 'trg_audit_payments', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('commissions', 'trg_audit_commissions', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('expenses', 'trg_audit_expenses', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('salon_settings', 'trg_audit_salon_settings', 'AFTER UPDATE'),
      ('professional_details', 'trg_audit_professional_details', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('working_hours', 'trg_audit_working_hours', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('blocked_times', 'trg_audit_blocked_times', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('service_categories', 'trg_audit_service_categories', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('product_categories', 'trg_audit_product_categories', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('social_links', 'trg_audit_social_links', 'AFTER INSERT OR UPDATE OR DELETE'),
      ('cash_register_closings', 'trg_audit_cash_closings', 'AFTER INSERT OR UPDATE OR DELETE')
    ) AS a(tbl_name, trg_name, ev_clause)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger tg
      JOIN pg_class c ON c.oid = tg.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_proc p ON p.oid = tg.tgfoid
      WHERE n.nspname = 'public'
        AND c.relname = v_aud.tbl_name
        AND NOT tg.tgisinternal
        AND tg.tgenabled <> 'D'
        AND p.proname = 'trg_write_audit_log'
    ) THEN
      EXECUTE format(
        'DROP TRIGGER IF EXISTS %I ON public.%I; CREATE TRIGGER %I %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();',
        v_aud.trg_name, v_aud.tbl_name, v_aud.trg_name, v_aud.ev_clause, v_aud.tbl_name
      );
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 8. CONSTRAINTS CHECK COMPLEMENTARES (SOMENTE AUSENTES, NOT VALID)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.working_hours'::regclass AND conname = 'chk_working_hours_weekday') THEN
    ALTER TABLE public.working_hours ADD CONSTRAINT chk_working_hours_weekday
      CHECK (weekday BETWEEN 0 AND 6) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.working_hours'::regclass AND conname = 'chk_working_hours_window') THEN
    ALTER TABLE public.working_hours ADD CONSTRAINT chk_working_hours_window
      CHECK (is_day_off = true OR end_time > start_time) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.blocked_times'::regclass AND conname = 'chk_blocked_times_window') THEN
    ALTER TABLE public.blocked_times ADD CONSTRAINT chk_blocked_times_window
      CHECK (ends_at > starts_at) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.professional_details'::regclass AND conname = 'chk_pro_details_commission_range') THEN
    ALTER TABLE public.professional_details ADD CONSTRAINT chk_pro_details_commission_range
      CHECK (commission_rate >= 0 AND commission_rate <= 100) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.inventory_movements'::regclass AND conname = 'chk_inventory_movements_nonzero') THEN
    ALTER TABLE public.inventory_movements ADD CONSTRAINT chk_inventory_movements_nonzero
      CHECK (quantity_delta <> 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.payments'::regclass AND conname = 'chk_payments_amount_pos') THEN
    ALTER TABLE public.payments ADD CONSTRAINT chk_payments_amount_pos
      CHECK (amount > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.commissions'::regclass AND conname = 'chk_commissions_nonneg') THEN
    ALTER TABLE public.commissions ADD CONSTRAINT chk_commissions_nonneg
      CHECK (base_amount >= 0 AND rate >= 0 AND rate <= 100 AND commission_amount >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.commissions'::regclass AND conname = 'chk_commissions_status') THEN
    ALTER TABLE public.commissions ADD CONSTRAINT chk_commissions_status
      CHECK (status IN ('pending', 'approved', 'paid', 'cancelled')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.expenses'::regclass AND conname = 'chk_expenses_amount_pos') THEN
    ALTER TABLE public.expenses ADD CONSTRAINT chk_expenses_amount_pos
      CHECK (amount > 0) NOT VALID;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 9. ÍNDICES SOMENTE QUANDO NÃO EXISTIR COBERTURA EQUIVALENTE
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_item record;
  v_exists boolean;
BEGIN
  FOR v_item IN
    SELECT * FROM (VALUES
      ('profiles', 'idx_p2_profiles_role_active', ARRAY['role', 'is_active'], 'CREATE INDEX idx_p2_profiles_role_active ON public.profiles (role, is_active)'),
      ('appointments', 'idx_p2_appointments_pro_window', ARRAY['professional_id', 'starts_at', 'ends_at'], 'CREATE INDEX idx_p2_appointments_pro_window ON public.appointments (professional_id, starts_at, ends_at) WHERE status::text NOT IN (''cancelled'', ''no_show'')'),
      ('appointments', 'idx_p2_appointments_customer_starts', ARRAY['customer_id', 'starts_at'], 'CREATE INDEX idx_p2_appointments_customer_starts ON public.appointments (customer_id, starts_at DESC)'),
      ('appointments', 'idx_p2_appointments_starts_desc', ARRAY['starts_at'], 'CREATE INDEX idx_p2_appointments_starts_desc ON public.appointments (starts_at DESC)'),
      ('appointment_services', 'idx_p2_appt_services_appt', ARRAY['appointment_id', 'created_at'], 'CREATE INDEX idx_p2_appt_services_appt ON public.appointment_services (appointment_id, created_at ASC)'),
      ('working_hours', 'idx_p2_working_hours_pro_day', ARRAY['professional_id', 'weekday'], 'CREATE INDEX idx_p2_working_hours_pro_day ON public.working_hours (professional_id, weekday)'),
      ('blocked_times', 'idx_p2_blocked_times_pro_window', ARRAY['professional_id', 'starts_at', 'ends_at'], 'CREATE INDEX idx_p2_blocked_times_pro_window ON public.blocked_times (professional_id, starts_at, ends_at)'),
      ('conversations', 'idx_p2_conversations_customer', ARRAY['customer_id', 'last_message_at'], 'CREATE INDEX idx_p2_conversations_customer ON public.conversations (customer_id, last_message_at DESC)'),
      ('conversations', 'idx_p2_conversations_pro', ARRAY['professional_id', 'last_message_at'], 'CREATE INDEX idx_p2_conversations_pro ON public.conversations (professional_id, last_message_at DESC)'),
      ('messages', 'idx_p2_messages_conv_created', ARRAY['conversation_id', 'created_at'], 'CREATE INDEX idx_p2_messages_conv_created ON public.messages (conversation_id, created_at ASC)'),
      ('services', 'idx_p2_services_cat_active', ARRAY['category_id', 'is_active'], 'CREATE INDEX idx_p2_services_cat_active ON public.services (category_id, is_active, name)'),
      ('products', 'idx_p2_products_cat_active', ARRAY['category_id', 'is_active'], 'CREATE INDEX idx_p2_products_cat_active ON public.products (category_id, is_active, name)'),
      ('inventory_movements', 'idx_p2_inv_mov_prod_created', ARRAY['product_id', 'created_at'], 'CREATE INDEX idx_p2_inv_mov_prod_created ON public.inventory_movements (product_id, created_at DESC)'),
      ('payments', 'idx_p2_payments_appointment', ARRAY['appointment_id'], 'CREATE INDEX idx_p2_payments_appointment ON public.payments (appointment_id)'),
      ('payments', 'idx_p2_payments_status_paid', ARRAY['status', 'paid_at'], 'CREATE INDEX idx_p2_payments_status_paid ON public.payments (status, paid_at DESC)'),
      ('commissions', 'idx_p2_commissions_pro_created', ARRAY['professional_id', 'created_at'], 'CREATE INDEX idx_p2_commissions_pro_created ON public.commissions (professional_id, created_at DESC)'),
      ('commissions', 'idx_p2_commissions_appointment', ARRAY['appointment_id'], 'CREATE INDEX idx_p2_commissions_appointment ON public.commissions (appointment_id)'),
      ('expenses', 'idx_p2_expenses_incurred_on', ARRAY['incurred_on'], 'CREATE INDEX idx_p2_expenses_incurred_on ON public.expenses (incurred_on DESC)'),
      ('notifications', 'idx_p2_notifications_user_unread', ARRAY['user_id', 'created_at'], 'CREATE INDEX idx_p2_notifications_user_unread ON public.notifications (user_id, created_at DESC) WHERE read_at IS NULL'),
      ('audit_logs', 'idx_p2_audit_logs_table_rec', ARRAY['table_name', 'record_id', 'created_at'], 'CREATE INDEX idx_p2_audit_logs_table_rec ON public.audit_logs (table_name, record_id, created_at DESC)'),
      ('audit_logs', 'idx_p2_audit_logs_actor_created', ARRAY['actor_id', 'created_at'], 'CREATE INDEX idx_p2_audit_logs_actor_created ON public.audit_logs (actor_id, created_at DESC)'),
      ('cash_register_closings', 'idx_p2_cash_closings_status_date', ARRAY['status', 'closing_date'], 'CREATE INDEX idx_p2_cash_closings_status_date ON public.cash_register_closings (status, closing_date DESC)')
    ) AS t(tbl_name, idx_name, cols, ddl)
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM pg_index ix
      JOIN pg_class c ON c.oid = ix.indrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_item.tbl_name
        AND ix.indisvalid = true
        AND (
          SELECT array_agg(a.attname::text ORDER BY u.ord)
          FROM unnest(ix.indkey::int2[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = u.attnum
          WHERE u.ord <= array_length(v_item.cols, 1)
        ) = v_item.cols
    ) INTO v_exists;

    IF NOT v_exists AND to_regclass('public.' || v_item.idx_name) IS NULL THEN
      EXECUTE v_item.ddl;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 10. PÓS-VERIFICAÇÃO AUTOMÁTICA UNIFICADA (FAIL-CLOSED NA TRANSAÇÃO)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_no_rls text[];
  v_anon_privs text[];
  v_missing_anon text[];
  v_missing_trgs text[];
  v_bad_funcs text[];
BEGIN
  SELECT array_agg(t ORDER BY t) INTO v_no_rls
  FROM unnest(ARRAY[
    'profiles','professional_details','service_categories','services','professional_services',
    'working_hours','blocked_times','appointments','appointment_services','conversations',
    'messages','product_categories','products','inventory_movements','payments',
    'commissions','expenses','notifications','salon_settings','social_links','audit_logs',
    'mini_stores','mini_store_categories','mini_store_products','vitrine_banners',
    'cash_register_closings'
  ]) AS t
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_tables pt
    WHERE pt.schemaname = 'public' AND pt.tablename = t AND pt.rowsecurity = true
  );

  IF v_no_rls IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação falhou — RLS desativado em: %', array_to_string(v_no_rls, ', ');
  END IF;

  SELECT array_agg(t ORDER BY t) INTO v_anon_privs
  FROM unnest(ARRAY[
    'profiles','blocked_times','appointments','appointment_services','conversations',
    'messages','inventory_movements','payments','commissions','expenses','notifications',
    'audit_logs','cash_register_closings'
  ]) AS t
  WHERE has_table_privilege('anon', 'public.' || t, 'SELECT')
     OR has_table_privilege('anon', 'public.' || t, 'INSERT')
     OR has_table_privilege('anon', 'public.' || t, 'UPDATE')
     OR has_table_privilege('anon', 'public.' || t, 'DELETE');

  IF v_anon_privs IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação falhou — anon possui privilégios em tabelas privadas: %', array_to_string(v_anon_privs, ', ');
  END IF;

  SELECT array_agg(t ORDER BY t) INTO v_missing_anon
  FROM unnest(ARRAY[
    'service_categories','services','professional_services','working_hours',
    'product_categories','products','social_links','salon_settings',
    'mini_stores','mini_store_categories','mini_store_products','vitrine_banners'
  ]) AS t
  WHERE NOT has_table_privilege('anon', 'public.' || t, 'SELECT');

  IF v_missing_anon IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação falhou — anon sem SELECT nas tabelas públicas: %', array_to_string(v_missing_anon, ', ');
  END IF;

  IF NOT (
    has_column_privilege('anon', 'public.professional_details', 'user_id', 'SELECT')
    AND has_column_privilege('anon', 'public.professional_details', 'bio', 'SELECT')
    AND has_column_privilege('anon', 'public.professional_details', 'specialties', 'SELECT')
    AND has_column_privilege('anon', 'public.professional_details', 'color_hex', 'SELECT')
    AND has_column_privilege('anon', 'public.professional_details', 'accepts_online_booking', 'SELECT')
    AND has_column_privilege('anon', 'public.professional_details', 'created_at', 'SELECT')
    AND has_column_privilege('anon', 'public.professional_details', 'updated_at', 'SELECT')
    AND has_column_privilege('authenticated', 'public.professional_details', 'user_id', 'SELECT')
  ) THEN
    RAISE EXCEPTION 'Pós-verificação falhou — colunas públicas de professional_details sem GRANT SELECT adequado.';
  END IF;

  IF has_column_privilege('anon', 'public.professional_details', 'commission_rate', 'SELECT')
     OR has_column_privilege('authenticated', 'public.professional_details', 'commission_rate', 'SELECT') THEN
    RAISE EXCEPTION 'Pós-verificação falhou — professional_details.commission_rate exposta via GRANT.';
  END IF;

  IF has_table_privilege('authenticated', 'public.profiles', 'INSERT') THEN
    RAISE EXCEPTION 'Pós-verificação falhou — authenticated ainda possui INSERT direto em profiles.';
  END IF;

  IF has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'DELETE') THEN
    RAISE EXCEPTION 'Pós-verificação falhou — audit_logs perdeu imutabilidade.';
  END IF;

  IF has_table_privilege('authenticated', 'public.inventory_movements', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.inventory_movements', 'DELETE') THEN
    RAISE EXCEPTION 'Pós-verificação falhou — inventory_movements permite UPDATE/DELETE.';
  END IF;

  IF has_table_privilege('authenticated', 'public.cash_register_closings', 'INSERT')
     OR has_table_privilege('authenticated', 'public.cash_register_closings', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.cash_register_closings', 'DELETE') THEN
    RAISE EXCEPTION 'Pós-verificação falhou — cash_register_closings permite escrita direta fora das RPCs.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets b WHERE b.id = 'private-documents' AND b.public = false
  ) THEN
    RAISE EXCEPTION 'Pós-verificação falhou — bucket privado private-documents ausente ou marcado como público.';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_policies p
    WHERE p.schemaname = 'storage'
      AND p.tablename = 'objects'
      AND p.policyname IN (
        'private_docs_select_owner_or_admin',
        'private_docs_insert_owner_or_admin',
        'private_docs_update_admin',
        'private_docs_delete_owner_or_admin'
      )
  ) < 4 THEN
    RAISE EXCEPTION 'Pós-verificação falhou — políticas RLS do bucket private-documents ausentes em storage.objects.';
  END IF;

  SELECT array_agg(tname ORDER BY tname) INTO v_missing_trgs
  FROM unnest(ARRAY[
    'trg_prevent_profile_role_escalation',
    'trg_guard_professional_details_mutation',
    'trg_guard_salon_settings_mutation',
    'trg_guard_working_hours_mutation',
    'trg_guard_blocked_times_mutation',
    'trg_guard_appointment_mutation',
    'trg_guard_appointment_service_price',
    'trg_sync_appointment_total',
    'trg_guard_conversation_mutation',
    'trg_touch_conversation_on_message',
    'trg_guard_message_update',
    'trg_guard_notification_update',
    'trg_guard_product_mutation',
    'trg_log_direct_product_stock_adjustment',
    'trg_apply_inventory_movement_atomic',
    'trg_prevent_inventory_movement_mutation',
    'trg_guard_cash_closing_mutation',
    'trg_guard_payment_mutation',
    'trg_guard_commission_mutation',
    'trg_guard_expense_mutation',
    'trg_prevent_audit_log_tampering'
  ]) AS tname
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_trigger tg
    JOIN pg_class c ON c.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND tg.tgname = tname
      AND NOT tg.tgisinternal
      AND tg.tgenabled <> 'D'
  );

  IF v_missing_trgs IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação falhou — triggers obrigatórios ausentes ou desativados: %', array_to_string(v_missing_trgs, ', ');
  END IF;

  SELECT array_agg(f ORDER BY f) INTO v_bad_funcs
  FROM unnest(ARRAY[
    'is_active_user','current_user_role_text','mfa_satisfied_if_enrolled',
    'is_admin','is_admin_or_manager','is_staff','get_professional_commission_rate',
    'prevent_profile_role_escalation','request_account_anonymization',
    'create_secure_appointment','adjust_product_stock',
    'register_appointment_payment_and_commission','is_cash_date_closed',
    'close_cash_register','reopen_cash_register'
  ]) AS f
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = f
      AND p.prosecdef = true
      AND EXISTS (
        SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
        WHERE cfg LIKE 'search_path=%'
      )
  );

  IF v_bad_funcs IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação falhou — funções SECURITY DEFINER sem search_path travado: %', array_to_string(v_bad_funcs, ', ');
  END IF;
END $$;

COMMIT;
