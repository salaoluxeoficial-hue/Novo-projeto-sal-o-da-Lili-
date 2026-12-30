-- =============================================================================
-- BELEZA & ESTILO / LILI TRANÇAS — SEGURANÇA FINAL (SUPABASE FREE TIER)
-- =============================================================================
-- COMPATIBILIDADE CONFIRMADA COM AS 21 TABELAS REAIS:
--   profiles, professional_details, service_categories, services,
--   professional_services, working_hours, blocked_times, appointments,
--   appointment_services, conversations, messages, product_categories,
--   products, inventory_movements, payments, commissions, expenses,
--   notifications, salon_settings, social_links, audit_logs.
--
-- IMPORTANTE:
-- 1) NÃO execute sem antes rodar a inspeção do Passo 1 (pg_policies/pg_proc).
-- 2) NÃO exclui tabelas nem dados existentes.
-- 3) Compatível 100% com o plano Free do Supabase.
-- 4) Usa comparações ::text para não depender do nome interno do enum app_role.
-- 5) Revise o arquivo supabase/ROLLBACK_security_free_tier.sql para reversão.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. FUNÇÕES AUXILIARES DE PERMISSÃO (SECURITY DEFINER + search_path travado)
-- -----------------------------------------------------------------------------
-- Nota: antes de aplicar, confirme no SQL Editor se public.is_admin() existente
-- retorna boolean e recebe 0 parâmetros (sem DEFAULTs conflitantes).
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

REVOKE ALL ON FUNCTION public.current_user_role_text() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin_or_manager() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_role_text() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_or_manager() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO anon, authenticated;

-- Consulta segura de comissão (bloqueia leitura pública/cliente de commission_rate)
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

REVOKE ALL ON FUNCTION public.get_professional_commission_rate(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_commission_rate(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. GRANTS MÍNIMOS (LEAST PRIVILEGE) PARA anon E authenticated
-- -----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- Catálogo/vitrine pública (NÃO inclui professional_details.commission_rate)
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

-- Colunas públicas seguras de professional_details (sem commission_rate)
REVOKE SELECT ON TABLE public.professional_details FROM anon, authenticated;
GRANT SELECT (user_id, bio, specialties, color_hex, accepts_online_booking, created_at, updated_at)
  ON TABLE public.professional_details TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.professional_details TO authenticated;

-- Demais tabelas autenticadas (acesso filtrado por RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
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

-- audit_logs é estritamente append-only (sem UPDATE/DELETE mesmo para admin)
REVOKE ALL ON TABLE public.audit_logs FROM anon;
REVOKE UPDATE, DELETE ON TABLE public.audit_logs FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. HABILITAR RLS EM TODAS AS 21 TABELAS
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

-- -----------------------------------------------------------------------------
-- 4. TRIGGERS DE PROTEÇÃO DE CAMPOS SENSÍVEIS (NO SERVIDOR)
-- -----------------------------------------------------------------------------

-- 4.1 Impedir escalada de papel/status em profiles por não-admins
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

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- 4.2 Impedir cliente de adulterar preço, status, notas internas ou vínculos em appointments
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

DROP TRIGGER IF EXISTS trg_guard_appointment_mutation ON public.appointments;
CREATE TRIGGER trg_guard_appointment_mutation
  BEFORE INSERT OR UPDATE ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_appointment_mutation();

-- 4.3 Validar preço real do serviço em appointment_services (evita adulteração para R$ 0)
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

-- 4.4 Restringir UPDATE de messages para apenas read_at quando não for admin/manager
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

DROP TRIGGER IF EXISTS trg_guard_message_update ON public.messages;
CREATE TRIGGER trg_guard_message_update
  BEFORE UPDATE ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_message_update();

-- 4.5 Restringir UPDATE de notifications do cliente para apenas read_at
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

DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.notifications;
CREATE TRIGGER trg_guard_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notification_update();

-- -----------------------------------------------------------------------------
-- 5. POLÍTICAS RLS POR FUNÇÃO E PROPRIETÁRIO (SEPARAÇÃO ESTRITA)
-- -----------------------------------------------------------------------------
-- ATENÇÃO: Políticas PERMISSIVAS existentes com OUTROS nomes se somam com OR.
-- Revise pg_policies antes de aplicar (veja ROLLBACK_security_free_tier.sql).

-- profiles: cada um vê o próprio; profissional vê equipe + apenas clientes da sua agenda; admin/gerente veem todos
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

-- professional_details
DROP POLICY IF EXISTS pro_details_public_read ON public.professional_details;
CREATE POLICY pro_details_public_read ON public.professional_details
  FOR SELECT TO anon, authenticated
  USING (accepts_online_booking = true OR user_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS pro_details_manage ON public.professional_details;
CREATE POLICY pro_details_manage ON public.professional_details
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_or_manager());

-- service_categories / services / professional_services
DROP POLICY IF EXISTS service_categories_read ON public.service_categories;
CREATE POLICY service_categories_read ON public.service_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());
DROP POLICY IF EXISTS service_categories_write ON public.service_categories;
CREATE POLICY service_categories_write ON public.service_categories
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS services_read ON public.services;
CREATE POLICY services_read ON public.services
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());
DROP POLICY IF EXISTS services_write ON public.services;
CREATE POLICY services_write ON public.services
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS professional_services_read ON public.professional_services;
CREATE POLICY professional_services_read ON public.professional_services
  FOR SELECT TO anon, authenticated
  USING (true);
DROP POLICY IF EXISTS professional_services_write ON public.professional_services;
CREATE POLICY professional_services_write ON public.professional_services
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- working_hours / blocked_times
DROP POLICY IF EXISTS working_hours_read ON public.working_hours;
CREATE POLICY working_hours_read ON public.working_hours
  FOR SELECT TO anon, authenticated
  USING (true);
DROP POLICY IF EXISTS working_hours_write ON public.working_hours;
CREATE POLICY working_hours_write ON public.working_hours
  FOR ALL TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (professional_id = auth.uid() OR public.is_admin_or_manager());

DROP POLICY IF EXISTS blocked_times_read ON public.blocked_times;
CREATE POLICY blocked_times_read ON public.blocked_times
  FOR SELECT TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager());
DROP POLICY IF EXISTS blocked_times_write ON public.blocked_times;
CREATE POLICY blocked_times_write ON public.blocked_times
  FOR ALL TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (professional_id = auth.uid() OR public.is_admin_or_manager());

-- appointments
DROP POLICY IF EXISTS appointments_select ON public.appointments;
CREATE POLICY appointments_select ON public.appointments
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  );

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
  USING (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  );

DROP POLICY IF EXISTS appointments_delete ON public.appointments;
CREATE POLICY appointments_delete ON public.appointments
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- appointment_services (granular: cliente só insere em agendamento pendente próprio)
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

DROP POLICY IF EXISTS appointment_services_write ON public.appointment_services;
DROP POLICY IF EXISTS appointment_services_insert ON public.appointment_services;
CREATE POLICY appointment_services_insert ON public.appointment_services
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND (
          (a.customer_id = auth.uid() AND a.status::text = 'pending')
          OR a.professional_id = auth.uid()
        )
    )
  );

DROP POLICY IF EXISTS appointment_services_update ON public.appointment_services;
CREATE POLICY appointment_services_update ON public.appointment_services
  FOR UPDATE TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS appointment_services_delete ON public.appointment_services;
CREATE POLICY appointment_services_delete ON public.appointment_services
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- conversations (granular: sem DELETE para cliente)
DROP POLICY IF EXISTS conversations_access ON public.conversations;
DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  );

DROP POLICY IF EXISTS conversations_insert ON public.conversations;
CREATE POLICY conversations_insert ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  );

DROP POLICY IF EXISTS conversations_update ON public.conversations;
CREATE POLICY conversations_update ON public.conversations
  FOR UPDATE TO authenticated
  USING (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  )
  WITH CHECK (
    customer_id = auth.uid()
    OR professional_id = auth.uid()
    OR public.is_admin_or_manager()
  );

DROP POLICY IF EXISTS conversations_delete ON public.conversations;
CREATE POLICY conversations_delete ON public.conversations
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- messages (granular: corrige marcação de read_at pelo destinatário e bloqueia edição/exclusão por cliente)
DROP POLICY IF EXISTS messages_access ON public.messages;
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

DROP POLICY IF EXISTS messages_delete ON public.messages;
CREATE POLICY messages_delete ON public.messages
  FOR DELETE TO authenticated
  USING (public.is_admin_or_manager());

-- product_categories / products / inventory_movements
DROP POLICY IF EXISTS product_categories_read ON public.product_categories;
CREATE POLICY product_categories_read ON public.product_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());
DROP POLICY IF EXISTS product_categories_write ON public.product_categories;
CREATE POLICY product_categories_write ON public.product_categories
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS products_read ON public.products;
CREATE POLICY products_read ON public.products
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());
DROP POLICY IF EXISTS products_write ON public.products;
CREATE POLICY products_write ON public.products
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS inventory_movements_admin_mgr ON public.inventory_movements;
CREATE POLICY inventory_movements_admin_mgr ON public.inventory_movements
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- payments / commissions / expenses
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
DROP POLICY IF EXISTS payments_write ON public.payments;
CREATE POLICY payments_write ON public.payments
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS commissions_select ON public.commissions;
CREATE POLICY commissions_select ON public.commissions
  FOR SELECT TO authenticated
  USING (professional_id = auth.uid() OR public.is_admin_or_manager());
DROP POLICY IF EXISTS commissions_write ON public.commissions;
CREATE POLICY commissions_write ON public.commissions
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS expenses_admin_mgr ON public.expenses;
CREATE POLICY expenses_admin_mgr ON public.expenses
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- notifications
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_manager());
DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_manager())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_or_manager());
DROP POLICY IF EXISTS notifications_insert_mgr ON public.notifications;
CREATE POLICY notifications_insert_mgr ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_manager());

-- salon_settings / social_links
DROP POLICY IF EXISTS salon_settings_read ON public.salon_settings;
CREATE POLICY salon_settings_read ON public.salon_settings
  FOR SELECT TO anon, authenticated
  USING (true);
DROP POLICY IF EXISTS salon_settings_write ON public.salon_settings;
CREATE POLICY salon_settings_write ON public.salon_settings
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS social_links_read ON public.social_links;
CREATE POLICY social_links_read ON public.social_links
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin_or_manager());
DROP POLICY IF EXISTS social_links_write ON public.social_links;
CREATE POLICY social_links_write ON public.social_links
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- audit_logs (somente admin lê; INSERT via trigger SECURITY DEFINER ou evento próprio controlado)
DROP POLICY IF EXISTS audit_logs_read_admin ON public.audit_logs;
CREATE POLICY audit_logs_read_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());
DROP POLICY IF EXISTS audit_logs_insert_auth ON public.audit_logs;
CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() AND public.is_admin_or_manager());

-- -----------------------------------------------------------------------------
-- 6. VALIDAÇÃO DE ENTRADA NO SERVIDOR (CONSTRAINTS CHECK NÃO DESTRUTIVAS)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_services_price_nonneg') THEN
    ALTER TABLE public.services ADD CONSTRAINT chk_services_price_nonneg CHECK (price >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_price_nonneg') THEN
    ALTER TABLE public.products ADD CONSTRAINT chk_products_price_nonneg CHECK (price >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_stock_nonneg') THEN
    ALTER TABLE public.products ADD CONSTRAINT chk_products_stock_nonneg CHECK (stock_quantity >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_amount_nonneg') THEN
    ALTER TABLE public.payments ADD CONSTRAINT chk_payments_amount_nonneg CHECK (amount >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_expenses_amount_nonneg') THEN
    ALTER TABLE public.expenses ADD CONSTRAINT chk_expenses_amount_nonneg CHECK (amount >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_appointments_window') THEN
    ALTER TABLE public.appointments ADD CONSTRAINT chk_appointments_window CHECK (ends_at > starts_at);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_social_links_https') THEN
    ALTER TABLE public.social_links ADD CONSTRAINT chk_social_links_https CHECK (url ~* '^https?://');
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 7. TRIGGERS DE AUDITORIA AUTOMÁTICA NO BANCO (GRATUITO E AUTORITATIVO)
-- -----------------------------------------------------------------------------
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

DROP TRIGGER IF EXISTS trg_audit_profiles ON public.profiles;
CREATE TRIGGER trg_audit_profiles AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_appointments ON public.appointments;
CREATE TRIGGER trg_audit_appointments AFTER INSERT OR UPDATE OR DELETE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_services ON public.services;
CREATE TRIGGER trg_audit_services AFTER INSERT OR UPDATE OR DELETE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_products ON public.products;
CREATE TRIGGER trg_audit_products AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_inventory_movements ON public.inventory_movements;
CREATE TRIGGER trg_audit_inventory_movements AFTER INSERT OR DELETE ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_payments ON public.payments;
CREATE TRIGGER trg_audit_payments AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_commissions ON public.commissions;
CREATE TRIGGER trg_audit_commissions AFTER INSERT OR UPDATE OR DELETE ON public.commissions
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_expenses ON public.expenses;
CREATE TRIGGER trg_audit_expenses AFTER INSERT OR UPDATE OR DELETE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

DROP TRIGGER IF EXISTS trg_audit_salon_settings ON public.salon_settings;
CREATE TRIGGER trg_audit_salon_settings AFTER UPDATE ON public.salon_settings
  FOR EACH ROW EXECUTE FUNCTION public.trg_write_audit_log();

-- -----------------------------------------------------------------------------
-- 8. LGPD — ANONIMIZAÇÃO AUTOSERVIÇO (SEM PERDER INTEGRIDADE CONTÁBIL)
-- -----------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.request_account_anonymization() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_account_anonymization() TO authenticated;
