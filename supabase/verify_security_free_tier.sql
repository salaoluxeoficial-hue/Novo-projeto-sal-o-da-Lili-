-- =============================================================================
-- ETAPA 4 — VERIFICAÇÃO PÓS-APLICAÇÃO E DRY-RUN DE ROLLBACK (SUPABASE FREE TIER)
-- =============================================================================
-- Execute no SQL Editor do Supabase APÓS revisar o Passo A (backup) e aplicar
-- supabase/security_free_tier.sql dentro de BEGIN; ... COMMIT;.
-- =============================================================================

-- 1. Confirmar RLS ativo em TODAS as 21 tabelas (esperado: 21 linhas, rowsecurity = true)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles','professional_details','service_categories','services','professional_services',
    'working_hours','blocked_times','appointments','appointment_services','conversations',
    'messages','product_categories','products','inventory_movements','payments',
    'commissions','expenses','notifications','salon_settings','social_links','audit_logs'
  )
ORDER BY tablename;

-- 2. Verificar políticas ativas (confirme se sobrou alguma política antiga PERMISSIVA ampla)
SELECT tablename, policyname, cmd, roles, permissive, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Verificar se anon ainda tem algum privilégio de escrita (esperado: 0 linhas)
SELECT table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee = 'anon'
  AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');

-- 4. Verificar se anon/authenticated NÃO possuem SELECT em commission_rate
SELECT table_name, column_name, grantee, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name = 'professional_details'
  AND column_name = 'commission_rate'
  AND grantee IN ('anon', 'authenticated');

-- 5. Confirmar funções com search_path travado e SECURITY DEFINER
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       p.prosecdef AS security_definer, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'current_user_role_text','is_admin','is_admin_or_manager','is_staff',
    'get_professional_commission_rate','prevent_profile_role_escalation',
    'guard_appointment_mutation','guard_appointment_service_price',
    'guard_message_update','guard_notification_update',
    'trg_write_audit_log','request_account_anonymization'
  )
ORDER BY p.proname;

-- 6. Confirmar triggers de proteção e auditoria ativos
SELECT event_object_table, trigger_name, event_manipulation, action_timing
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND trigger_name LIKE 'trg_%'
ORDER BY event_object_table, trigger_name;

-- 7. Confirmar que audit_logs NÃO permite UPDATE/DELETE para authenticated (esperado: 0 linhas)
SELECT privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'audit_logs'
  AND grantee IN ('anon', 'authenticated')
  AND privilege_type IN ('UPDATE', 'DELETE', 'TRUNCATE');

-- -----------------------------------------------------------------------------
-- 8. DRY-RUN DO ROLLBACK (NÃO ALTERA PRODUÇÃO: termina em ROLLBACK!)
-- -----------------------------------------------------------------------------
-- Descomente e execute o bloco abaixo para testar a sintaxe e reversão sem
-- modificar permanentemente nenhuma política ou trigger em produção:
/*
BEGIN;
  DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
  DROP TRIGGER IF EXISTS trg_guard_appointment_mutation ON public.appointments;
  DROP TRIGGER IF EXISTS trg_guard_appointment_service_price ON public.appointment_services;
  DROP TRIGGER IF EXISTS trg_guard_message_update ON public.messages;
  DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.notifications;
  DROP POLICY IF EXISTS profiles_select_own_or_staff ON public.profiles;
  DROP POLICY IF EXISTS messages_update_read ON public.messages;
  SELECT 'ROLLBACK_DRY_RUN_OK' AS status;
ROLLBACK;
*/
