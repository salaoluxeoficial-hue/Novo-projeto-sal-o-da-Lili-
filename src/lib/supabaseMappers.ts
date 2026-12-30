import {
  APPOINTMENT_STATUS_TO_UI,
  PAYMENT_METHOD_TO_UI,
  PAYMENT_STATUS_TO_UI,
  type DbAppointment,
  type DbAppointmentService,
  type DbBlockedTime,
  type DbCommission,
  type DbExpense,
  type DbInventoryMovement,
  type DbNotification,
  type DbPayment,
  type DbPaymentMethod,
  type DbProduct,
  type DbProductCategory,
  type DbProfessionalDetails,
  type DbProfessionalService,
  type DbProfile,
  type DbSalonSettings,
  type DbService,
  type DbServiceCategory,
  type DbSocialLink,
  type DbWorkingHour,
} from './supabaseSchema';
import type {
  AdminRole,
  AdminUser,
  Appointment,
  ClientItem,
  FinancialTransaction,
  NotificationItem,
  PaymentMethodConfig,
  ProductCategory,
  ProductItem,
  Professional,
  SalonSettings,
  ServiceCategory,
  ServiceItem,
  SocialIconKey,
  SocialNetworkItem,
  StockMovement,
  TimeBlock,
} from '../types';

const SERVICE_CATEGORIES: readonly ServiceCategory[] = [
  'Cabelos',
  'Unhas',
  'Estética',
  'Sobrancelhas',
  'Maquiagem',
  'Spa',
];

const PRODUCT_CATEGORIES: readonly ProductCategory[] = [
  'Shampoo',
  'Máscaras',
  'Óleos Capilares',
  'Finalizadores',
  'Skincare',
  'Kits',
];

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const NEUTRAL_SALON_SETTINGS: SalonSettings = {
  name: 'Beleza & Estilo',
  tagline: 'Salão de beleza & boutique capilar',
  primaryColor: '#080A0C',
  accentColor: '#C9A449',
  address: '',
  neighborhood: '',
  cityState: '',
  phone: '',
  whatsapp: '',
  email: '',
  hoursWeek: '09:00 às 19:00',
  hoursSaturday: '09:00 às 18:00',
  hoursSunday: 'Fechado',
  instagram: '',
  facebook: '',
  tiktok: '',
  cancellationPolicy: 'Cancelamentos e remarcações podem ser solicitados respeitando a antecedência mínima configurada.',
  bookingAdvanceHours: 2,
  autoConfirmBooking: true,
  notifyEmail: true,
  notifyWhatsapp: false,
  notifyPush: true,
  cartEnabled: false,
  orderNotes: 'Consulte a recepção para retirada de produtos e confirmações.',
  idleTimeoutMinutes: 15,
};

export const DB_ENUM_PAYMENT_METHODS: PaymentMethodConfig[] = (
  Object.entries(PAYMENT_METHOD_TO_UI) as [DbPaymentMethod, string][]
).map(([key, label]) => ({
  id: `enum-${key}`,
  method: label,
  description: 'Forma de pagamento oficial do banco de dados',
  enabled: true,
  feePercent: 0,
  instructions: '',
  usage: 'ambos',
}));

function mapServiceCategory(name?: string | null): ServiceCategory {
  const raw = (name || '').toLowerCase();
  if (raw.includes('unha')) return 'Unhas';
  if (raw.includes('estét') || raw.includes('estet')) return 'Estética';
  if (raw.includes('sobranc')) return 'Sobrancelhas';
  if (raw.includes('maqui')) return 'Maquiagem';
  if (raw.includes('spa')) return 'Spa';
  const exact = SERVICE_CATEGORIES.find((c) => c.toLowerCase() === raw);
  return exact || 'Cabelos';
}

function artworkForCategory(category: ServiceCategory): ServiceItem['artworkVariant'] {
  switch (category) {
    case 'Unhas':
      return 'nails';
    case 'Estética':
      return 'facial';
    case 'Sobrancelhas':
      return 'brows';
    case 'Maquiagem':
      return 'makeup';
    case 'Spa':
      return 'spa';
    default:
      return 'hair';
  }
}

function mapProductCategory(name?: string | null): ProductCategory {
  const raw = (name || '').toLowerCase();
  if (raw.includes('másc') || raw.includes('masc')) return 'Máscaras';
  if (raw.includes('óleo') || raw.includes('oleo')) return 'Óleos Capilares';
  if (raw.includes('final')) return 'Finalizadores';
  if (raw.includes('skin')) return 'Skincare';
  if (raw.includes('kit')) return 'Kits';
  const exact = PRODUCT_CATEGORIES.find((c) => c.toLowerCase() === raw);
  return exact || 'Shampoo';
}

function bottleForCategory(category: ProductCategory): ProductItem['bottleStyle'] {
  switch (category) {
    case 'Máscaras':
      return 'mask';
    case 'Óleos Capilares':
      return 'oil';
    case 'Finalizadores':
      return 'spray';
    case 'Skincare':
      return 'serum';
    case 'Kits':
      return 'kit';
    default:
      return 'shampoo';
  }
}

function mapSocialIcon(raw?: string | null, url?: string): SocialIconKey {
  const hint = `${raw || ''} ${url || ''}`.toLowerCase();
  if (hint.includes('instagram') || hint.includes('instagr.am')) return 'instagram';
  if (hint.includes('facebook') || hint.includes('fb.com')) return 'facebook';
  if (hint.includes('tiktok')) return 'tiktok';
  if (hint.includes('youtube') || hint.includes('youtu.be')) return 'youtube';
  if (hint.includes('whatsapp') || hint.includes('wa.me')) return 'whatsapp';
  if (hint.includes('linkedin')) return 'linkedin';
  return 'globe';
}

function extractHandle(url: string, label: string): string {
  try {
    const parsed = new URL(url);
    const seg = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
    if (seg) return seg.startsWith('@') ? seg : `@${seg}`;
  } catch {
    // ignore invalid URL
  }
  return label;
}

function toLocalDateStr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16) || '09:00';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function parseSpecialties(raw: DbProfessionalDetails['specialties']): ServiceCategory[] {
  if (!raw) return [];
  const arr = Array.isArray(raw)
    ? raw
    : String(raw)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  return Array.from(new Set(arr.map((item) => mapServiceCategory(item))));
}

export function mapDbServices(
  rows: DbService[],
  categories: DbServiceCategory[]
): ServiceItem[] {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  return rows.map((row) => {
    const category = mapServiceCategory(row.category_id ? catMap.get(row.category_id) : null);
    return {
      id: row.id,
      name: row.name,
      category,
      description: row.description || '',
      price: Number(row.price) || 0,
      durationMin: Number(row.duration_minutes) || 60,
      featured: false,
      isPromo: false,
      active: row.is_active !== false,
      imageUrl: row.image_url || undefined,
      artworkVariant: artworkForCategory(category),
    };
  });
}

export function mapDbProfessionals(
  profiles: DbProfile[],
  details: DbProfessionalDetails[],
  workingHours: DbWorkingHour[],
  proServices: DbProfessionalService[],
  appointments: DbAppointment[]
): Professional[] {
  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const ids = new Set<string>([
    ...details.map((d) => d.user_id),
    ...profiles.filter((p) => p.role === 'professional').map((p) => p.id),
  ]);

  return Array.from(ids).map((id) => {
    const prof = profileMap.get(id);
    const det = details.find((d) => d.user_id === id);
    const hours = workingHours.filter((h) => h.professional_id === id && !h.is_day_off);
    const workDays =
      hours.length > 0
        ? Array.from(new Set(hours.map((h) => WEEKDAY_SHORT[h.weekday] || 'Seg')))
        : ['Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const firstHour = hours[0];
    const workHours = firstHour
      ? `${firstHour.start_time.slice(0, 5)} – ${firstHour.end_time.slice(0, 5)}`
      : '09:00 – 19:00';
    const serviceIds = proServices
      .filter((ps) => ps.professional_id === id)
      .map((ps) => ps.service_id);
    const completedCount = appointments.filter(
      (a) => a.professional_id === id && a.status === 'completed'
    ).length;

    return {
      id,
      name: prof?.full_name || 'Profissional',
      email: '',
      roleTitle: 'Especialista',
      bio: det?.bio || '',
      specialties: parseSpecialties(det?.specialties ?? null),
      serviceIds,
      workDays,
      workHours,
      commissionRate: typeof det?.commission_rate === 'number' ? det.commission_rate : 0,
      monthlyGoal: 0,
      rating: 5,
      completedCount,
      phone: prof?.phone || '',
      imageUrl: prof?.avatar_url || undefined,
      accentHue: det?.color_hex || undefined,
      active: prof ? prof.is_active !== false : det?.accepts_online_booking !== false,
    };
  });
}

export function mapDbClients(
  profiles: DbProfile[],
  appointments: DbAppointment[]
): ClientItem[] {
  return profiles
    .filter((p) => p.role === 'client')
    .map((p) => {
      const myApts = appointments.filter((a) => a.customer_id === p.id);
      const completed = myApts.filter((a) => a.status === 'completed');
      const totalSpent = completed.reduce((acc, a) => acc + (Number(a.total_amount) || 0), 0);
      return {
        id: p.id,
        name: p.full_name || 'Cliente',
        email: '',
        phone: p.phone || '',
        birthDate: '',
        since: String(new Date(p.created_at).getFullYear() || new Date().getFullYear()),
        loyaltyPoints: 0,
        preferences: '',
        notes: '',
        totalSpent,
        visits: completed.length,
        imageUrl: p.avatar_url || undefined,
        active: p.is_active !== false,
      };
    });
}

export function mapDbAppointments(
  rows: DbAppointment[],
  aptServices: DbAppointmentService[],
  payments: DbPayment[],
  pros: Professional[]
): Appointment[] {
  const proMap = new Map(pros.map((p) => [p.id, p.name]));
  return rows.map((row) => {
    const linked = aptServices.filter((s) => s.appointment_id === row.id);
    const firstService = linked[0];
    const totalDuration =
      linked.reduce((acc, s) => acc + (Number(s.duration_minutes) || 0), 0) ||
      Math.max(
        15,
        Math.round((new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime()) / 60000) || 60
      );
    const payment = payments.find((p) => p.appointment_id === row.id && p.status !== 'failed');
    return {
      id: row.id,
      clientId: row.customer_id || '',
      clientName: row.customer_name,
      clientPhone: row.customer_phone || undefined,
      serviceId: firstService?.service_id || '',
      serviceName:
        linked.length > 1
          ? linked.map((s) => s.service_name).join(' + ')
          : firstService?.service_name || 'Atendimento',
      professionalId: row.professional_id,
      professionalName: proMap.get(row.professional_id) || 'Profissional',
      date: toLocalDateStr(row.starts_at),
      time: toLocalTimeStr(row.starts_at),
      durationMin: totalDuration,
      price: Number(row.total_amount) || 0,
      status: APPOINTMENT_STATUS_TO_UI[row.status] || 'Pendente',
      paymentMethod: payment ? PAYMENT_METHOD_TO_UI[payment.method] : 'Pix',
      paymentStatus: payment ? PAYMENT_STATUS_TO_UI[payment.status] : 'Pendente',
      notes: row.customer_notes || undefined,
    };
  });
}

export function mapDbProducts(
  rows: DbProduct[],
  categories: DbProductCategory[]
): ProductItem[] {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  return rows.map((row) => {
    const category = mapProductCategory(row.category_id ? catMap.get(row.category_id) : null);
    return {
      id: row.id,
      name: row.name,
      category,
      brand: '',
      description: row.description || '',
      costPrice: 0,
      salePrice: Number(row.price) || 0,
      stock: Number(row.stock_quantity) || 0,
      minStock: 3,
      sku: row.sku || '',
      imageUrl: row.image_url || undefined,
      bottleStyle: bottleForCategory(category),
      featured: false,
      active: row.is_active !== false,
    };
  });
}

export function mapDbStockMovements(
  rows: DbInventoryMovement[],
  products: DbProduct[],
  profiles: DbProfile[]
): StockMovement[] {
  const prodMap = new Map(products.map((p) => [p.id, p.name]));
  const profMap = new Map(profiles.map((p) => [p.id, p.full_name || 'Equipe']));
  return rows.map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: prodMap.get(row.product_id) || 'Produto',
    type: row.quantity_delta > 0 ? 'Entrada' : row.quantity_delta < 0 ? 'Saída' : 'Ajuste',
    quantity: Math.abs(Number(row.quantity_delta) || 0),
    reason: row.reason || 'Movimentação registrada',
    date: toLocalDateStr(row.created_at),
    user: (row.created_by && profMap.get(row.created_by)) || 'Administração',
  }));
}

export function mapDbTransactions(
  payments: DbPayment[],
  expenses: DbExpense[],
  commissions: DbCommission[]
): FinancialTransaction[] {
  const payTx: FinancialTransaction[] = payments.map((p) => ({
    id: `pay:${p.id}`,
    type: p.status === 'refunded' ? 'Saída' : 'Entrada',
    category: p.status === 'refunded' ? 'Estorno' : 'Serviços',
    description: p.external_reference || (p.appointment_id ? 'Pagamento de agendamento' : 'Pagamento registrado'),
    amount: Number(p.amount) || 0,
    date: toLocalDateStr(p.paid_at || p.created_at),
    paymentMethod: PAYMENT_METHOD_TO_UI[p.method] || 'Outro',
    status: PAYMENT_STATUS_TO_UI[p.status] || 'Pendente',
    accountType: p.status === 'paid' ? 'Liquidado' : 'Receber',
  }));

  const expTx: FinancialTransaction[] = expenses.map((e) => ({
    id: `exp:${e.id}`,
    type: 'Saída',
    expenseKind: 'Variável',
    category: e.category || 'Despesa',
    description: e.description,
    amount: Number(e.amount) || 0,
    date: e.incurred_on,
    paymentMethod: 'Pix',
    status: 'Confirmado',
    accountType: 'Liquidado',
  }));

  const commTx: FinancialTransaction[] = commissions
    .filter((c) => c.status !== 'cancelled')
    .map((c) => ({
      id: `com:${c.id}`,
      type: 'Saída',
      expenseKind: 'Comissão',
      category: 'Comissões',
      description: `Comissão (${Number(c.rate) || 0}%)`,
      amount: Number(c.commission_amount) || 0,
      date: toLocalDateStr(c.created_at),
      paymentMethod: 'Transferência',
      status: c.status === 'paid' ? 'Confirmado' : 'Pendente',
      accountType: c.status === 'paid' ? 'Liquidado' : 'Pagar',
    }));

  return [...payTx, ...expTx, ...commTx].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function mapDbTimeBlocks(rows: DbBlockedTime[]): TimeBlock[] {
  return rows.map((row) => ({
    id: row.id,
    professionalId: row.professional_id,
    date: toLocalDateStr(row.starts_at),
    startTime: toLocalTimeStr(row.starts_at),
    endTime: toLocalTimeStr(row.ends_at),
    reason: row.reason || 'Horário bloqueado',
  }));
}

export function mapDbNotifications(
  rows: DbNotification[],
  currentRole: DbProfile['role'] | null
): NotificationItem[] {
  const audience: NotificationItem['audience'] =
    currentRole === 'professional'
      ? 'pro'
      : currentRole === 'admin' || currentRole === 'manager'
      ? 'admin'
      : 'client';
  return rows.map((row) => ({
    id: row.id,
    audience,
    professionalId: audience === 'pro' ? row.user_id : undefined,
    title: row.title,
    message: row.body,
    date: toLocalDateStr(row.created_at),
    read: Boolean(row.read_at),
  }));
}

export function mapDbSocialLinks(rows: DbSocialLink[]): SocialNetworkItem[] {
  return [...rows]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((row, idx) => ({
      id: row.id,
      name: row.label,
      icon: mapSocialIcon(row.icon, row.url),
      handle: extractHandle(row.url, row.label),
      url: row.url,
      active: row.is_active !== false,
      order: row.sort_order ?? idx + 1,
    }));
}

export function mapDbSalonSettings(rows: DbSalonSettings[]): SalonSettings {
  const row = rows[0];
  if (!row) return { ...NEUTRAL_SALON_SETTINGS };
  return {
    ...NEUTRAL_SALON_SETTINGS,
    name: row.salon_name || NEUTRAL_SALON_SETTINGS.name,
    logoDataUrl: row.logo_url || undefined,
    phone: row.phone || '',
    whatsapp: row.phone || '',
    address: row.address || '',
    bookingAdvanceHours: Math.max(0, Math.round((row.booking_lead_time_minutes || 0) / 60)),
  };
}

export function mapDbAdminUsers(profiles: DbProfile[]): AdminUser[] {
  const roleLabel = (role: DbProfile['role']): AdminRole =>
    role === 'admin' ? 'Proprietário' : role === 'manager' ? 'Gerente' : 'Recepcionista';
  return profiles
    .filter((p) => p.role === 'admin' || p.role === 'manager')
    .map((p) => ({
      id: p.id,
      name: p.full_name || 'Administrador',
      email: '',
      role: roleLabel(p.role),
      active: p.is_active !== false,
      lastAccess: toLocalDateStr(p.updated_at || p.created_at),
    }));
}

export interface RevenueSeriesPoint {
  month: string;
  faturamento: number;
  despesas: number;
  atendimentos: number;
}

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/**
 * Calcula série mensal real (últimos 6 meses) a partir das transações e agendamentos carregados.
 */
export function buildMonthlyRevenueSeries(
  transactions: FinancialTransaction[],
  appointments: Appointment[]
): RevenueSeriesPoint[] {
  const now = new Date();
  const buckets: { key: string; label: string; faturamento: number; despesas: number; atendimentos: number }[] = [];

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    buckets.push({
      key,
      label: MONTH_LABELS[d.getMonth()],
      faturamento: 0,
      despesas: 0,
      atendimentos: 0,
    });
  }

  const bucketMap = new Map(buckets.map((b) => [b.key, b]));

  for (const tx of transactions) {
    const key = (tx.date || '').slice(0, 7);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    if (tx.type === 'Entrada' && tx.status === 'Confirmado') {
      bucket.faturamento += Number(tx.amount) || 0;
    } else if (tx.type === 'Saída') {
      bucket.despesas += Number(tx.amount) || 0;
    }
  }

  for (const apt of appointments) {
    const key = (apt.date || '').slice(0, 7);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    if (apt.status !== 'Cancelado') {
      bucket.atendimentos += 1;
    }
  }

  return buckets.map(({ label, faturamento, despesas, atendimentos }) => ({
    month: label,
    faturamento: Math.round(faturamento * 100) / 100,
    despesas: Math.round(despesas * 100) / 100,
    atendimentos,
  }));
}
