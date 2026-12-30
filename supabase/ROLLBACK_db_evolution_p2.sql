-- =============================================================================
-- BELEZA & ESTILO — ROLLBACK DA EVOLUÇÃO DO BANCO (FASE 2)
-- =============================================================================
-- Reverte de forma segura os objetos criados ou alterados por db_evolution_p2.sql,
-- restaurando o estado da Fase 1 (security_hardening_p1.sql) sem apagar tabelas
-- de negócio, Lojinhas ou registros existentes.
-- =============================================================================

BEGIN;

-- 1. Remove novos triggers de proteção e auditoria da Fase 2
DROP TRIGGER IF EXISTS trg_updated_at_services ON public.services;
DROP TRIGGER IF EXISTS trg_updated_at_products ON public.products;
DROP TRIGGER IF EXISTS trg_updated_at_appointments ON public.appointments;
DROP TRIGGER IF EXISTS trg_updated_at_professional_details ON public.professional_details;
DROP TRIGGER IF EXISTS trg_updated_at_cash_closings ON public.cash_register_closings;

DROP TRIGGER IF EXISTS trg_guard_professional_details_mutation ON public.professional_details;
DROP TRIGGER IF EXISTS trg_guard_salon_settings_mutation ON public.salon_settings;
DROP TRIGGER IF EXISTS trg_guard_working_hours_mutation ON public.working_hours;
DROP TRIGGER IF EXISTS trg_guard_blocked_times_mutation ON public.blocked_times;
DROP TRIGGER IF EXISTS trg_sync_appointment_total ON public.appointment_services;
DROP TRIGGER IF EXISTS trg_guard_conversation_mutation ON public.conversations;
DROP TRIGGER IF EXISTS trg_touch_conversation_on_message ON public.messages;
DROP TRIGGER IF EXISTS trg_guard_product_mutation ON public.products;
DROP TRIGGER IF EXISTS trg_log_direct_product_stock_adjustment ON public.products;
DROP TRIGGER IF EXISTS trg_apply_inventory_movement_atomic ON public.inventory_movements;
DROP TRIGGER IF EXISTS trg_prevent_inventory_movement_mutation ON public.inventory_movements;
DROP TRIGGER IF EXISTS trg_guard_cash_closing_mutation ON public.cash_register_closings;
DROP TRIGGER IF EXISTS trg_guard_payment_mutation ON public.payments;
DROP TRIGGER IF EXISTS trg_guard_commission_mutation ON public.commissions;
DROP TRIGGER IF EXISTS trg_guard_expense_mutation ON public.expenses;
DROP TRIGGER IF EXISTS trg_prevent_audit_log_tampering ON public.audit_logs;

DROP TRIGGER IF EXISTS trg_audit_appointment_services ON public.appointment_services;
DROP TRIGGER IF EXISTS trg_audit_professional_details ON public.professional_details;
DROP TRIGGER IF EXISTS trg_audit_working_hours ON public.working_hours;
DROP TRIGGER IF EXISTS trg_audit_blocked_times ON public.blocked_times;
DROP TRIGGER IF EXISTS trg_audit_service_categories ON public.service_categories;
DROP TRIGGER IF EXISTS trg_audit_product_categories ON public.product_categories;
DROP TRIGGER IF EXISTS trg_audit_social_links ON public.social_links;
DROP TRIGGER IF EXISTS trg_audit_cash_closings ON public.cash_register_closings;

-- 2. Remove RPCs exclusivos da Fase 2
DROP FUNCTION IF EXISTS public.create_secure_appointment(uuid, uuid[], timestamptz, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.adjust_product_stock(uuid, integer, text, uuid);
DROP FUNCTION IF EXISTS public.register_appointment_payment_and_commission(uuid, numeric, text, text);
DROP FUNCTION IF EXISTS public.close_cash_register(date, numeric, text);
DROP FUNCTION IF EXISTS public.reopen_cash_register(date, text);
DROP FUNCTION IF EXISTS public.is_cash_date_closed(date);

-- 3. Remove funções exclusivas de trigger da Fase 2
DROP FUNCTION IF EXISTS public.guard_professional_details_mutation();
DROP FUNCTION IF EXISTS public.guard_salon_settings_mutation();
DROP FUNCTION IF EXISTS public.guard_working_hours_mutation();
DROP FUNCTION IF EXISTS public.guard_blocked_times_mutation();
DROP FUNCTION IF EXISTS public.trg_sync_appointment_total();
DROP FUNCTION IF EXISTS public.guard_conversation_mutation();
DROP FUNCTION IF EXISTS public.trg_touch_conversation_on_message();
DROP FUNCTION IF EXISTS public.guard_product_mutation();
DROP FUNCTION IF EXISTS public.log_direct_product_stock_adjustment();
DROP FUNCTION IF EXISTS public.apply_inventory_movement_atomic();
DROP FUNCTION IF EXISTS public.prevent_inventory_movement_mutation();
DROP FUNCTION IF EXISTS public.guard_cash_closing_mutation();
DROP FUNCTION IF EXISTS public.guard_payment_mutation();
DROP FUNCTION IF EXISTS public.guard_commission_mutation();
DROP FUNCTION IF EXISTS public.guard_expense_mutation();
DROP FUNCTION IF EXISTS public.prevent_audit_log_tampering();

-- 4. Restaura políticas RLS originais da Fase 1 / security_free_tier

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
  USING ((professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled()) OR public.is_admin_or_manager())
  WITH CHECK ((professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled()) OR public.is_admin_or_manager());

DROP POLICY IF EXISTS blocked_times_insert ON public.blocked_times;
DROP POLICY IF EXISTS blocked_times_update ON public.blocked_times;
DROP POLICY IF EXISTS blocked_times_delete ON public.blocked_times;
CREATE POLICY blocked_times_write ON public.blocked_times
  FOR ALL TO authenticated
  USING ((professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled()) OR public.is_admin_or_manager())
  WITH CHECK ((professional_id = auth.uid() AND public.mfa_satisfied_if_enrolled()) OR public.is_admin_or_manager());

DROP POLICY IF EXISTS appointments_insert ON public.appointments;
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

DROP POLICY IF EXISTS appointments_update ON public.appointments;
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

DROP POLICY IF EXISTS conversations_insert ON public.conversations;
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

DROP POLICY IF EXISTS messages_insert ON public.messages;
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_movements TO authenticated;
DROP POLICY IF EXISTS inventory_movements_select_mgr ON public.inventory_movements;
DROP POLICY IF EXISTS inventory_movements_insert_mgr ON public.inventory_movements;
CREATE POLICY inventory_movements_admin_mgr ON public.inventory_movements
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS payments_insert_mgr ON public.payments;
DROP POLICY IF EXISTS payments_update_mgr ON public.payments;
DROP POLICY IF EXISTS payments_delete_admin ON public.payments;
CREATE POLICY payments_write ON public.payments
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS commissions_insert_mgr ON public.commissions;
DROP POLICY IF EXISTS commissions_update_mgr ON public.commissions;
DROP POLICY IF EXISTS commissions_delete_admin ON public.commissions;
CREATE POLICY commissions_write ON public.commissions
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS expenses_select_mgr ON public.expenses;
DROP POLICY IF EXISTS expenses_insert_mgr ON public.expenses;
DROP POLICY IF EXISTS expenses_update_mgr ON public.expenses;
DROP POLICY IF EXISTS expenses_delete_admin ON public.expenses;
CREATE POLICY expenses_admin_mgr ON public.expenses
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- Nota: cash_register_closings NÃO é removida no rollback para preservar histórico financeiro.
DROP POLICY IF EXISTS cash_closings_select_mgr ON public.cash_register_closings;
DROP POLICY IF EXISTS cash_closings_insert_mgr ON public.cash_register_closings;
DROP POLICY IF EXISTS cash_closings_update_admin ON public.cash_register_closings;

-- 5. Restaura funções de trigger da Fase 1 / security_free_tier
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active)
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem alterar função ou status da conta.';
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
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_role = 'client' THEN
      NEW.customer_id := auth.uid();
      NEW.status := 'pending';
      NEW.internal_notes := NULL;
      NEW.created_by := auth.uid();
    END IF;
    RETURN NEW;
  END IF;

  IF v_role = 'client' THEN
    IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.professional_id IS DISTINCT FROM OLD.professional_id
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
       OR NEW.internal_notes IS DISTINCT FROM OLD.internal_notes
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
       OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
       OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Clientes não podem alterar valores, profissional, horário ou notas internas.';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status::text <> 'cancelled' THEN
      RAISE EXCEPTION 'Clientes só podem cancelar o próprio agendamento.';
    END IF;
  ELSIF v_role = 'professional' THEN
    IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
      RAISE EXCEPTION 'Somente admin ou gerente podem alterar cliente ou valor total do agendamento.';
    END IF;
  END IF;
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
  v_custom numeric;
  v_pro_id uuid;
BEGIN
  IF v_role IN ('admin', 'manager') THEN
    RETURN NEW;
  END IF;
  IF NEW.service_id IS NULL THEN
    RAISE EXCEPTION 'Serviço inválido.';
  END IF;

  SELECT s.price INTO v_price FROM public.services s WHERE s.id = NEW.service_id AND s.is_active = true;
  IF v_price IS NULL THEN
    RAISE EXCEPTION 'Serviço indisponível.';
  END IF;

  SELECT a.professional_id INTO v_pro_id FROM public.appointments a WHERE a.id = NEW.appointment_id;
  SELECT ps.custom_price INTO v_custom
    FROM public.professional_services ps
    WHERE ps.professional_id = v_pro_id AND ps.service_id = NEW.service_id;

  NEW.unit_price := COALESCE(v_custom, v_price);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_appointment_service_price ON public.appointment_services;
CREATE TRIGGER trg_guard_appointment_service_price
  BEFORE INSERT OR UPDATE ON public.appointment_services
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_appointment_service_price();

CREATE OR REPLACE FUNCTION public.guard_message_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin_or_manager() THEN
    IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
       OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Não é permitido alterar o conteúdo ou remetente de uma mensagem enviada.';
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

CREATE OR REPLACE FUNCTION public.trg_write_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_record_id text;
BEGIN
  v_record_id := COALESCE(
    CASE WHEN TG_OP = 'DELETE' THEN (to_jsonb(OLD)->>'id') ELSE (to_jsonb(NEW)->>'id') END,
    CASE WHEN TG_OP = 'DELETE' THEN (to_jsonb(OLD)->>'user_id') ELSE (to_jsonb(NEW)->>'user_id') END
  );

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    TG_OP,
    TG_TABLE_NAME,
    v_record_id,
    jsonb_build_object('op', TG_OP, 'table', TG_TABLE_NAME, 'at', now())
  );
  RETURN COALESCE(NEW, OLD);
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

  UPDATE public.profiles
  SET full_name = 'Usuário Removido (LGPD)',
      phone = NULL,
      avatar_url = NULL,
      is_active = false,
      updated_at = now()
  WHERE id = auth.uid();

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, metadata)
  VALUES (
    auth.uid(),
    'LGPD_ANONYMIZE',
    'profiles',
    auth.uid()::text,
    jsonb_build_object('reason', 'user_request')
  );
END;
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

-- 6. Remove apenas constraints e índices criados na Fase 2
ALTER TABLE public.working_hours DROP CONSTRAINT IF EXISTS chk_working_hours_weekday;
ALTER TABLE public.working_hours DROP CONSTRAINT IF EXISTS chk_working_hours_window;
ALTER TABLE public.blocked_times DROP CONSTRAINT IF EXISTS chk_blocked_times_window;
ALTER TABLE public.professional_details DROP CONSTRAINT IF EXISTS chk_pro_details_commission_range;
ALTER TABLE public.inventory_movements DROP CONSTRAINT IF EXISTS chk_inventory_movements_nonzero;
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS chk_payments_amount_pos;
ALTER TABLE public.commissions DROP CONSTRAINT IF EXISTS chk_commissions_nonneg;
ALTER TABLE public.commissions DROP CONSTRAINT IF EXISTS chk_commissions_status;
ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS chk_expenses_amount_pos;

DROP INDEX IF EXISTS public.idx_p2_profiles_role_active;
DROP INDEX IF EXISTS public.idx_p2_appointments_pro_window;
DROP INDEX IF EXISTS public.idx_p2_appointments_customer_starts;
DROP INDEX IF EXISTS public.idx_p2_appointments_starts_desc;
DROP INDEX IF EXISTS public.idx_p2_appt_services_appt;
DROP INDEX IF EXISTS public.idx_p2_working_hours_pro_day;
DROP INDEX IF EXISTS public.idx_p2_blocked_times_pro_window;
DROP INDEX IF EXISTS public.idx_p2_conversations_customer;
DROP INDEX IF EXISTS public.idx_p2_conversations_pro;
DROP INDEX IF EXISTS public.idx_p2_messages_conv_created;
DROP INDEX IF EXISTS public.idx_p2_services_cat_active;
DROP INDEX IF EXISTS public.idx_p2_products_cat_active;
DROP INDEX IF EXISTS public.idx_p2_inv_mov_prod_created;
DROP INDEX IF EXISTS public.idx_p2_payments_appointment;
DROP INDEX IF EXISTS public.idx_p2_payments_status_paid;
DROP INDEX IF EXISTS public.idx_p2_commissions_pro_created;
DROP INDEX IF EXISTS public.idx_p2_commissions_appointment;
DROP INDEX IF EXISTS public.idx_p2_expenses_incurred_on;
DROP INDEX IF EXISTS public.idx_p2_notifications_user_unread;
DROP INDEX IF EXISTS public.idx_p2_audit_logs_table_rec;
DROP INDEX IF EXISTS public.idx_p2_audit_logs_actor_created;
DROP INDEX IF EXISTS public.idx_p2_cash_closings_status_date;

COMMIT;
