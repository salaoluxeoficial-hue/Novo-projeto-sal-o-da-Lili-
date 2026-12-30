-- =============================================================================
-- BELEZA & ESTILO — ENDURECIMENTO DE SEGURANÇA FASE 1 (POSTGRES / RLS / MFA)
-- =============================================================================
-- ORDEM DE EXECUÇÃO OBRIGATÓRIA:
--   1º) Execute ESTE arquivo: supabase/security_hardening_p1.sql
--   2º) Execute em seguida:    supabase/db_evolution_p2.sql
--
-- Objetivos desta Fase 1:
--   1. Verificar previamente a existência das 25 tabelas reais (21 do salão +
--      4 do módulo Lojinhas), sem DROP TABLE, TRUNCATE ou DELETE FROM.
--   2. Exigir AAL2 no servidor (PostgreSQL/RLS) para operações privilegiadas
--      (admin, manager, professional e titular com MFA ativo) quando houver
--      fator verificado em auth.mfa_factors, preservando leitura do próprio
--      perfil em AAL1 para desafio MFA e compatibilidade com contas sem MFA.
--   3. Eliminar TODAS as políticas antigas/permissivas conflitantes nas 21 tabelas
--      do salão (evitando ampliação indevida via combinação OR no PostgreSQL) e
--      recriar a malha RLS completa, granular e com privilégio mínimo para os
--      4 papéis reais (admin, manager, professional, client).
--   4. Preservar integralmente as 4 tabelas do módulo Lojinhas (mini_stores,
--      mini_store_categories, mini_store_products, vitrine_banners), limpando
--      apenas eventuais políticas SELECT legadas combinadas com anon que chamem
--      is_admin()/current_role().
--   5. Garantir compatibilidade 100% com Supabase Free Tier (sem depender de
--      HIBP pago do Supabase Auth; o app usa HIBP k-anonymity no cliente e
--      Cloudflare Turnstile opcional e gratuito via captchaToken).
--   6. Provisionar bucket privado 'private-documents' com proteção AAL2/path e
--      bloquear escrita direta em audit_logs.
--
-- Reversão segura: supabase/ROLLBACK_security_hardening_p1.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. PRÉ-VERIFICAÇÃO DE INTEGRIDADE ESTRUTURAL (21 TABELAS + 4 LOJINHAS)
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
    RAISE EXCEPTION 'Pré-verificação P1 falhou — tabelas ausentes no schema public: %', array_to_string(v_missing, ', ');
  END IF;

  IF to_regclass('auth.mfa_factors') IS NULL THEN
    RAISE EXCEPTION 'Pré-verificação P1 falhou — tabela auth.mfa_factors não encontrada.';
  END IF;

  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Pré-verificação P1 falhou — tabelas storage.buckets/storage.objects não encontradas.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 1. FUNÇÕES DE SEGURANÇA, CONTA ATIVA E EXIGÊNCIA DE MFA (AAL2) NO SERVIDOR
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

-- Atualiza as funções usadas nas 21 tabelas, nas 4 tabelas de Lojinhas e no Storage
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

-- Se existir função legada public.current_role(), restringe para não expor papel a anon e trava search_path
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

-- -----------------------------------------------------------------------------
-- 2. HABILITA RLS NAS 25 TABELAS E APLICA PRIVILÉGIOS MÍNIMOS (LEAST PRIVILEGE)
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
ALTER TABLE public.mini_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mini_store_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mini_store_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vitrine_banners ENABLE ROW LEVEL SECURITY;

-- 2.1 Mantém as 12 tabelas estritamente privadas bloqueadas para PUBLIC e anon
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

-- 2.2 Mantém as 8 tabelas públicas de catálogo/vitrine sem escrita para anon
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

-- 2.3 professional_details: libera apenas colunas públicas (sem commission_rate)
REVOKE ALL ON TABLE public.professional_details FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, bio, specialties, color_hex, accepts_online_booking, created_at, updated_at)
  ON TABLE public.professional_details TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.professional_details TO authenticated;

-- 2.4 Privilégios mínimos para authenticated nas demais tabelas do salão
-- profiles: sem INSERT direto (criação exclusivamente via trigger de auth.users)
GRANT SELECT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

-- audit_logs: estritamente leitura para admin autenticado (escrita apenas por triggers SECURITY DEFINER)
GRANT SELECT ON TABLE public.audit_logs TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.audit_logs FROM anon, authenticated;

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
  public.inventory_movements,
  public.payments,
  public.commissions,
  public.expenses,
  public.notifications,
  public.salon_settings,
  public.social_links
TO authenticated;

-- 2.5 Preserva privilégios mínimos das 4 tabelas de Lojinhas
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
-- 3. LIMPEZA DE POLÍTICAS ANTIGAS/PERMISSIVAS E RECRIAÇÃO CANÔNICA (21 TABELAS)
-- -----------------------------------------------------------------------------
-- Remove TODAS as políticas existentes nas 21 tabelas do salão para evitar que
-- políticas legadas/permissivas ampliem acesso via operador lógico OR.
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles',
        'professional_details',
        'service_categories',
        'services',
        'professional_services',
        'working_hours',
        'blocked_times',
        'appointments',
        'appointment_services',
        'conversations',
        'messages',
        'product_categories',
        'products',
        'inventory_movements',
        'payments',
        'commissions',
        'expenses',
        'notifications',
        'salon_settings',
        'social_links',
        'audit_logs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 3.1 profiles (próprio perfil legível em AAL1 para fluxo de login/MFA; demais acessos exigem ativo + AAL2)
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
          SELECT 1
          FROM public.appointments a
          WHERE a.customer_id = profiles.id
            AND a.professional_id = auth.uid()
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

-- Defesa em profundidade no servidor: impede escalada de role/is_active ou mutação de id/created_at antes mesmo da P2
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Identificador e data de criação do perfil são imutáveis.';
  END IF;

  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active)
     AND NOT (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin'))
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem alterar função ou status da conta.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- 3.2 professional_details (sem commission_rate via GRANT por coluna)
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
    OR (
      public.current_user_role_text() = 'professional'
      AND user_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND user_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY pro_details_delete_admin ON public.professional_details
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 3.3 service_categories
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

-- 3.4 services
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

-- 3.5 professional_services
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

-- 3.6 working_hours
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
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY working_hours_update ON public.working_hours
  FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY working_hours_delete ON public.working_hours
  FOR DELETE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

-- 3.7 blocked_times
CREATE POLICY blocked_times_select ON public.blocked_times
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY blocked_times_insert ON public.blocked_times
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY blocked_times_update ON public.blocked_times
  FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY blocked_times_delete ON public.blocked_times
  FOR DELETE TO authenticated
  USING (
    public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

-- 3.8 appointments
CREATE POLICY appointments_select ON public.appointments
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
    OR public.is_admin_or_manager()
  );

CREATE POLICY appointments_insert ON public.appointments
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      customer_id = auth.uid()
      AND public.is_active_user()
      AND public.mfa_satisfied_if_enrolled()
      AND status::text = 'pending'
    )
    OR public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
  );

CREATE POLICY appointments_update ON public.appointments
  FOR UPDATE TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (
      public.current_user_role_text() = 'professional'
      AND professional_id = auth.uid()
      AND public.mfa_satisfied_if_enrolled()
    )
    OR public.is_admin_or_manager()
  );

CREATE POLICY appointments_delete ON public.appointments
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- 3.9 appointment_services
CREATE POLICY appointment_services_select ON public.appointment_services
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1
      FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND (
          (a.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (
            a.professional_id = auth.uid()
            AND public.current_user_role_text() = 'professional'
            AND public.mfa_satisfied_if_enrolled()
          )
        )
    )
  );

CREATE POLICY appointment_services_insert ON public.appointment_services
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1
      FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND (
          (
            a.customer_id = auth.uid()
            AND public.is_active_user()
            AND public.mfa_satisfied_if_enrolled()
            AND a.status::text = 'pending'
          )
          OR (
            a.professional_id = auth.uid()
            AND public.current_user_role_text() = 'professional'
            AND public.mfa_satisfied_if_enrolled()
            AND a.status::text NOT IN ('completed', 'cancelled', 'no_show')
          )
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

-- 3.10 conversations
CREATE POLICY conversations_select ON public.conversations
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (
      professional_id = auth.uid()
      AND public.current_user_role_text() = 'professional'
      AND public.mfa_satisfied_if_enrolled()
    )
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
    OR (
      professional_id = auth.uid()
      AND public.current_user_role_text() = 'professional'
      AND public.mfa_satisfied_if_enrolled()
    )
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    (customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
    OR (
      professional_id = auth.uid()
      AND public.current_user_role_text() = 'professional'
      AND public.mfa_satisfied_if_enrolled()
    )
    OR public.is_admin_or_manager()
  );

CREATE POLICY conversations_delete ON public.conversations
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- 3.11 messages
CREATE POLICY messages_select ON public.messages
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          (c.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (
            c.professional_id = auth.uid()
            AND public.current_user_role_text() = 'professional'
            AND public.mfa_satisfied_if_enrolled()
          )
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
      SELECT 1
      FROM public.conversations c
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
      SELECT 1
      FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          (c.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (
            c.professional_id = auth.uid()
            AND public.current_user_role_text() = 'professional'
            AND public.mfa_satisfied_if_enrolled()
          )
        )
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          (c.customer_id = auth.uid() AND public.is_active_user() AND public.mfa_satisfied_if_enrolled())
          OR (
            c.professional_id = auth.uid()
            AND public.current_user_role_text() = 'professional'
            AND public.mfa_satisfied_if_enrolled()
          )
        )
    )
  );

CREATE POLICY messages_delete ON public.messages
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- 3.12 product_categories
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

-- 3.13 products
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

-- 3.14 inventory_movements
CREATE POLICY inventory_movements_select_mgr ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (public.is_admin_or_manager());

CREATE POLICY inventory_movements_insert_mgr ON public.inventory_movements
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

-- 3.15 payments
CREATE POLICY payments_select ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1
      FROM public.appointments a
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

-- 3.16 commissions
CREATE POLICY commissions_select ON public.commissions
  FOR SELECT TO authenticated
  USING (
    (
      professional_id = auth.uid()
      AND public.current_user_role_text() = 'professional'
      AND public.mfa_satisfied_if_enrolled()
    )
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

-- 3.17 expenses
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

-- 3.18 notifications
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

-- 3.19 salon_settings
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

-- 3.20 social_links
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

-- 3.21 audit_logs (leitura somente admin + AAL2; inserção exclusiva por triggers SECURITY DEFINER)
CREATE POLICY audit_logs_read_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 3.22 Garante separação anon vs authenticated nas 4 tabelas do módulo Lojinhas
-- (evita erro 401 caso políticas SELECT combinadas antigas ainda existam no banco;
-- escrita permanece EXCLUSIVA de public.is_admin() com manager bloqueado).
DROP POLICY IF EXISTS mini_stores_select ON public.mini_stores;
DROP POLICY IF EXISTS mini_stores_select_anon ON public.mini_stores;
DROP POLICY IF EXISTS mini_stores_select_authenticated ON public.mini_stores;
CREATE POLICY mini_stores_select_anon ON public.mini_stores
  FOR SELECT TO anon
  USING (is_active = true);
CREATE POLICY mini_stores_select_authenticated ON public.mini_stores
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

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

DROP POLICY IF EXISTS vitrine_banners_select ON public.vitrine_banners;
DROP POLICY IF EXISTS vitrine_banners_select_anon ON public.vitrine_banners;
DROP POLICY IF EXISTS vitrine_banners_select_authenticated ON public.vitrine_banners;
CREATE POLICY vitrine_banners_select_anon ON public.vitrine_banners
  FOR SELECT TO anon
  USING (is_active = true);
CREATE POLICY vitrine_banners_select_authenticated ON public.vitrine_banners
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. BUCKET PRIVADO PARA DOCUMENTOS/COMPROVANTES SENSÍVEIS (NÃO PÚBLICO + AAL2)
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
-- 5. PÓS-VERIFICAÇÃO AUTOMÁTICA DE SEGURANÇA (FAIL-CLOSED NA TRANSAÇÃO)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_no_rls text[];
  v_anon_privs text[];
  v_bad_funcs text[];
BEGIN
  SELECT array_agg(t ORDER BY t) INTO v_no_rls
  FROM unnest(ARRAY[
    'profiles','professional_details','service_categories','services','professional_services',
    'working_hours','blocked_times','appointments','appointment_services','conversations',
    'messages','product_categories','products','inventory_movements','payments',
    'commissions','expenses','notifications','salon_settings','social_links','audit_logs',
    'mini_stores','mini_store_categories','mini_store_products','vitrine_banners'
  ]) AS t
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_tables pt
    WHERE pt.schemaname = 'public' AND pt.tablename = t AND pt.rowsecurity = true
  );

  IF v_no_rls IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação P1 falhou — RLS desativado em: %', array_to_string(v_no_rls, ', ');
  END IF;

  SELECT array_agg(t ORDER BY t) INTO v_anon_privs
  FROM unnest(ARRAY[
    'profiles','blocked_times','appointments','appointment_services','conversations',
    'messages','inventory_movements','payments','commissions','expenses','notifications','audit_logs'
  ]) AS t
  WHERE has_table_privilege('anon', 'public.' || t, 'SELECT')
     OR has_table_privilege('anon', 'public.' || t, 'INSERT')
     OR has_table_privilege('anon', 'public.' || t, 'UPDATE')
     OR has_table_privilege('anon', 'public.' || t, 'DELETE');

  IF v_anon_privs IS NOT NULL THEN
    RAISE EXCEPTION 'Pós-verificação P1 falhou — anon ainda possui privilégios em tabelas privadas: %', array_to_string(v_anon_privs, ', ');
  END IF;

  IF has_column_privilege('anon', 'public.professional_details', 'commission_rate', 'SELECT')
     OR has_column_privilege('authenticated', 'public.professional_details', 'commission_rate', 'SELECT') THEN
    RAISE EXCEPTION 'Pós-verificação P1 falhou — professional_details.commission_rate exposta via GRANT.';
  END IF;

  IF has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.audit_logs', 'DELETE') THEN
    RAISE EXCEPTION 'Pós-verificação P1 falhou — authenticated ainda possui escrita direta em audit_logs.';
  END IF;

  IF has_table_privilege('authenticated', 'public.profiles', 'INSERT') THEN
    RAISE EXCEPTION 'Pós-verificação P1 falhou — authenticated ainda possui INSERT direto em profiles.';
  END IF;

  SELECT array_agg(f ORDER BY f) INTO v_bad_funcs
  FROM unnest(ARRAY[
    'is_active_user','current_user_role_text','mfa_satisfied_if_enrolled',
    'is_admin','is_admin_or_manager','is_staff','get_professional_commission_rate',
    'prevent_profile_role_escalation'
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
    RAISE EXCEPTION 'Pós-verificação P1 falhou — funções SECURITY DEFINER sem search_path travado: %', array_to_string(v_bad_funcs, ', ');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger tg
    JOIN pg_class c ON c.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'profiles'
      AND tg.tgname = 'trg_prevent_profile_role_escalation'
      AND NOT tg.tgisinternal
      AND tg.tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Pós-verificação P1 falhou — trigger trg_prevent_profile_role_escalation ausente ou desativado em public.profiles.';
  END IF;
END $$;

COMMIT;
