-- =============================================================================
-- BELEZA & ESTILO — ROLLBACK DA MIGRAÇÃO DE CONTAS INDIVIDUAIS
-- Reverte APENAS os objetos adicionados por supabase/individual_accounts_auth.sql
-- Preserva integralmente os dados de profiles, auth.users, ADM, agendamentos e
-- as 25 tabelas existentes (sem DROP TABLE de tabelas de negócio nem DELETE).
-- =============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_be_handle_new_auth_user ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_auth_user_safe();

DROP FUNCTION IF EXISTS public.claim_professional_authorization();
DROP FUNCTION IF EXISTS public.assign_account_role(uuid, text, boolean);
DROP FUNCTION IF EXISTS public.revoke_professional_authorization(uuid);
DROP FUNCTION IF EXISTS public.authorize_professional_account(text, text, text, numeric);

-- Restaura prevent_profile_role_escalation e guard_professional_details_mutation
-- exatamente à assinatura segura de P1/P2 (sem exceção app.pro_auth_claim).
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

REVOKE ALL ON FUNCTION public.guard_professional_details_mutation() FROM PUBLIC, anon, authenticated;

-- Remove políticas da tabela auxiliar, mantendo-a opcionalmente caso já tenha registros de auditoria.
-- Para remover completamente a tabela auxiliar vazia (opcional), faça manualmente após backup.
DROP POLICY IF EXISTS pro_auth_select_admin ON public.professional_authorizations;
DROP POLICY IF EXISTS pro_auth_insert_admin ON public.professional_authorizations;
DROP POLICY IF EXISTS pro_auth_update_admin ON public.professional_authorizations;
DROP POLICY IF EXISTS pro_auth_delete_admin ON public.professional_authorizations;

COMMIT;
