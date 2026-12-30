export type ServiceCategory =
  | 'Cabelos'
  | 'Unhas'
  | 'Estética'
  | 'Sobrancelhas'
  | 'Maquiagem'
  | 'Spa';

export type ProductCategory =
  | 'Shampoo'
  | 'Máscaras'
  | 'Óleos Capilares'
  | 'Finalizadores'
  | 'Skincare'
  | 'Kits';

export type PaymentMethod = string;

export type PaymentStatus = 'Pendente' | 'Confirmado';

export type AppointmentStatus =
  | 'Pendente'
  | 'Confirmado'
  | 'Concluído'
  | 'Cancelado';

export type AdminRole = 'Proprietário' | 'Gerente' | 'Recepcionista';

export interface ServiceItem {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  price: number;
  promoPrice?: number;
  durationMin: number;
  featured: boolean;
  isPromo: boolean;
  active?: boolean;
  imageUrl?: string;
  artworkVariant: 'hair' | 'nails' | 'facial' | 'brows' | 'makeup' | 'spa';
}

export interface Professional {
  id: string;
  name: string;
  email: string;
  password?: string;
  roleTitle: string;
  bio: string;
  specialties: ServiceCategory[];
  serviceIds: string[];
  workDays: string[];
  workHours: string;
  commissionRate: number; // %
  monthlyGoal: number; // R$
  rating: number;
  completedCount: number;
  phone: string;
  imageUrl?: string;
  coverUrl?: string;
  accentHue?: string;
  active: boolean;
}

export interface ClientItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  since: string;
  loyaltyPoints: number;
  preferences: string;
  notes: string;
  totalSpent: number;
  visits: number;
  imageUrl?: string;
  coverUrl?: string;
  bio?: string;
  preferredPaymentMethod?: PaymentMethod;
  notifyWhatsapp?: boolean;
  notifyEmail?: boolean;
  notifyPush?: boolean;
  active?: boolean;
}

export interface RescheduleRequest {
  requestedDate: string; // YYYY-MM-DD
  requestedTime: string; // HH:mm
  reason?: string;
  status: 'Pendente' | 'Aprovada' | 'Recusada';
  requestedAt: string;
}

export interface Appointment {
  id: string;
  clientId: string;
  clientName: string;
  clientPhone?: string;
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMin: number;
  price: number;
  status: AppointmentStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  notes?: string;
  couponCode?: string;
  rating?: number;
  rescheduleRequest?: RescheduleRequest;
}

export interface ProductItem {
  id: string;
  name: string;
  category: ProductCategory;
  brand: string;
  description: string;
  costPrice: number;
  salePrice: number;
  stock: number;
  minStock: number;
  sku: string;
  imageUrl?: string;
  bottleStyle: 'shampoo' | 'mask' | 'oil' | 'serum' | 'spray' | 'kit';
  featured: boolean;
  active?: boolean;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'Entrada' | 'Saída' | 'Ajuste';
  quantity: number;
  reason: string;
  date: string;
  user: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface ClientOrder {
  id: string;
  clientId: string;
  date: string;
  items: { productId: string; name: string; quantity: number; price: number }[];
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  status: 'Pendente' | 'Confirmado' | 'Entregue';
  couponCode?: string;
}

export interface PromotionCoupon {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'fixed';
  value: number;
  minPurchase: number;
  validUntil: string;
  active: boolean;
  bannerTone: 'gold' | 'obsidian' | 'champagne';
}

export type BannerSection = 'home' | 'loja' | 'servicos';

export interface BannerItem {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaRoute: string;
  order: number;
  active: boolean;
  imageUrl?: string;
  theme: 'silk-gold' | 'velvet-dark' | 'champagne-glow';
  section?: BannerSection;
}

export interface MiniStoreCategory {
  id: string;
  storeId: string;
  name: string;
  active: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface MiniStore {
  id: string;
  name: string;
  slug: string;
  description: string;
  bannerUrl?: string;
  coverUrl?: string;
  categories: string[];
  active: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface MiniStoreProduct {
  id: string;
  storeId: string;
  categoryId?: string;
  category: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  active: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  category: 'Cabelos' | 'Unhas' | 'Estética' | 'Espaço' | 'Produtos';
  imageUrl?: string;
  dataUrl?: string;
  createdAt: string;
  featured: boolean;
}

export interface FinancialTransaction {
  id: string;
  type: 'Entrada' | 'Saída';
  expenseKind?: 'Fixa' | 'Variável' | 'Comissão' | 'Fornecedor';
  category: string;
  description: string;
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  dueDate?: string;
  accountType?: 'Pagar' | 'Receber' | 'Liquidado';
}

export interface PaymentMethodConfig {
  id: string;
  method: PaymentMethod;
  description?: string;
  enabled: boolean;
  feePercent: number;
  instructions: string;
  usage: 'ambos' | 'loja' | 'servicos';
}

export type SocialIconKey =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'youtube'
  | 'whatsapp'
  | 'linkedin'
  | 'globe';

export interface SocialNetworkItem {
  id: string;
  name: string;
  icon: SocialIconKey;
  handle: string;
  url: string;
  imageUrl?: string;
  active: boolean;
  order: number;
}

export interface DayOffRequest {
  id: string;
  professionalId: string;
  professionalName: string;
  date: string;
  reason: string;
  status: 'Pendente' | 'Aprovada' | 'Recusada';
  createdAt: string;
}

export interface TimeBlock {
  id: string;
  professionalId: string;
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
}

export interface NotificationItem {
  id: string;
  audience: 'client' | 'pro' | 'admin' | 'all';
  professionalId?: string;
  title: string;
  message: string;
  date: string;
  read: boolean;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  lastAccess: string;
}

export interface SalonSettings {
  name: string;
  tagline: string;
  logoDataUrl?: string;
  coverDataUrl?: string;
  primaryColor: string;
  accentColor: string;
  address: string;
  neighborhood: string;
  cityState: string;
  phone: string;
  whatsapp: string;
  email: string;
  hoursWeek: string;
  hoursSaturday: string;
  hoursSunday: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  cancellationPolicy: string;
  bookingAdvanceHours: number;
  autoConfirmBooking: boolean;
  notifyEmail: boolean;
  notifyWhatsapp: boolean;
  notifyPush: boolean;
  cartEnabled?: boolean;
  orderNotes?: string;
  idleTimeoutMinutes?: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'gold' | 'success' | 'warning' | 'danger';
}
