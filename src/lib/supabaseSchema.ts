// Exact real PostgreSQL enums and table row types confirmed from Supabase

export type AppRole = 'admin' | 'manager' | 'professional' | 'client';

export type DbAppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type DbPaymentStatus = 'pending' | 'paid' | 'refunded' | 'failed';

export type DbPaymentMethod =
  | 'cash'
  | 'pix'
  | 'credit_card'
  | 'debit_card'
  | 'transfer'
  | 'other';

export interface DbProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbProfessionalDetails {
  user_id: string;
  bio: string | null;
  specialties: string[] | string | null;
  commission_rate?: number;
  color_hex: string | null;
  accepts_online_booking: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbServiceCategory {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface DbService {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbProfessionalService {
  professional_id: string;
  service_id: string;
  custom_price: number | null;
}

export interface DbWorkingHour {
  id: string;
  professional_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  is_day_off: boolean;
}

export interface DbBlockedTime {
  id: string;
  professional_id: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DbAppointment {
  id: string;
  customer_id: string | null;
  professional_id: string;
  customer_name: string;
  customer_phone: string | null;
  starts_at: string;
  ends_at: string;
  status: DbAppointmentStatus;
  customer_notes: string | null;
  internal_notes: string | null;
  total_amount: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbAppointmentService {
  id: string;
  appointment_id: string;
  service_id: string | null;
  service_name: string;
  duration_minutes: number;
  unit_price: number;
  created_at: string;
}

export interface DbConversation {
  id: string;
  customer_id: string | null;
  professional_id: string | null;
  appointment_id: string | null;
  subject: string | null;
  last_message_at: string | null;
  created_at: string;
}

export interface DbMessage {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface DbProductCategory {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface DbProduct {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  sku: string | null;
  price: number;
  stock_quantity: number;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbInventoryMovement {
  id: string;
  product_id: string;
  quantity_delta: number;
  reason: string | null;
  reference_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DbPayment {
  id: string;
  appointment_id: string | null;
  amount: number;
  method: DbPaymentMethod;
  status: DbPaymentStatus;
  external_reference: string | null;
  paid_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DbCommission {
  id: string;
  professional_id: string;
  appointment_id: string | null;
  base_amount: number;
  rate: number;
  commission_amount: number;
  status: string;
  created_at: string;
}

export interface DbExpense {
  id: string;
  description: string;
  amount: number;
  category: string | null;
  incurred_on: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DbNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface DbSalonSettings {
  id: string;
  salon_name: string;
  logo_url: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
  booking_lead_time_minutes: number;
  cancellation_limit_hours: number;
  online_booking_enabled: boolean;
  updated_by?: string | null;
  updated_at?: string;
}

export interface DbSocialLink {
  id: string;
  label: string;
  url: string;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface DbAuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface DbProfessionalAuthorization {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  role_assigned: 'professional';
  commission_rate: number;
  status: 'pending' | 'claimed' | 'revoked';
  authorized_by: string | null;
  claimed_user_id: string | null;
  claimed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCashRegisterClosing {
  id: string;
  closing_date: string;
  opening_balance: number;
  gross_revenue: number;
  refunds_total: number;
  expenses_total: number;
  commissions_total: number;
  net_balance: number;
  payment_breakdown: Record<string, number>;
  status: 'closed' | 'reopened';
  notes: string | null;
  closed_by: string | null;
  closed_at: string;
  reopened_by: string | null;
  reopened_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseTableRowMap {
  profiles: DbProfile;
  professional_details: DbProfessionalDetails;
  service_categories: DbServiceCategory;
  services: DbService;
  professional_services: DbProfessionalService;
  working_hours: DbWorkingHour;
  blocked_times: DbBlockedTime;
  appointments: DbAppointment;
  appointment_services: DbAppointmentService;
  conversations: DbConversation;
  messages: DbMessage;
  product_categories: DbProductCategory;
  products: DbProduct;
  inventory_movements: DbInventoryMovement;
  payments: DbPayment;
  commissions: DbCommission;
  expenses: DbExpense;
  notifications: DbNotification;
  salon_settings: DbSalonSettings;
  social_links: DbSocialLink;
  audit_logs: DbAuditLog;
}

export type SupabaseTableName = keyof SupabaseTableRowMap;

export type ModuleKey =
  | 'clientes'
  | 'profissionais'
  | 'servicos'
  | 'horarios'
  | 'agendamentos'
  | 'chat'
  | 'produtos'
  | 'estoque'
  | 'financeiro'
  | 'notificacoes'
  | 'configuracoes'
  | 'redes_sociais'
  | 'auditoria';

export interface SupabaseTableDescriptor {
  name: SupabaseTableName;
  module: ModuleKey;
  label: string;
  realtime: boolean;
  publicReadExpected: boolean;
  staffWriteOnly: boolean;
}

export const SUPABASE_TABLES: readonly SupabaseTableDescriptor[] = [
  { name: 'profiles', module: 'clientes', label: 'Perfis (Clientes & Profissionais)', realtime: false, publicReadExpected: false, staffWriteOnly: false },
  { name: 'professional_details', module: 'profissionais', label: 'Detalhes dos Profissionais', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'service_categories', module: 'servicos', label: 'Categorias de Serviços', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'services', module: 'servicos', label: 'Serviços', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'professional_services', module: 'servicos', label: 'Vínculo Profissional x Serviço', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'working_hours', module: 'horarios', label: 'Horários de Trabalho', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'blocked_times', module: 'horarios', label: 'Horários Bloqueados', realtime: false, publicReadExpected: false, staffWriteOnly: true },
  { name: 'appointments', module: 'agendamentos', label: 'Agendamentos', realtime: true, publicReadExpected: false, staffWriteOnly: false },
  { name: 'appointment_services', module: 'agendamentos', label: 'Serviços por Agendamento', realtime: false, publicReadExpected: false, staffWriteOnly: false },
  { name: 'conversations', module: 'chat', label: 'Conversas do Chat', realtime: true, publicReadExpected: false, staffWriteOnly: false },
  { name: 'messages', module: 'chat', label: 'Mensagens do Chat', realtime: true, publicReadExpected: false, staffWriteOnly: false },
  { name: 'product_categories', module: 'produtos', label: 'Categorias de Produtos', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'products', module: 'produtos', label: 'Produtos', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'inventory_movements', module: 'estoque', label: 'Movimentações de Estoque', realtime: false, publicReadExpected: false, staffWriteOnly: true },
  { name: 'payments', module: 'financeiro', label: 'Pagamentos', realtime: false, publicReadExpected: false, staffWriteOnly: true },
  { name: 'commissions', module: 'financeiro', label: 'Comissões', realtime: false, publicReadExpected: false, staffWriteOnly: true },
  { name: 'expenses', module: 'financeiro', label: 'Despesas', realtime: false, publicReadExpected: false, staffWriteOnly: true },
  { name: 'notifications', module: 'notificacoes', label: 'Notificações', realtime: true, publicReadExpected: false, staffWriteOnly: true },
  { name: 'salon_settings', module: 'configuracoes', label: 'Configurações do Salão', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'social_links', module: 'redes_sociais', label: 'Redes Sociais', realtime: false, publicReadExpected: true, staffWriteOnly: true },
  { name: 'audit_logs', module: 'auditoria', label: 'Logs de Auditoria', realtime: false, publicReadExpected: false, staffWriteOnly: true },
] as const;

export const REALTIME_TABLES: readonly SupabaseTableName[] = SUPABASE_TABLES
  .filter((t) => t.realtime)
  .map((t) => t.name);

// Exact DB <-> UI label converters for confirmed enums
export const APPOINTMENT_STATUS_TO_UI: Record<DbAppointmentStatus, 'Pendente' | 'Confirmado' | 'Concluído' | 'Cancelado'> = {
  pending: 'Pendente',
  confirmed: 'Confirmado',
  in_progress: 'Confirmado',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Cancelado',
};

export const APPOINTMENT_STATUS_TO_DB: Record<'Pendente' | 'Confirmado' | 'Concluído' | 'Cancelado', DbAppointmentStatus> = {
  Pendente: 'pending',
  Confirmado: 'confirmed',
  Concluído: 'completed',
  Cancelado: 'cancelled',
};

export const PAYMENT_METHOD_TO_UI: Record<DbPaymentMethod, string> = {
  cash: 'Dinheiro',
  pix: 'Pix',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  transfer: 'Transferência',
  other: 'Outro',
};

export const PAYMENT_METHOD_TO_DB = (label: string): DbPaymentMethod => {
  const n = label.toLowerCase();
  if (n.includes('pix')) return 'pix';
  if (n.includes('créd') || n.includes('cred')) return 'credit_card';
  if (n.includes('déb') || n.includes('deb')) return 'debit_card';
  if (n.includes('dinheir')) return 'cash';
  if (n.includes('transf')) return 'transfer';
  return 'other';
};

export const PAYMENT_STATUS_TO_UI: Record<DbPaymentStatus, 'Pendente' | 'Confirmado'> = {
  pending: 'Pendente',
  paid: 'Confirmado',
  refunded: 'Pendente',
  failed: 'Pendente',
};
