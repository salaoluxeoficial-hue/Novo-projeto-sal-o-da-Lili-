-- =============================================================================
-- INSPEÇÃO PRÉVIA E ROLLBACK SEGURO — BELEZA & ESTILO (SUPABASE FREE TIER)
-- =============================================================================
-- Use este arquivo em 3 passos separados (copiar e rodar um bloco por vez).
-- NÃO exclui tabelas nem dados.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- PASSO A — INSPEÇÃO PRÉVIA (somente leitura; salve o resultado como backup!)
-- -----------------------------------------------------------------------------
-- 1. Políticas existentes (ATENÇÃO a políticas PERMISSIVAS com nomes diferentes):
SELECT tablename, policyname, cmd, roles, permissive, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 2. Funções auxiliares existentes (confirme assinatura de is_admin()):
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_function_result(p.oid) AS returns, p.prosecdef
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('is_admin', 'is_admin_or_manager', 'is_staff', 'current_user_role_text');

-- 3. Triggers existentes nas 21 tabelas:
SELECT event_object_table, trigger_name, event_manipulation, action_timing
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY event_object_table, trigger_name;

-- 4. Grants atuais de anon e authenticated:
SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;

-- -----------------------------------------------------------------------------
-- PASSO B — APLICAÇÃO EM TRANSAÇÃO (se der qualquer erro, faz ROLLBACK total)
-- -----------------------------------------------------------------------------
-- No SQL Editor, envolva o conteúdo de supabase/security_free_tier.sql entre:
--   BEGIN;
--   ... (conteúdo de security_free_tier.sql) ...
--   COMMIT;
-- (Ou execute primeiro em um ambiente de teste / teste as consultas antes do COMMIT.)

-- -----------------------------------------------------------------------------
-- PASSO C — ROLLBACK (remove APENAS os objetos criados por security_free_tier.sql)
-- -----------------------------------------------------------------------------
-- Execute somente se precisar reverter os novos triggers/políticas/funções.
-- NÃO desabilite RLS em produção; apenas restaure suas políticas salvas no Passo A.

/*
DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
DROP TRIGGER IF EXISTS trg_guard_appointment_mutation ON public.appointments;
DROP TRIGGER IF EXISTS trg_guard_appointment_service_price ON public.appointment_services;
DROP TRIGGER IF EXISTS trg_guard_message_update ON public.messages;
DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.notifications;

DROP TRIGGER IF EXISTS trg_audit_profiles ON public.profiles;
DROP TRIGGER IF EXISTS trg_audit_appointments ON public.appointments;
DROP TRIGGER IF EXISTS trg_audit_services ON public.services;
DROP TRIGGER IF EXISTS trg_audit_products ON public.products;
DROP TRIGGER IF EXISTS trg_audit_inventory_movements ON public.inventory_movements;
DROP TRIGGER IF EXISTS trg_audit_payments ON public.payments;
DROP TRIGGER IF EXISTS trg_audit_commissions ON public.commissions;
DROP TRIGGER IF EXISTS trg_audit_expenses ON public.expenses;
DROP TRIGGER IF EXISTS trg_audit_salon_settings ON public.salon_settings;

DROP POLICY IF EXISTS profiles_select_own_or_staff ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own_or_admin ON public.profiles;
DROP POLICY IF EXISTS pro_details_public_read ON public.professional_details;
DROP POLICY IF EXISTS pro_details_manage ON public.professional_details;
DROP POLICY IF EXISTS service_categories_read ON public.service_categories;
DROP POLICY IF EXISTS service_categories_write ON public.service_categories;
DROP POLICY IF EXISTS services_read ON public.services;
DROP POLICY IF EXISTS services_write ON public.services;
DROP POLICY IF EXISTS professional_services_read ON public.professional_services;
DROP POLICY IF EXISTS professional_services_write ON public.professional_services;
DROP POLICY IF EXISTS working_hours_read ON public.working_hours;
DROP POLICY IF EXISTS working_hours_write ON public.working_hours;
DROP POLICY IF EXISTS blocked_times_read ON public.blocked_times;
DROP POLICY IF EXISTS blocked_times_write ON public.blocked_times;
DROP POLICY IF EXISTS appointments_select ON public.appointments;
DROP POLICY IF EXISTS appointments_insert ON public.appointments;
DROP POLICY IF EXISTS appointments_update ON public.appointments;
DROP POLICY IF EXISTS appointments_delete ON public.appointments;
DROP POLICY IF EXISTS appointment_services_select ON public.appointment_services;
DROP POLICY IF EXISTS appointment_services_insert ON public.appointment_services;
DROP POLICY IF EXISTS appointment_services_update ON public.appointment_services;
DROP POLICY IF EXISTS appointment_services_delete ON public.appointment_services;
DROP POLICY IF EXISTS conversations_select ON public.conversations;
DROP POLICY IF EXISTS conversations_insert ON public.conversations;
DROP POLICY IF EXISTS conversations_update ON public.conversations;
DROP POLICY IF EXISTS conversations_delete ON public.conversations;
DROP POLICY IF EXISTS messages_select ON public.messages;
DROP POLICY IF EXISTS messages_insert ON public.messages;
DROP POLICY IF EXISTS messages_update_read ON public.messages;
DROP POLICY IF EXISTS messages_delete ON public.messages;
DROP POLICY IF EXISTS product_categories_read ON public.product_categories;
DROP POLICY IF EXISTS product_categories_write ON public.product_categories;
DROP POLICY IF EXISTS products_read ON public.products;
DROP POLICY IF EXISTS products_write ON public.products;
DROP POLICY IF EXISTS inventory_movements_admin_mgr ON public.inventory_movements;
DROP POLICY IF EXISTS payments_select ON public.payments;
DROP POLICY IF EXISTS payments_write ON public.payments;
DROP POLICY IF EXISTS commissions_select ON public.commissions;
DROP POLICY IF EXISTS commissions_write ON public.commissions;
DROP POLICY IF EXISTS expenses_admin_mgr ON public.expenses;
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
DROP POLICY IF EXISTS notifications_insert_mgr ON public.notifications;
DROP POLICY IF EXISTS salon_settings_read ON public.salon_settings;
DROP POLICY IF EXISTS salon_settings_write ON public.salon_settings;
DROP POLICY IF EXISTS social_links_read ON public.social_links;
DROP POLICY IF EXISTS social_links_write ON public.social_links;
DROP POLICY IF EXISTS audit_logs_read_admin ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_insert_auth ON public.audit_logs;

-- Restaurar leitura completa de professional_details somente se necessário:
-- GRANT SELECT ON TABLE public.professional_details TO authenticated;
*/
