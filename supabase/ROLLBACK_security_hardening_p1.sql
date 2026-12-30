-- =============================================================================
-- BELEZA & ESTILO — ROLLBACK DA MIGRAÇÃO security_hardening_p1.sql
-- =============================================================================
-- Reverte as alterações aplicadas por security_hardening_p1.sql sem apagar
-- dados, preservando todas as 25 tabelas e registros existentes.
-- =============================================================================

BEGIN;

-- 1. Restaura funções de papel sem exigência de AAL2
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.current_user_role_text() = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.current_user_role_text() IN ('admin', 'manager'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    public.current_user_role_text() IN ('admin', 'manager', 'professional'),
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
    AND (p_user_id = auth.uid() OR public.is_admin_or_manager())
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.current_user_role_text() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_or_manager() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_professional_commission_rate(uuid) TO authenticated;

-- 2. Restaura todas as políticas das tabelas privadas/operacionais sem mfa_satisfied_if_enrolled() / is_active_user()
DROP POLICY IF EXISTS profiles_select_own_or_staff ON public.profiles;
CREATE POLICY profiles_select_own_or_staff ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_admin_or_manager()
    OR (
      public.current_user_role_text() = 'professional'
      AND (
        role::text = 'professional'
        OR EXISTS (
          SELECT 1 FROM public.appointments a
          WHERE a.customer_id = profiles.id
            AND a.professional_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS profiles_update_own_or_admin ON public.profiles;
CREATE POLICY profiles_update_own_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_delete_admin ON public.profiles;
GRANT INSERT ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS pro_details_insert_mgr ON public.professional_details;
DROP POLICY IF EXISTS pro_details_update_mgr_or_self ON public.professional_details;
DROP POLICY IF EXISTS pro_details_delete_admin ON public.professional_details;
CREATE POLICY pro_details_manage ON public.professional_details
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS working_hours_insert ON public.working_hours;
DROP POLICY IF EXISTS working_hours_update ON public.working_hours;
DROP POLICY IF EXISTS working_hours_delete ON public.working_hours;
CREATE POLICY working_hours_write ON public.working_hours
  FOR ALL TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS blocked_times_select ON public.blocked_times;
CREATE POLICY blocked_times_read ON public.blocked_times
  FOR SELECT TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS blocked_times_insert ON public.blocked_times;
DROP POLICY IF EXISTS blocked_times_update ON public.blocked_times;
DROP POLICY IF EXISTS blocked_times_delete ON public.blocked_times;
CREATE POLICY blocked_times_write ON public.blocked_times
  FOR ALL TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS appointments_select ON public.appointments;
CREATE POLICY appointments_select ON public.appointments
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS appointments_insert ON public.appointments;
CREATE POLICY appointments_insert ON public.appointments
  FOR INSERT TO authenticated
  WITH CHECK (
    (customer_id = auth.uid() AND status::text = 'pending')
    OR public.is_admin_or_manager()
    OR (public.current_user_role_text() = 'professional' AND professional_id = auth.uid())
  );

DROP POLICY IF EXISTS appointments_update ON public.appointments;
CREATE POLICY appointments_update ON public.appointments
  FOR UPDATE TO authenticated
  USING (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS appointment_services_select ON public.appointment_services;
CREATE POLICY appointment_services_select ON public.appointment_services
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND (a.customer_id = auth.uid() OR a.professional_id = auth.uid() OR public.is_admin_or_manager())
    )
  );

DROP POLICY IF EXISTS appointment_services_insert ON public.appointment_services;
CREATE POLICY appointment_services_insert ON public.appointment_services
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND ((a.customer_id = auth.uid() AND a.status::text = 'pending') OR a.professional_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS conversations_insert ON public.conversations;
CREATE POLICY conversations_insert ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS conversations_update ON public.conversations;
CREATE POLICY conversations_update ON public.conversations
  FOR UPDATE TO authenticated
  USING (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (customer_id = auth.uid() OR professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS messages_select ON public.messages;
CREATE POLICY messages_select ON public.messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.customer_id = auth.uid() OR c.professional_id = auth.uid() OR public.is_admin_or_manager())
    )
  );

DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.customer_id = auth.uid() OR c.professional_id = auth.uid() OR public.is_admin_or_manager())
    )
  );

DROP POLICY IF EXISTS messages_update_read ON public.messages;
CREATE POLICY messages_update_read ON public.messages
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.customer_id = auth.uid() OR c.professional_id = auth.uid() OR public.is_admin_or_manager())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.customer_id = auth.uid() OR c.professional_id = auth.uid() OR public.is_admin_or_manager())
    )
  );

DROP POLICY IF EXISTS payments_select ON public.payments;
CREATE POLICY payments_select ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = payments.appointment_id AND a.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS commissions_select ON public.commissions;
CREATE POLICY commissions_select ON public.commissions
  FOR SELECT TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS notifications_delete_admin ON public.notifications;

-- 3. Restaura políticas SELECT originais das 9 tabelas públicas
DROP POLICY IF EXISTS service_categories_select_anon ON public.service_categories;
DROP POLICY IF EXISTS service_categories_select_authenticated ON public.service_categories;
CREATE POLICY service_categories_read ON public.service_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());

DROP POLICY IF EXISTS services_select_anon ON public.services;
DROP POLICY IF EXISTS services_select_authenticated ON public.services;
CREATE POLICY services_read ON public.services
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());

DROP POLICY IF EXISTS professional_services_select_anon ON public.professional_services;
DROP POLICY IF EXISTS professional_services_select_authenticated ON public.professional_services;
CREATE POLICY professional_services_read ON public.professional_services
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS working_hours_select_anon ON public.working_hours;
DROP POLICY IF EXISTS working_hours_select_authenticated ON public.working_hours;
CREATE POLICY working_hours_read ON public.working_hours
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS product_categories_select_anon ON public.product_categories;
DROP POLICY IF EXISTS product_categories_select_authenticated ON public.product_categories;
CREATE POLICY product_categories_read ON public.product_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());

DROP POLICY IF EXISTS products_select_anon ON public.products;
DROP POLICY IF EXISTS products_select_authenticated ON public.products;
CREATE POLICY products_read ON public.products
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());

DROP POLICY IF EXISTS social_links_select_anon ON public.social_links;
DROP POLICY IF EXISTS social_links_select_authenticated ON public.social_links;
CREATE POLICY social_links_read ON public.social_links
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());

DROP POLICY IF EXISTS salon_settings_select_anon ON public.salon_settings;
DROP POLICY IF EXISTS salon_settings_select_authenticated ON public.salon_settings;
CREATE POLICY salon_settings_read ON public.salon_settings
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS pro_details_select_anon ON public.professional_details;
DROP POLICY IF EXISTS pro_details_select_authenticated ON public.professional_details;
CREATE POLICY pro_details_public_read ON public.professional_details
  FOR SELECT TO anon, authenticated
  USING (accepts_online_booking = true OR user_id = auth.uid() OR public.is_admin_or_manager());

-- 4. Restaura INSERT em audit_logs conforme security_free_tier.sql
GRANT INSERT ON TABLE public.audit_logs TO authenticated;
DROP POLICY IF EXISTS audit_logs_insert_auth ON public.audit_logs;
CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() AND public.is_admin_or_manager());

-- 5. Remove políticas do bucket privado (não remove objetos salvos)
DROP POLICY IF EXISTS private_docs_select_owner_or_admin ON storage.objects;
DROP POLICY IF EXISTS private_docs_insert_owner_or_admin ON storage.objects;
DROP POLICY IF EXISTS private_docs_update_admin ON storage.objects;
DROP POLICY IF EXISTS private_docs_delete_owner_or_admin ON storage.objects;

DROP FUNCTION IF EXISTS public.mfa_satisfied_if_enrolled();
DROP FUNCTION IF EXISTS public.is_active_user();

COMMIT;
