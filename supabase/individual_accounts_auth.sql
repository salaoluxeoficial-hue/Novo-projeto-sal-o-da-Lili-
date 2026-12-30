-- =============================================================================
-- BELEZA & ESTILO — CONTAS INDIVIDUAIS (ADM, PROFISSIONAL E CLIENTE)
-- MIGRAÇÃO INCREMENTAL E REVERSÍVEL (SEM DROP / TRUNCATE / DELETE DE DADOS)
-- =============================================================================
-- Pré-requisito: executar após supabase/incremental_sync_p1_p2.sql (ou P1 + P2).
-- Reversão segura: supabase/ROLLBACK_individual_accounts_auth.sql
--
-- Garantias desta migração:
--   1. Preserva integralmente credenciais, MFA, papel e dados do ADM e de
--      todos os usuários, tabelas e agendamentos existentes.
--   2. Cadastro público (auth.users INSERT) cria/garante apenas perfil 'client'
--      ativo (ON CONFLICT DO NOTHING), ignorando qualquer role/is_active enviado
--      no metadata pelo cliente.
--   3. Cadastro público de administradores é impossível (sem rota/RPC pública).
--   4. Profissionais recebem contas individuais apenas por autorização prévia
--      ou atribuição direta do ADM (public.is_admin() + MFA/AAL2 se ativo).
--   5. Pré-autorização (professional_authorizations) só permite role 'professional'
--      (CHECK), nunca 'admin' ou 'manager', e exige e-mail confirmado no Auth.
--   6. Cada usuário possui seu próprio auth.uid(), perfil e papel no Supabase.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. PRÉ-VERIFICAÇÃO NÃO DESTRUTIVA
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.professional_details') IS NULL
     OR to_regclass('public.audit_logs') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Pré-verificação falhou — tabelas obrigatórias (profiles, professional_details, audit_logs, auth.users) ausentes.';
  END IF;

  IF to_regprocedure('public.is_admin()') IS NULL
     OR to_regprocedure('public.is_admin_or_manager()') IS NULL
     OR to_regprocedure('public.current_user_role_text()') IS NULL
     OR to_regprocedure('public.mfa_satisfied_if_enrolled()') IS NULL
     OR to_regprocedure('public.is_active_user()') IS NULL THEN
    RAISE EXCEPTION 'Pré-verificação falhou — execute primeiro supabase/incremental_sync_p1_p2.sql para ativar as funções de segurança.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 1. TABELA DE PRÉ-AUTORIZAÇÃO DE PROFISSIONAIS (EXCLUSIVA DO ADM)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.professional_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE
    CHECK (email = lower(btrim(email)) AND length(email) <= 254 AND position('@' IN email) > 1),
  full_name text
    CHECK (full_name IS NULL OR length(btrim(full_name)) <= 120),
  phone text
    CHECK (phone IS NULL OR length(btrim(phone)) <= 24),
  role_assigned text NOT NULL DEFAULT 'professional'
    CHECK (role_assigned = 'professional'),
  commission_rate numeric(5,2) NOT NULL DEFAULT 0
    CHECK (commission_rate >= 0 AND commission_rate <= 100),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'claimed', 'revoked')),
  authorized_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.professional_authorizations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.professional_authorizations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.professional_authorizations TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'professional_authorizations'
      AND policyname = 'pro_auth_select_admin'
  ) THEN
    CREATE POLICY pro_auth_select_admin ON public.professional_authorizations
      FOR SELECT TO authenticated
      USING (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'professional_authorizations'
      AND policyname = 'pro_auth_insert_admin'
  ) THEN
    CREATE POLICY pro_auth_insert_admin ON public.professional_authorizations
      FOR INSERT TO authenticated
      WITH CHECK (public.is_admin() AND role_assigned = 'professional');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'professional_authorizations'
      AND policyname = 'pro_auth_update_admin'
  ) THEN
    CREATE POLICY pro_auth_update_admin ON public.professional_authorizations
      FOR UPDATE TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin() AND role_assigned = 'professional');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'professional_authorizations'
      AND policyname = 'pro_auth_delete_admin'
  ) THEN
    CREATE POLICY pro_auth_delete_admin ON public.professional_authorizations
      FOR DELETE TO authenticated
      USING (public.is_admin());
  END IF;
END $$;

-- Índice auxiliar para busca por status
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'idx_be_pro_auth_status_email'
  ) THEN
    CREATE INDEX idx_be_pro_auth_status_email
      ON public.professional_authorizations (status, email);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. PROTEÇÃO DE PAPEL EM public.profiles (EXTENSÃO SEGURA DA TRAVA EXISTENTE)
-- -----------------------------------------------------------------------------
-- Mantém todas as proteções existentes (id/created_at imutáveis, último ADM,
-- anonimização LGPD) e permite APENAS a promoção controlada client -> professional
-- via RPC claim_professional_authorization() para o próprio titular verificado.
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
    ) AND NOT (
      current_setting('app.pro_auth_claim', true) = '1'
      AND OLD.id = auth.uid()
      AND OLD.is_active = true
      AND NEW.is_active = true
      AND OLD.role::text = 'client'
      AND NEW.role::text = 'professional'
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

-- Permite inserção inicial em professional_details SOMENTE durante o claim autorizado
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
       AND NOT public.is_admin_or_manager()
       AND NOT (current_setting('app.pro_auth_claim', true) = '1' AND NEW.user_id = auth.uid()) THEN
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

REVOKE ALL ON FUNCTION public.guard_professional_details_mutation() FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. TRIGGER DE AUTO-PROVISIONAMENTO SEGURO PARA NOVOS USUÁRIOS (SEMPRE 'client')
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user_safe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_type text;
  v_full_name text;
  v_phone text;
BEGIN
  v_full_name := NULLIF(left(btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), 120), '');
  v_phone := NULLIF(left(btrim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), 24), '');

  -- Resolve dinamicamente o tipo real da coluna role (enum ou text) sem acoplamento fixo
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO v_role_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.profiles'::regclass
    AND a.attname = 'role'
    AND NOT a.attisdropped;

  -- Ignora propositalmente qualquer 'role' ou 'is_active' enviado pelo cliente em metadata!
  EXECUTE format(
    'INSERT INTO public.profiles (id, full_name, phone, role, is_active) '
    'VALUES ($1, $2, $3, $4::%s, true) '
    'ON CONFLICT (id) DO NOTHING',
    v_role_type
  ) USING NEW.id, v_full_name, v_phone, 'client';

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user_safe() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_be_handle_new_auth_user ON auth.users;
CREATE TRIGGER trg_be_handle_new_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user_safe();

-- -----------------------------------------------------------------------------
-- 4. RPCS ADMINISTRATIVAS E CLAIM SEGURO DE CONTA PROFISSIONAL
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.authorize_professional_account(
  p_email text,
  p_full_name text,
  p_phone text DEFAULT NULL,
  p_commission_rate numeric DEFAULT 0
)
RETURNS public.professional_authorizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_name text := NULLIF(left(btrim(COALESCE(p_full_name, '')), 120), '');
  v_phone text := NULLIF(left(btrim(COALESCE(p_phone, '')), 24), '');
  v_existing_role text;
  v_result public.professional_authorizations;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem autorizar contas de profissionais.';
  END IF;

  IF v_email = '' OR length(v_email) > 254 OR position('@' IN v_email) <= 1 THEN
    RAISE EXCEPTION 'Informe um e-mail válido para o profissional.';
  END IF;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Informe o nome completo do profissional.';
  END IF;

  IF p_commission_rate IS NULL OR p_commission_rate < 0 OR p_commission_rate > 100 THEN
    RAISE EXCEPTION 'A comissão deve estar entre 0%% e 100%%.';
  END IF;

  -- Proteção: nunca rebaixa nem interfere com uma conta administrativa já existente
  SELECT p.role::text INTO v_existing_role
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  WHERE lower(btrim(u.email)) = v_email
  LIMIT 1;

  IF v_existing_role IN ('admin', 'manager') THEN
    RAISE EXCEPTION 'Este e-mail já pertence a uma conta administrativa e não pode ser alterado por pré-autorização.';
  END IF;

  INSERT INTO public.professional_authorizations (
    email, full_name, phone, role_assigned, commission_rate, status, authorized_by, claimed_user_id, claimed_at, updated_at
  )
  VALUES (
    v_email, v_name, v_phone, 'professional', round(p_commission_rate, 2), 'pending', auth.uid(), NULL, NULL, now()
  )
  ON CONFLICT (email) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        phone = EXCLUDED.phone,
        role_assigned = 'professional',
        commission_rate = EXCLUDED.commission_rate,
        status = CASE WHEN public.professional_authorizations.status = 'claimed' THEN 'claimed' ELSE 'pending' END,
        authorized_by = auth.uid(),
        updated_at = now()
  RETURNING * INTO v_result;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    'AUTHORIZE_PROFESSIONAL_EMAIL',
    'professional_authorizations',
    v_result.id::text,
    jsonb_build_object('email', v_email, 'role_assigned', 'professional', 'at', now())
  );

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_professional_authorization(
  p_authorization_id uuid
)
RETURNS public.professional_authorizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result public.professional_authorizations;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem revogar autorizações de profissionais.';
  END IF;

  UPDATE public.professional_authorizations
  SET status = 'revoked',
      updated_at = now()
  WHERE id = p_authorization_id
  RETURNING * INTO v_result;

  IF v_result.id IS NULL THEN
    RAISE EXCEPTION 'Autorização não encontrada.';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    'REVOKE_PROFESSIONAL_AUTH',
    'professional_authorizations',
    v_result.id::text,
    jsonb_build_object('email', v_result.email, 'at', now())
  );

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_account_role(
  p_user_id uuid,
  p_new_role text,
  p_is_active boolean DEFAULT true
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_clean text := lower(btrim(COALESCE(p_new_role, '')));
  v_role_type text;
  v_result public.profiles;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem alterar papéis ou status de contas.';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Identificador de usuário obrigatório.';
  END IF;

  IF v_role_clean NOT IN ('client', 'professional', 'manager', 'admin') THEN
    RAISE EXCEPTION 'Papel inválido.';
  END IF;

  IF p_user_id = auth.uid() AND (v_role_clean <> 'admin' OR p_is_active = false) THEN
    RAISE EXCEPTION 'Por segurança, você não pode remover seu próprio papel de administrador nem desativar a própria conta.';
  END IF;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO v_role_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.profiles'::regclass
    AND a.attname = 'role'
    AND NOT a.attisdropped;

  EXECUTE format(
    'UPDATE public.profiles '
    'SET role = $1::%s, is_active = $2, updated_at = now() '
    'WHERE id = $3 '
    'RETURNING *',
    v_role_type
  ) INTO v_result USING v_role_clean, COALESCE(p_is_active, true), p_user_id;

  IF v_result.id IS NULL THEN
    RAISE EXCEPTION 'Perfil não encontrado para o usuário informado.';
  END IF;

  IF v_role_clean = 'professional' AND COALESCE(p_is_active, true) = true THEN
    INSERT INTO public.professional_details (user_id, commission_rate, accepts_online_booking)
    VALUES (p_user_id, 0, true)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    'ASSIGN_ACCOUNT_ROLE',
    'profiles',
    p_user_id::text,
    jsonb_build_object('new_role', v_role_clean, 'is_active', COALESCE(p_is_active, true), 'at', now())
  );

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_professional_authorization()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_profile public.profiles;
  v_auth_row public.professional_authorizations;
  v_role_type text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'unauthenticated');
  END IF;

  SELECT lower(btrim(u.email)), u.email_confirmed_at
    INTO v_email, v_confirmed_at
  FROM auth.users u
  WHERE u.id = v_uid;

  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'email_not_confirmed');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF v_profile.id IS NULL OR v_profile.is_active = false THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'profile_unavailable');
  END IF;

  IF v_profile.role::text <> 'client' THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'already_staff');
  END IF;

  SELECT * INTO v_auth_row
  FROM public.professional_authorizations pa
  WHERE pa.email = v_email
    AND pa.status = 'pending'
    AND pa.role_assigned = 'professional'
  FOR UPDATE;

  IF v_auth_row.id IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'no_pending_authorization');
  END IF;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO v_role_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.profiles'::regclass
    AND a.attname = 'role'
    AND NOT a.attisdropped;

  PERFORM set_config('app.pro_auth_claim', '1', true);
  EXECUTE format(
    'UPDATE public.profiles '
    'SET role = $1::%s, '
    '    full_name = COALESCE(NULLIF(btrim(full_name), ''''), $2), '
    '    phone = COALESCE(NULLIF(btrim(phone), ''''), $3), '
    '    updated_at = now() '
    'WHERE id = $4',
    v_role_type
  ) USING 'professional', v_auth_row.full_name, v_auth_row.phone, v_uid;

  INSERT INTO public.professional_details (user_id, commission_rate, accepts_online_booking)
  VALUES (v_uid, v_auth_row.commission_rate, true)
  ON CONFLICT (user_id) DO NOTHING;
  PERFORM set_config('app.pro_auth_claim', '0', true);

  UPDATE public.professional_authorizations
  SET status = 'claimed',
      claimed_user_id = v_uid,
      claimed_at = now(),
      updated_at = now()
  WHERE id = v_auth_row.id;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    v_uid,
    'CLAIM_PROFESSIONAL_ACCOUNT',
    'profiles',
    v_uid::text,
    jsonb_build_object('authorization_id', v_auth_row.id, 'email', v_email, 'role', 'professional', 'at', now())
  );

  RETURN jsonb_build_object('claimed', true, 'role', 'professional');
END;
$$;

REVOKE ALL ON FUNCTION public.authorize_professional_account(text, text, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_professional_authorization(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_account_role(uuid, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_professional_authorization() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.authorize_professional_account(text, text, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_professional_authorization(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_account_role(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_professional_authorization() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. PÓS-VERIFICAÇÃO
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.professional_authorizations') IS NULL THEN
    RAISE EXCEPTION 'Pós-verificação falhou — tabela professional_authorizations ausente.';
  END IF;

  IF has_table_privilege('anon', 'public.professional_authorizations', 'SELECT')
     OR has_table_privilege('anon', 'public.profiles', 'INSERT')
     OR has_table_privilege('authenticated', 'public.profiles', 'INSERT') THEN
    RAISE EXCEPTION 'Pós-verificação falhou — privilégios indevidos detectados.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'auth.users'::regclass AND tgname = 'trg_be_handle_new_auth_user'
  ) THEN
    RAISE EXCEPTION 'Pós-verificação falhou — trigger trg_be_handle_new_auth_user não registrado.';
  END IF;
END $$;

COMMIT;
