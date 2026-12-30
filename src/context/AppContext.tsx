import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  initialAdminUsers,
  initialAppointments,
  initialBanners,
  initialClients,
  initialCoupons,
  initialDayOffRequests,
  initialGallery,
  initialNotifications,
  initialOrders,
  initialPaymentMethods,
  initialProducts,
  initialProfessionals,
  initialServices,
  initialSettings,
  initialSocialNetworks,
  initialStockMovements,
  initialTimeBlocks,
  initialTransactions,
  getTodayISO,
} from '../data/seedData';
import {
  AdminUser,
  Appointment,
  BannerItem,
  CartItem,
  ClientItem,
  ClientOrder,
  DayOffRequest,
  FinancialTransaction,
  GalleryItem,
  NotificationItem,
  PaymentMethod,
  PaymentMethodConfig,
  ProductItem,
  Professional,
  PromotionCoupon,
  SalonSettings,
  ServiceItem,
  SocialNetworkItem,
  StockMovement,
  TimeBlock,
  ToastMessage,
} from '../types';
import { isSlotBlocked } from '../utils/scheduling';
import { useSupabase } from './SupabaseContext';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  APPOINTMENT_STATUS_TO_DB,
  PAYMENT_METHOD_TO_DB,
} from '../lib/supabaseSchema';
import {
  appointmentsRepo,
  blockedTimesRepo,
  expensesRepo,
  inventoryMovementsRepo,
  notificationsRepo,
  paymentsRepo,
  productsRepo,
  professionalAuthRepo,
  professionalDetailsRepo,
  profilesRepo,
  salonSettingsRepo,
  servicesRepo,
  socialLinksRepo,
} from '../lib/supabaseService';
import {
  DB_ENUM_PAYMENT_METHODS,
  mapDbAdminUsers,
  mapDbAppointments,
  mapDbClients,
  mapDbNotifications,
  mapDbProducts,
  mapDbProfessionals,
  mapDbSalonSettings,
  mapDbServices,
  mapDbSocialLinks,
  mapDbStockMovements,
  mapDbTimeBlocks,
  mapDbTransactions,
} from '../lib/supabaseMappers';
import { validateUUID } from '../lib/security';

const STORAGE_KEY = 'beleza_estilo_fase1_v2';
const PREFS_KEY = 'beleza_estilo_prefs_v1';

interface UiPreferences {
  favoriteServiceIds: string[];
  favoriteProductIds: string[];
  favoriteProIds: string[];
}

interface PersistedState extends UiPreferences {
  services: ServiceItem[];
  professionals: Professional[];
  clients: ClientItem[];
  appointments: Appointment[];
  products: ProductItem[];
  stockMovements: StockMovement[];
  orders: ClientOrder[];
  coupons: PromotionCoupon[];
  banners: BannerItem[];
  gallery: GalleryItem[];
  transactions: FinancialTransaction[];
  paymentMethods: PaymentMethodConfig[];
  dayOffRequests: DayOffRequest[];
  timeBlocks: TimeBlock[];
  notifications: NotificationItem[];
  adminUsers: AdminUser[];
  settings: SalonSettings;
  socialNetworks: SocialNetworkItem[];
}

const defaultPersisted: PersistedState = {
  services: initialServices,
  professionals: initialProfessionals,
  clients: initialClients,
  appointments: initialAppointments,
  products: initialProducts,
  stockMovements: initialStockMovements,
  orders: initialOrders,
  coupons: initialCoupons,
  banners: initialBanners,
  gallery: initialGallery,
  transactions: initialTransactions,
  paymentMethods: initialPaymentMethods,
  dayOffRequests: initialDayOffRequests,
  timeBlocks: initialTimeBlocks,
  notifications: initialNotifications,
  adminUsers: initialAdminUsers,
  settings: initialSettings,
  socialNetworks: initialSocialNetworks,
  favoriteServiceIds: [],
  favoriteProductIds: [],
  favoriteProIds: [],
};

function loadPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return { favoriteServiceIds: [], favoriteProductIds: [], favoriteProIds: [] };
    }
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      favoriteServiceIds: Array.isArray(parsed.favoriteServiceIds) ? parsed.favoriteServiceIds : [],
      favoriteProductIds: Array.isArray(parsed.favoriteProductIds) ? parsed.favoriteProductIds : [],
      favoriteProIds: Array.isArray(parsed.favoriteProIds) ? parsed.favoriteProIds : [],
    };
  } catch {
    return { favoriteServiceIds: [], favoriteProductIds: [], favoriteProIds: [] };
  }
}

function loadOfflineState(): PersistedState {
  if (isSupabaseConfigured) {
    // Em modo Supabase real, localStorage guarda APENAS preferências locais de favoritos.
    return {
      ...defaultPersisted,
      services: [],
      professionals: [],
      clients: [],
      appointments: [],
      products: [],
      stockMovements: [],
      orders: [],
      coupons: [],
      banners: [],
      gallery: [],
      transactions: [],
      paymentMethods: DB_ENUM_PAYMENT_METHODS,
      dayOffRequests: [],
      timeBlocks: [],
      notifications: [],
      adminUsers: [],
      socialNetworks: [],
      ...loadPreferences(),
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('beleza_estilo_fase1_v1');
    if (!raw) return defaultPersisted;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ...defaultPersisted,
      ...parsed,
      favoriteServiceIds: Array.isArray(parsed.favoriteServiceIds) ? parsed.favoriteServiceIds : [],
      favoriteProductIds: Array.isArray(parsed.favoriteProductIds) ? parsed.favoriteProductIds : [],
      favoriteProIds: Array.isArray(parsed.favoriteProIds) ? parsed.favoriteProIds : [],
    };
  } catch {
    return defaultPersisted;
  }
}

function isRpcMissingError(code?: string, httpStatus?: number): boolean {
  return code === 'PGRST202' || code === '42883' || httpStatus === 404;
}

function combineLocalDateAndTimeToISO(date: string, time: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTodayISO();
  const safeTime = /^\d{2}:\d{2}$/.test(time) ? time : '09:00';
  const dt = new Date(`${safeDate}T${safeTime}:00`);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString();
  return dt.toISOString();
}

export interface AuthenticatedSessionUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  roleTitle?: string;
  adminRole?: AdminUser['role'];
}

interface AppContextValue extends PersistedState {
  // Auth state per independent area
  currentClientId: string | null;
  currentProId: string | null;
  currentAdminId: string | null;
  loginClient: (emailOrId?: string) => void;
  loginClientSession: (user: AuthenticatedSessionUser) => void;
  registerClient: (data: { name: string; email: string; phone: string }) => void;
  logoutClient: () => void;
  loginPro: (proId: string) => void;
  loginProSession: (user: AuthenticatedSessionUser) => void;
  logoutPro: () => void;
  loginAdmin: (adminId: string) => void;
  loginAdminSession: (user: AuthenticatedSessionUser) => void;
  logoutAdmin: () => void;

  // Cart
  cart: CartItem[];
  addToCart: (productId: string, qty?: number) => void;
  updateCartQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  checkoutCart: (paymentMethod: PaymentMethod, couponCode?: string) => ClientOrder | null;

  // Appointments
  createAppointment: (apt: Omit<Appointment, 'id'>) => Promise<Appointment | null>;
  updateAppointment: (id: string, patch: Partial<Appointment>) => void;
  deleteAppointment: (id: string) => void;
  requestReschedule: (id: string, requestedDate: string, requestedTime: string, reason?: string) => boolean;
  respondReschedule: (id: string, decision: 'Aprovada' | 'Recusada') => boolean;

  // Clients
  createClient: (client: Omit<ClientItem, 'id' | 'totalSpent' | 'visits' | 'since'>) => void;
  updateClient: (id: string, patch: Partial<ClientItem>) => void;
  deleteClient: (id: string) => void;

  // Professionals
  createProfessional: (pro: Omit<Professional, 'id' | 'completedCount' | 'rating'>) => void;
  updateProfessional: (id: string, patch: Partial<Professional>) => void;
  deleteProfessional: (id: string) => void;

  // Services
  createService: (srv: Omit<ServiceItem, 'id'>) => void;
  updateService: (id: string, patch: Partial<ServiceItem>) => void;
  deleteService: (id: string) => void;

  // Products & Stock
  createProduct: (prd: Omit<ProductItem, 'id'>) => void;
  updateProduct: (id: string, patch: Partial<ProductItem>) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (productId: string, type: 'Entrada' | 'Saída' | 'Ajuste', qty: number, reason: string) => void;

  // Banners & Gallery
  createBanner: (bnr: Omit<BannerItem, 'id'>) => void;
  updateBanner: (id: string, patch: Partial<BannerItem>) => void;
  deleteBanner: (id: string) => void;
  reorderBanner: (id: string, direction: 'up' | 'down') => void;
  addGalleryItems: (items: Omit<GalleryItem, 'id' | 'createdAt'>[]) => void;
  updateGalleryItem: (id: string, patch: Partial<GalleryItem>) => void;
  deleteGalleryItem: (id: string) => void;

  // Coupons
  createCoupon: (c: Omit<PromotionCoupon, 'id'>) => void;
  updateCoupon: (id: string, patch: Partial<PromotionCoupon>) => void;
  deleteCoupon: (id: string) => void;

  // Finance & Payments
  createTransaction: (tx: Omit<FinancialTransaction, 'id'>) => void;
  updateTransaction: (id: string, patch: Partial<FinancialTransaction>) => void;
  deleteTransaction: (id: string) => void;
  createPaymentMethod: (pm: Omit<PaymentMethodConfig, 'id'>) => void;
  updatePaymentMethod: (idOrMethod: string, patch: Partial<PaymentMethodConfig>) => void;
  deletePaymentMethod: (id: string) => void;

  // Social Networks
  createSocialNetwork: (item: Omit<SocialNetworkItem, 'id'>) => void;
  updateSocialNetwork: (id: string, patch: Partial<SocialNetworkItem>) => void;
  deleteSocialNetwork: (id: string) => void;
  reorderSocialNetwork: (id: string, direction: 'up' | 'down') => void;

  // Day offs & Time blocks
  createDayOffRequest: (req: Omit<DayOffRequest, 'id' | 'status' | 'createdAt'>) => void;
  updateDayOffStatus: (id: string, status: DayOffRequest['status']) => void;
  createTimeBlock: (blk: Omit<TimeBlock, 'id'>) => void;
  deleteTimeBlock: (id: string) => void;

  // Notifications
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (audience: 'client' | 'pro' | 'admin') => void;

  // Admin Users & Settings
  createAdminUser: (u: Omit<AdminUser, 'id' | 'lastAccess'>) => void;
  updateAdminUser: (id: string, patch: Partial<AdminUser>) => void;
  deleteAdminUser: (id: string) => void;
  updateSettings: (patch: Partial<SalonSettings>) => void;
  resetDemoData: () => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (title: string, description?: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Favorites
  toggleFavoriteService: (id: string) => void;
  toggleFavoriteProduct: (id: string) => void;
  toggleFavoritePro: (id: string) => void;

  // Computed helpers
  currentClient: ClientItem | undefined;
  currentPro: Professional | undefined;
  currentAdmin: AdminUser | undefined;
  cartCount: number;
}

const AppContext = createContext<AppContextValue | null>(null);

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const sb = useSupabase();
  const [localState, setLocalState] = useState<PersistedState>(loadOfflineState);
  const [prefs, setPrefs] = useState<UiPreferences>(loadPreferences);
  const [currentClientId, setCurrentClientId] = useState<string | null>(null);
  const [currentProId, setCurrentProId] = useState<string | null>(null);
  const [currentAdminId, setCurrentAdminId] = useState<string | null>(null);
  const [authClient, setAuthClient] = useState<ClientItem | null>(null);
  const [authPro, setAuthPro] = useState<Professional | null>(null);
  const [authAdmin, setAuthAdmin] = useState<AdminUser | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Persistir SOMENTE preferências locais de favoritos quando Supabase estiver configurado.
  useEffect(() => {
    try {
      if (sb.configured) {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(localState));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [sb.configured, prefs, localState]);

  // Sincronizar IDs autenticados da área ativa com a sessão real do Supabase
  useEffect(() => {
    if (!sb.configured) return;
    if (!sb.session?.user?.id || !sb.profile) {
      setCurrentClientId(null);
      setCurrentProId(null);
      setCurrentAdminId(null);
      setAuthClient(null);
      setAuthPro(null);
      setAuthAdmin(null);
      return;
    }
    const u = sb.session.user;
    const p = sb.profile;
    if (p.role === 'client') {
      setCurrentClientId(p.id);
      setAuthClient({
        id: p.id,
        name: p.full_name || 'Cliente',
        email: u.email || '',
        phone: p.phone || '',
        birthDate: '',
        since: String(new Date(p.created_at).getFullYear()),
        loyaltyPoints: 0,
        preferences: '',
        notes: '',
        totalSpent: 0,
        visits: 0,
        imageUrl: p.avatar_url || undefined,
        active: p.is_active !== false,
      });
      setCurrentProId(null);
      setCurrentAdminId(null);
    } else if (p.role === 'professional') {
      setCurrentProId(p.id);
      setAuthPro({
        id: p.id,
        name: p.full_name || 'Profissional',
        email: u.email || '',
        roleTitle: 'Profissional',
        bio: '',
        specialties: [],
        serviceIds: [],
        workDays: ['Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
        workHours: '09:00 – 19:00',
        commissionRate: 0,
        monthlyGoal: 0,
        rating: 5,
        completedCount: 0,
        phone: p.phone || '',
        imageUrl: p.avatar_url || undefined,
        active: p.is_active !== false,
      });
      setCurrentClientId(null);
      setCurrentAdminId(null);
    } else if (p.role === 'admin' || p.role === 'manager') {
      setCurrentAdminId(p.id);
      setAuthAdmin({
        id: p.id,
        name: p.full_name || 'Administrador',
        email: u.email || '',
        role: p.role === 'admin' ? 'Proprietário' : 'Gerente',
        active: p.is_active !== false,
        lastAccess: 'Agora',
      });
      setCurrentClientId(null);
      setCurrentProId(null);
    }
  }, [sb.configured, sb.session, sb.profile]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'gold') => {
      const id = uid('tst');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Hidratação real a partir de SupabaseContext.data (sem seedData nem localStorage operacional)
  const effectiveState = useMemo<PersistedState>(() => {
    if (!sb.configured) return localState;

    const services = mapDbServices(sb.data.services, sb.data.service_categories);
    const professionals = mapDbProfessionals(
      sb.data.profiles,
      sb.data.professional_details,
      sb.data.working_hours,
      sb.data.professional_services,
      sb.data.appointments
    );
    const clients = mapDbClients(sb.data.profiles, sb.data.appointments);
    const appointments = mapDbAppointments(
      sb.data.appointments,
      sb.data.appointment_services,
      sb.data.payments,
      professionals
    );
    const products = mapDbProducts(sb.data.products, sb.data.product_categories);
    const stockMovements = mapDbStockMovements(
      sb.data.inventory_movements,
      sb.data.products,
      sb.data.profiles
    );
    const transactions = mapDbTransactions(
      sb.data.payments,
      sb.data.expenses,
      sb.data.commissions
    );
    const timeBlocks = mapDbTimeBlocks(sb.data.blocked_times);
    const notifications = mapDbNotifications(sb.data.notifications, sb.role);
    const socialNetworks = mapDbSocialLinks(sb.data.social_links);
    const settings = mapDbSalonSettings(sb.data.salon_settings);
    const adminUsers = mapDbAdminUsers(sb.data.profiles);

    return {
      services,
      professionals,
      clients,
      appointments,
      products,
      stockMovements,
      orders: [], // Tabela dedicada de pedidos não existe no SQL oficial atual
      coupons: [], // Tabela dedicada de cupons não existe no SQL oficial atual
      banners: [], // Banners reais são carregados de `vitrine_banners` via MiniStoreContext
      gallery: [], // Tabela dedicada de galeria não existe no SQL oficial atual
      transactions,
      paymentMethods: DB_ENUM_PAYMENT_METHODS,
      dayOffRequests: [], // Tabela dedicada de folgas não existe no SQL oficial atual; use blocked_times
      timeBlocks,
      notifications,
      adminUsers,
      settings,
      socialNetworks,
      favoriteServiceIds: prefs.favoriteServiceIds,
      favoriteProductIds: prefs.favoriteProductIds,
      favoriteProIds: prefs.favoriteProIds,
    };
  }, [sb.configured, sb.data, sb.role, localState, prefs]);

  const warnUnsupportedTable = useCallback(
    (resourceLabel: string) => {
      pushToast(
        'Recurso aguardando migração no banco',
        `${resourceLabel} não possui tabela dedicada no schema Supabase atual.`,
        'warning'
      );
    },
    [pushToast]
  );

  // Auth handlers
  const loginClientSession = useCallback(
    (user: AuthenticatedSessionUser) => {
      const existing = effectiveState.clients.find(
        (c) => c.id === user.id || (user.email && c.email && c.email.toLowerCase() === user.email.toLowerCase())
      );
      const resolved: ClientItem = existing || {
        id: user.id,
        name: user.name || 'Cliente',
        email: user.email,
        phone: user.phone || '',
        birthDate: '',
        since: String(new Date().getFullYear()),
        loyaltyPoints: 0,
        preferences: '',
        notes: '',
        totalSpent: 0,
        visits: 0,
      };
      setAuthClient(resolved);
      setCurrentClientId(resolved.id);
      setAuthPro(null);
      setCurrentProId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
    },
    [effectiveState.clients]
  );

  const loginClient = useCallback(
    (emailOrId?: string) => {
      if (sb.configured) return; // Autenticação real ocorre exclusivamente via Supabase Auth
      if (!emailOrId) return;
      const clean = emailOrId.trim().toLowerCase();
      const found = localState.clients.find(
        (c) => c.id === emailOrId || (c.email && c.email.toLowerCase() === clean)
      );
      if (!found) return;
      setAuthClient(found);
      setCurrentClientId(found.id);
      setAuthPro(null);
      setCurrentProId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
      pushToast('Bem-vinda de volta', `Sessão iniciada como ${found.name}.`, 'success');
    },
    [sb.configured, localState.clients, pushToast]
  );

  const registerClient = useCallback(
    (data: { name: string; email: string; phone: string }) => {
      if (sb.configured) {
        pushToast('Use o cadastro autenticado', 'Crie sua conta com e-mail e senha na área de login.', 'warning');
        return;
      }
      const newClient: ClientItem = {
        id: uid('cli'),
        name: data.name,
        email: data.email,
        phone: data.phone,
        birthDate: '',
        since: String(new Date().getFullYear()),
        loyaltyPoints: 50,
        preferences: '',
        notes: 'Cadastro realizado via aplicativo.',
        totalSpent: 0,
        visits: 0,
      };
      setLocalState((prev) => ({ ...prev, clients: [newClient, ...prev.clients] }));
      setAuthClient(newClient);
      setCurrentClientId(newClient.id);
      pushToast('Conta criada com sucesso', 'Você ganhou 50 pontos de boas-vindas!', 'success');
    },
    [sb.configured, pushToast]
  );

  const logoutClient = useCallback(() => {
    setAuthClient(null);
    setCurrentClientId(null);
    pushToast('Sessão encerrada', 'Você saiu da Área do Cliente.', 'gold');
  }, [pushToast]);

  const loginProSession = useCallback(
    (user: AuthenticatedSessionUser) => {
      const existing = effectiveState.professionals.find((p) => p.id === user.id);
      const resolved: Professional = existing || {
        id: user.id,
        name: user.name || 'Profissional',
        email: user.email,
        roleTitle: user.roleTitle || 'Profissional',
        bio: '',
        specialties: [],
        serviceIds: [],
        workDays: ['Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
        workHours: '09:00 – 19:00',
        commissionRate: 0,
        monthlyGoal: 0,
        rating: 5,
        completedCount: 0,
        phone: user.phone || '',
        active: true,
      };
      setAuthPro(resolved);
      setCurrentProId(resolved.id);
      setAuthClient(null);
      setCurrentClientId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
    },
    [effectiveState.professionals]
  );

  const loginPro = useCallback(
    (proId: string) => {
      if (sb.configured) return;
      const pro = localState.professionals.find((p) => p.id === proId);
      if (!pro) return;
      setAuthPro(pro);
      setCurrentProId(pro.id);
      pushToast('Portal do Profissional', `Olá, ${pro.name}.`, 'success');
    },
    [sb.configured, localState.professionals, pushToast]
  );

  const logoutPro = useCallback(() => {
    setAuthPro(null);
    setCurrentProId(null);
    pushToast('Sessão profissional encerrada', undefined, 'gold');
  }, [pushToast]);

  const loginAdminSession = useCallback((user: AuthenticatedSessionUser) => {
    const resolved: AdminUser = {
      id: user.id,
      name: user.name || 'Administrador',
      email: user.email,
      role: user.adminRole || 'Proprietário',
      active: true,
      lastAccess: 'Agora',
    };
    setAuthAdmin(resolved);
    setCurrentAdminId(resolved.id);
    setAuthClient(null);
    setCurrentClientId(null);
    setAuthPro(null);
    setCurrentProId(null);
  }, []);

  const loginAdmin = useCallback(
    (adminId: string) => {
      if (sb.configured) return;
      const adm = localState.adminUsers.find((u) => u.id === adminId);
      if (!adm) return;
      setAuthAdmin(adm);
      setCurrentAdminId(adm.id);
      pushToast('Painel Administrativo', `Acesso concedido para ${adm.name}.`, 'success');
    },
    [sb.configured, localState.adminUsers, pushToast]
  );

  const logoutAdmin = useCallback(() => {
    setAuthAdmin(null);
    setCurrentAdminId(null);
    pushToast('Sessão administrativa encerrada', undefined, 'gold');
  }, [pushToast]);

  // Cart (local UI cart until order checkout; checkout honestly flags missing orders table in Supabase mode)
  const addToCart = useCallback(
    (productId: string, qty = 1) => {
      const product = effectiveState.products.find((p) => p.id === productId);
      if (!product) return;
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === productId);
        if (existing) {
          return prev.map((i) =>
            i.productId === productId ? { ...i, quantity: Math.min(product.stock, i.quantity + qty) } : i
          );
        }
        return [...prev, { productId, quantity: Math.min(Math.max(1, product.stock), qty) }];
      });
      pushToast('Adicionado ao carrinho', product.name, 'gold');
    },
    [effectiveState.products, pushToast]
  );

  const updateCartQty = useCallback((productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, quantity: qty } : i)));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const checkoutCart = useCallback(
    (paymentMethod: PaymentMethod, couponCode?: string): ClientOrder | null => {
      if (cart.length === 0) return null;
      if (sb.configured) {
        warnUnsupportedTable('Finalização de pedidos online');
        return null;
      }
      const items = cart
        .map((c) => {
          const p = localState.products.find((pr) => pr.id === c.productId);
          return p ? { productId: p.id, name: p.name, quantity: c.quantity, price: p.salePrice } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const subtotal = items.reduce((acc, it) => acc + it.price * it.quantity, 0);
      let discount = 0;
      const coupon = localState.coupons.find(
        (cp) => cp.active && cp.code.toUpperCase() === (couponCode || '').trim().toUpperCase()
      );
      if (coupon && subtotal >= coupon.minPurchase) {
        discount = coupon.discountType === 'percent' ? (subtotal * coupon.value) / 100 : coupon.value;
      }
      const total = Math.max(0, subtotal - discount);
      const order: ClientOrder = {
        id: `PED-${Math.floor(1050 + Math.random() * 8900)}`,
        clientId: currentClientId || '',
        date: getTodayISO(),
        items,
        subtotal,
        discount,
        total,
        paymentMethod,
        status: 'Confirmado',
        couponCode: coupon?.code,
      };
      setLocalState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
        products: prev.products.map((p) => {
          const bought = cart.find((c) => c.productId === p.id);
          return bought ? { ...p, stock: Math.max(0, p.stock - bought.quantity) } : p;
        }),
      }));
      setCart([]);
      pushToast('Pedido registrado', `Código ${order.id}.`, 'success');
      return order;
    },
    [cart, sb.configured, warnUnsupportedTable, localState.products, localState.coupons, currentClientId, pushToast]
  );

  // Appointments — real Supabase RPC (`create_secure_appointment`) with honest error handling
  const createAppointment = useCallback(
    async (apt: Omit<Appointment, 'id'>): Promise<Appointment | null> => {
      if (isSlotBlocked(apt.time, apt.date, apt.professionalId, effectiveState.appointments, effectiveState.timeBlocks)) {
        pushToast(
          'Horário indisponível',
          `O horário ${apt.time} em ${apt.date} já está reservado ou bloqueado para este profissional.`,
          'warning'
        );
        return null;
      }

      if (sb.configured) {
        if (!sb.session?.user?.id) {
          pushToast(
            'Entre na sua conta',
            'Faça login para concluir seu agendamento com segurança.',
            'warning'
          );
          return null;
        }
        const startsAt = combineLocalDateAndTimeToISO(apt.date, apt.time);
        const customerUuid = validateUUID(apt.clientId) ? apt.clientId : null;
        const rpcRes = await appointmentsRepo.createSecure({
          professionalId: apt.professionalId,
          serviceIds: [apt.serviceId],
          startsAt,
          customerNotes: apt.notes || null,
          customerName: apt.clientName,
          customerPhone: apt.clientPhone || null,
          customerId: sb.role === 'client' ? sb.session.user.id : customerUuid,
        });

        if (rpcRes.error || !rpcRes.data) {
          const msg = isRpcMissingError(rpcRes.error?.code, rpcRes.error?.httpStatus)
            ? 'Função create_secure_appointment ainda não aplicada no Supabase.'
            : rpcRes.error?.safeMessage || 'Não foi possível registrar o agendamento.';
          pushToast('Erro ao agendar', msg, 'danger');
          return null;
        }

        await Promise.all([sb.refreshTable('appointments'), sb.refreshTable('appointment_services')]);
        const created: Appointment = { ...apt, id: rpcRes.data };
        pushToast('Agendamento confirmado', `${apt.serviceName} às ${apt.time}`, 'success');
        return created;
      }

      const created: Appointment = { ...apt, id: uid('apt') };
      setLocalState((prev) => ({
        ...prev,
        appointments: [created, ...prev.appointments],
      }));
      pushToast('Agendamento confirmado', `${created.serviceName} às ${created.time}`, 'success');
      return created;
    },
    [effectiveState.appointments, effectiveState.timeBlocks, sb, pushToast]
  );

  const updateAppointment = useCallback(
    (id: string, patch: Partial<Appointment>) => {
      if (sb.configured) {
        void (async () => {
          const target = effectiveState.appointments.find((a) => a.id === id);
          if (
            patch.status === 'Concluído' &&
            target &&
            target.status !== 'Concluído' &&
            (sb.role === 'admin' || sb.role === 'manager')
          ) {
            const payRes = await paymentsRepo.registerAppointmentPaymentAndCommission(sb.role, {
              appointmentId: id,
              amount: patch.price ?? target.price,
              method: PAYMENT_METHOD_TO_DB(patch.paymentMethod ?? target.paymentMethod),
            });
            if (payRes.error) {
              pushToast('Falha ao concluir e lançar pagamento', payRes.error.safeMessage, 'danger');
              return;
            }
            await Promise.all([
              sb.refreshTable('appointments'),
              sb.refreshTable('payments'),
              sb.refreshTable('commissions'),
            ]);
            pushToast('Atendimento concluído', 'Pagamento e comissão registrados.', 'success');
            return;
          }

          const dbPatch: Record<string, unknown> = {};
          if (patch.status) dbPatch.status = APPOINTMENT_STATUS_TO_DB[patch.status];
          if (patch.notes !== undefined) dbPatch.customer_notes = patch.notes || null;
          if (patch.date || patch.time) {
            const d = patch.date || target?.date || getTodayISO();
            const t = patch.time || target?.time || '09:00';
            const dur = patch.durationMin ?? target?.durationMin ?? 60;
            const startIso = combineLocalDateAndTimeToISO(d, t);
            dbPatch.starts_at = startIso;
            dbPatch.ends_at = new Date(new Date(startIso).getTime() + dur * 60000).toISOString();
          }

          const res = await appointmentsRepo.update(id, dbPatch);
          if (res.error) {
            pushToast('Erro ao atualizar agendamento', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('appointments');
          pushToast('Agendamento atualizado', undefined, 'success');
        })();
        return;
      }

      setLocalState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
      pushToast('Agendamento atualizado', undefined, 'gold');
    },
    [sb, effectiveState.appointments, pushToast]
  );

  const deleteAppointment = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await appointmentsRepo.remove(sb.role, id);
          if (res.error) {
            pushToast('Erro ao remover agendamento', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('appointments');
          pushToast('Agendamento removido', undefined, 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, appointments: prev.appointments.filter((a) => a.id !== id) }));
      pushToast('Agendamento removido', undefined, 'warning');
    },
    [sb, pushToast]
  );

  const requestReschedule = useCallback(
    (id: string, requestedDate: string, requestedTime: string, reason?: string): boolean => {
      const target = effectiveState.appointments.find((a) => a.id === id);
      if (!target) return false;
      if (isSlotBlocked(requestedTime, requestedDate, target.professionalId, effectiveState.appointments, effectiveState.timeBlocks, id)) {
        pushToast('Horário indisponível', 'Escolha outro horário livre na agenda do profissional.', 'warning');
        return false;
      }
      if (sb.configured) {
        void (async () => {
          const noteAppend = `[Solicitação de remarcação: ${requestedDate} ${requestedTime}${reason ? ` — ${reason.trim()}` : ''}]`;
          const res = await appointmentsRepo.update(id, {
            customer_notes: target.notes ? `${target.notes}\n${noteAppend}` : noteAppend,
          });
          if (res.error) {
            pushToast('Erro ao solicitar remarcação', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('appointments');
          pushToast('Remarcação solicitada', `Pedido registrado para ${requestedDate} às ${requestedTime}.`, 'success');
        })();
        return true;
      }
      setLocalState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                rescheduleRequest: {
                  requestedDate,
                  requestedTime,
                  reason: reason?.trim() || undefined,
                  status: 'Pendente',
                  requestedAt: getTodayISO(),
                },
              }
            : a
        ),
      }));
      pushToast('Remarcação solicitada', `Pedido enviado para ${requestedDate} às ${requestedTime}.`, 'success');
      return true;
    },
    [effectiveState.appointments, effectiveState.timeBlocks, sb, pushToast]
  );

  const respondReschedule = useCallback(
    (id: string, decision: 'Aprovada' | 'Recusada'): boolean => {
      const target = effectiveState.appointments.find((a) => a.id === id);
      if (!target || !target.rescheduleRequest) return false;
      if (sb.configured) {
        updateAppointment(id, {
          ...(decision === 'Aprovada'
            ? {
                date: target.rescheduleRequest.requestedDate,
                time: target.rescheduleRequest.requestedTime,
                status: 'Confirmado',
              }
            : {}),
        });
        return true;
      }
      setLocalState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                date: decision === 'Aprovada' ? target.rescheduleRequest!.requestedDate : a.date,
                time: decision === 'Aprovada' ? target.rescheduleRequest!.requestedTime : a.time,
                status: decision === 'Aprovada' ? 'Confirmado' : a.status,
                rescheduleRequest: { ...target.rescheduleRequest!, status: decision },
              }
            : a
        ),
      }));
      pushToast(decision === 'Aprovada' ? 'Remarcação aprovada' : 'Remarcação recusada', undefined, decision === 'Aprovada' ? 'success' : 'warning');
      return true;
    },
    [effectiveState.appointments, sb.configured, updateAppointment, pushToast]
  );

  // Clients
  const createClient = useCallback(
    (client: Omit<ClientItem, 'id' | 'totalSpent' | 'visits' | 'since'>) => {
      if (sb.configured) {
        pushToast(
          'Cadastro individual de clientes',
          'Clientes criam sua própria conta com e-mail e senha na área de acesso.',
          'warning'
        );
        return;
      }
      const created: ClientItem = {
        ...client,
        id: uid('cli'),
        totalSpent: 0,
        visits: 0,
        since: String(new Date().getFullYear()),
      };
      setLocalState((prev) => ({ ...prev, clients: [created, ...prev.clients] }));
      pushToast('Cliente cadastrada', created.name, 'success');
    },
    [sb.configured, pushToast]
  );

  const updateClient = useCallback(
    (id: string, patch: Partial<ClientItem>) => {
      if (sb.configured) {
        void (async () => {
          const isSelf = sb.session?.user?.id === id;
          const dbPatch = {
            ...(patch.name !== undefined ? { full_name: patch.name } : {}),
            ...(patch.phone !== undefined ? { phone: patch.phone || null } : {}),
            ...(patch.imageUrl !== undefined ? { avatar_url: patch.imageUrl || null } : {}),
          };
          const res = isSelf
            ? await profilesRepo.updateSelf(id, dbPatch)
            : await profilesRepo.updateByAdmin(sb.role, id, {
                ...dbPatch,
                ...(patch.active !== undefined ? { is_active: patch.active } : {}),
              });
          if (res.error) {
            pushToast('Erro ao atualizar perfil', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('profiles');
          pushToast('Dados atualizados', undefined, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
      pushToast('Dados atualizados', undefined, 'gold');
    },
    [sb, pushToast]
  );

  const deleteClient = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          // Desativação segura preservando histórico relacional e auditoria
          const res = await profilesRepo.updateByAdmin(sb.role, id, { is_active: false });
          if (res.error) {
            pushToast('Erro ao desativar cliente', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('profiles');
          pushToast('Cliente desativada', 'Conta marcada como inativa no banco.', 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, clients: prev.clients.filter((c) => c.id !== id) }));
      pushToast('Cliente removida', undefined, 'warning');
    },
    [sb, pushToast]
  );

  // Professionals
  const createProfessional = useCallback(
    (pro: Omit<Professional, 'id' | 'completedCount' | 'rating'>) => {
      if (sb.configured) {
        void (async () => {
          const res = await professionalAuthRepo.authorizeProfessional(sb.role, {
            email: pro.email,
            fullName: pro.name,
            phone: pro.phone || undefined,
            commissionRate: pro.commissionRate,
          });
          if (res.error) {
            pushToast('Erro ao pré-autorizar profissional', res.error.safeMessage, 'danger');
            return;
          }
          pushToast(
            'Profissional pré-autorizado',
            'O acesso será ativado quando ele(a) criar conta com este e-mail.',
            'success'
          );
        })();
        return;
      }
      const created: Professional = { ...pro, id: uid('pro'), completedCount: 0, rating: 5.0 };
      setLocalState((prev) => ({ ...prev, professionals: [...prev.professionals, created] }));
      pushToast('Profissional adicionado', created.name, 'success');
    },
    [sb.configured, sb.role, pushToast]
  );

  const updateProfessional = useCallback(
    (id: string, patch: Partial<Professional>) => {
      if (sb.configured) {
        void (async () => {
          if (patch.name !== undefined || patch.phone !== undefined || patch.imageUrl !== undefined || patch.active !== undefined) {
            const profRes =
              sb.role === 'admin'
                ? await profilesRepo.updateByAdmin(sb.role, id, {
                    ...(patch.name !== undefined ? { full_name: patch.name } : {}),
                    ...(patch.phone !== undefined ? { phone: patch.phone || null } : {}),
                    ...(patch.imageUrl !== undefined ? { avatar_url: patch.imageUrl || null } : {}),
                    ...(patch.active !== undefined ? { is_active: patch.active } : {}),
                  })
                : sb.session?.user?.id === id
                ? await profilesRepo.updateSelf(id, {
                    ...(patch.name !== undefined ? { full_name: patch.name } : {}),
                    ...(patch.phone !== undefined ? { phone: patch.phone || null } : {}),
                    ...(patch.imageUrl !== undefined ? { avatar_url: patch.imageUrl || null } : {}),
                  })
                : { data: null, error: null };
            if (profRes.error) {
              pushToast('Erro ao atualizar perfil profissional', profRes.error.safeMessage, 'danger');
              return;
            }
          }

          if (
            patch.bio !== undefined ||
            patch.specialties !== undefined ||
            patch.accentHue !== undefined ||
            patch.commissionRate !== undefined
          ) {
            const current = effectiveState.professionals.find((p) => p.id === id);
            const detRes = await professionalDetailsRepo.upsert(sb.role, {
              user_id: id,
              bio: patch.bio ?? current?.bio ?? null,
              specialties: patch.specialties ?? current?.specialties ?? null,
              color_hex: patch.accentHue ?? current?.accentHue ?? '#C9A449',
              accepts_online_booking: patch.active ?? current?.active ?? true,
              ...(sb.role === 'admin' && patch.commissionRate !== undefined
                ? { commission_rate: patch.commissionRate }
                : {}),
            });
            if (detRes.error) {
              pushToast('Erro ao salvar detalhes do profissional', detRes.error.safeMessage, 'danger');
              return;
            }
          }

          await Promise.all([sb.refreshTable('profiles'), sb.refreshTable('professional_details')]);
          pushToast('Profissional atualizado', undefined, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        professionals: prev.professionals.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
      pushToast('Profissional atualizado', undefined, 'gold');
    },
    [sb, effectiveState.professionals, pushToast]
  );

  const deleteProfessional = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await profilesRepo.updateByAdmin(sb.role, id, { is_active: false });
          if (res.error) {
            pushToast('Erro ao desativar profissional', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('profiles');
          pushToast('Profissional desativado', undefined, 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, professionals: prev.professionals.filter((p) => p.id !== id) }));
      pushToast('Profissional removido', undefined, 'warning');
    },
    [sb, pushToast]
  );

  // Services
  const createService = useCallback(
    (srv: Omit<ServiceItem, 'id'>) => {
      if (sb.configured) {
        void (async () => {
          const matchedCat = sb.data.service_categories.find(
            (c) => c.name.toLowerCase() === srv.category.toLowerCase()
          );
          const res = await servicesRepo.create(sb.role, {
            category_id: matchedCat?.id ?? sb.data.service_categories[0]?.id ?? null,
            name: srv.name,
            description: srv.description || null,
            duration_minutes: srv.durationMin,
            price: srv.price,
            image_url: srv.imageUrl || null,
            is_active: srv.active !== false,
          });
          if (res.error) {
            pushToast('Erro ao criar serviço', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('services');
          pushToast('Serviço cadastrado', srv.name, 'success');
        })();
        return;
      }
      const created: ServiceItem = { ...srv, id: uid('srv') };
      setLocalState((prev) => ({ ...prev, services: [created, ...prev.services] }));
      pushToast('Serviço cadastrado', created.name, 'success');
    },
    [sb, pushToast]
  );

  const updateService = useCallback(
    (id: string, patch: Partial<ServiceItem>) => {
      if (sb.configured) {
        void (async () => {
          const matchedCat = patch.category
            ? sb.data.service_categories.find((c) => c.name.toLowerCase() === patch.category!.toLowerCase())
            : undefined;
          const res = await servicesRepo.update(sb.role, id, {
            ...(matchedCat ? { category_id: matchedCat.id } : {}),
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.description !== undefined ? { description: patch.description || null } : {}),
            ...(patch.durationMin !== undefined ? { duration_minutes: patch.durationMin } : {}),
            ...(patch.price !== undefined ? { price: patch.price } : {}),
            ...(patch.imageUrl !== undefined ? { image_url: patch.imageUrl || null } : {}),
            ...(patch.active !== undefined ? { is_active: patch.active } : {}),
          });
          if (res.error) {
            pushToast('Erro ao atualizar serviço', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('services');
          pushToast('Serviço atualizado', undefined, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        services: prev.services.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      pushToast('Serviço atualizado', undefined, 'gold');
    },
    [sb, pushToast]
  );

  const deleteService = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await servicesRepo.remove(sb.role, id);
          if (res.error) {
            pushToast('Erro ao excluir serviço', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('services');
          pushToast('Serviço excluído', undefined, 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, services: prev.services.filter((s) => s.id !== id) }));
      pushToast('Serviço excluído', undefined, 'warning');
    },
    [sb, pushToast]
  );

  // Products & Stock
  const createProduct = useCallback(
    (prd: Omit<ProductItem, 'id'>) => {
      if (sb.configured) {
        void (async () => {
          const matchedCat = sb.data.product_categories.find(
            (c) => c.name.toLowerCase() === prd.category.toLowerCase()
          );
          const res = await productsRepo.create(sb.role, {
            category_id: matchedCat?.id ?? sb.data.product_categories[0]?.id ?? null,
            name: prd.name,
            description: prd.description || null,
            sku: prd.sku || null,
            price: prd.salePrice,
            stock_quantity: Math.max(0, Math.floor(prd.stock || 0)),
            image_url: prd.imageUrl || null,
            is_active: prd.active !== false,
          });
          if (res.error) {
            pushToast('Erro ao cadastrar produto', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('products');
          pushToast('Produto cadastrado', prd.name, 'success');
        })();
        return;
      }
      const created: ProductItem = { ...prd, id: uid('prd') };
      setLocalState((prev) => ({ ...prev, products: [created, ...prev.products] }));
      pushToast('Produto cadastrado', created.name, 'success');
    },
    [sb, pushToast]
  );

  const updateProduct = useCallback(
    (id: string, patch: Partial<ProductItem>) => {
      if (sb.configured) {
        void (async () => {
          const matchedCat = patch.category
            ? sb.data.product_categories.find((c) => c.name.toLowerCase() === patch.category!.toLowerCase())
            : undefined;
          const res = await productsRepo.update(sb.role, id, {
            ...(matchedCat ? { category_id: matchedCat.id } : {}),
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.description !== undefined ? { description: patch.description || null } : {}),
            ...(patch.sku !== undefined ? { sku: patch.sku || null } : {}),
            ...(patch.salePrice !== undefined ? { price: patch.salePrice } : {}),
            ...(patch.stock !== undefined ? { stock_quantity: Math.max(0, Math.floor(patch.stock)) } : {}),
            ...(patch.imageUrl !== undefined ? { image_url: patch.imageUrl || null } : {}),
            ...(patch.active !== undefined ? { is_active: patch.active } : {}),
          });
          if (res.error) {
            pushToast('Erro ao atualizar produto', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('products');
          pushToast('Produto atualizado', undefined, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
      pushToast('Produto atualizado', undefined, 'gold');
    },
    [sb, pushToast]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await productsRepo.remove(sb.role, id);
          if (res.error) {
            pushToast('Erro ao excluir produto', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('products');
          pushToast('Produto excluído', undefined, 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, products: prev.products.filter((p) => p.id !== id) }));
      pushToast('Produto excluído', undefined, 'warning');
    },
    [sb, pushToast]
  );

  const adjustStock = useCallback(
    (productId: string, type: 'Entrada' | 'Saída' | 'Ajuste', qty: number, reason: string) => {
      if (sb.configured) {
        void (async () => {
          const target = effectiveState.products.find((p) => p.id === productId);
          if (!target) return;
          const delta =
            type === 'Entrada'
              ? Math.abs(Math.floor(qty))
              : type === 'Saída'
              ? -Math.abs(Math.floor(qty))
              : Math.floor(qty) - target.stock;
          if (delta === 0) {
            pushToast('Sem alteração', 'O estoque já está nessa quantidade.', 'gold');
            return;
          }
          const rpcRes = await inventoryMovementsRepo.adjustStockAtomic(sb.role, {
            productId,
            quantityDelta: delta,
            reason: reason || type,
          });
          if (rpcRes.error) {
            const msg = isRpcMissingError(rpcRes.error.code, rpcRes.error.httpStatus)
              ? 'Função adjust_product_stock ainda não aplicada no Supabase.'
              : rpcRes.error.safeMessage;
            pushToast('Erro ao movimentar estoque', msg, 'danger');
            return;
          }
          await Promise.all([sb.refreshTable('products'), sb.refreshTable('inventory_movements')]);
          pushToast('Estoque atualizado', `${type}: saldo agora em ${rpcRes.data ?? target.stock + delta} un.`, 'success');
        })();
        return;
      }
      setLocalState((prev) => {
        const target = prev.products.find((p) => p.id === productId);
        if (!target) return prev;
        const nextStock =
          type === 'Entrada' ? target.stock + qty : type === 'Saída' ? Math.max(0, target.stock - qty) : Math.max(0, qty);
        const mov: StockMovement = {
          id: uid('mov'),
          productId,
          productName: target.name,
          type,
          quantity: qty,
          reason,
          date: getTodayISO(),
          user: 'Administração',
        };
        return {
          ...prev,
          products: prev.products.map((p) => (p.id === productId ? { ...p, stock: nextStock } : p)),
          stockMovements: [mov, ...prev.stockMovements],
        };
      });
      pushToast('Estoque movimentado', `${type}: ${qty} un.`, 'success');
    },
    [sb, effectiveState.products, pushToast]
  );

  // Banners (Supabase real via MiniStoreContext -> vitrine_banners) & Gallery (sem tabela dedicada)
  const createBanner = useCallback(
    (bnr: Omit<BannerItem, 'id'>) => {
      if (sb.configured) {
        pushToast('Use a vitrine oficial', 'Gerencie banners pelo módulo sincronizado vitrine_banners.', 'warning');
        return;
      }
      setLocalState((prev) => ({ ...prev, banners: [...prev.banners, { ...bnr, id: uid('bnr') }] }));
      pushToast('Banner criado', bnr.title, 'success');
    },
    [sb.configured, pushToast]
  );

  const updateBanner = useCallback(
    (id: string, patch: Partial<BannerItem>) => {
      if (sb.configured) return;
      setLocalState((prev) => ({
        ...prev,
        banners: prev.banners.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }));
    },
    [sb.configured]
  );

  const deleteBanner = useCallback(
    (id: string) => {
      if (sb.configured) return;
      setLocalState((prev) => ({ ...prev, banners: prev.banners.filter((b) => b.id !== id) }));
    },
    [sb.configured]
  );

  const reorderBanner = useCallback(
    (id: string, direction: 'up' | 'down') => {
      if (sb.configured) return;
      setLocalState((prev) => {
        const sorted = [...prev.banners].sort((a, b) => a.order - b.order);
        const idx = sorted.findIndex((b) => b.id === id);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return prev;
        [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
        return { ...prev, banners: sorted.map((b, i) => ({ ...b, order: i + 1 })) };
      });
    },
    [sb.configured]
  );

  const addGalleryItems = useCallback(
    (items: Omit<GalleryItem, 'id' | 'createdAt'>[]) => {
      if (sb.configured) {
        warnUnsupportedTable('Galeria de fotos');
        return;
      }
      const created: GalleryItem[] = items.map((item) => ({ ...item, id: uid('gal'), createdAt: getTodayISO() }));
      setLocalState((prev) => ({ ...prev, gallery: [...created, ...prev.gallery] }));
      pushToast(`${created.length} imagem(ns) adicionada(s)`, 'Galeria atualizada.', 'success');
    },
    [sb.configured, warnUnsupportedTable, pushToast]
  );

  const updateGalleryItem = useCallback(
    (id: string, patch: Partial<GalleryItem>) => {
      if (sb.configured) {
        warnUnsupportedTable('Galeria de fotos');
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        gallery: prev.gallery.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
    },
    [sb.configured, warnUnsupportedTable]
  );

  const deleteGalleryItem = useCallback(
    (id: string) => {
      if (sb.configured) {
        warnUnsupportedTable('Galeria de fotos');
        return;
      }
      setLocalState((prev) => ({ ...prev, gallery: prev.gallery.filter((g) => g.id !== id) }));
    },
    [sb.configured, warnUnsupportedTable]
  );

  // Coupons (sem tabela dedicada no SQL oficial)
  const createCoupon = useCallback(
    (c: Omit<PromotionCoupon, 'id'>) => {
      if (sb.configured) {
        warnUnsupportedTable('Cupons e promoções');
        return;
      }
      setLocalState((prev) => ({ ...prev, coupons: [{ ...c, id: uid('cpn') }, ...prev.coupons] }));
      pushToast('Promoção criada', c.code, 'success');
    },
    [sb.configured, warnUnsupportedTable, pushToast]
  );

  const updateCoupon = useCallback(
    (id: string, patch: Partial<PromotionCoupon>) => {
      if (sb.configured) {
        warnUnsupportedTable('Cupons e promoções');
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        coupons: prev.coupons.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [sb.configured, warnUnsupportedTable]
  );

  const deleteCoupon = useCallback(
    (id: string) => {
      if (sb.configured) {
        warnUnsupportedTable('Cupons e promoções');
        return;
      }
      setLocalState((prev) => ({ ...prev, coupons: prev.coupons.filter((c) => c.id !== id) }));
    },
    [sb.configured, warnUnsupportedTable]
  );

  // Finance (payments & expenses reais no Supabase)
  const createTransaction = useCallback(
    (tx: Omit<FinancialTransaction, 'id'>) => {
      if (sb.configured) {
        void (async () => {
          if (tx.type === 'Entrada') {
            const res = await paymentsRepo.create(sb.role, {
              appointment_id: null,
              amount: tx.amount,
              method: PAYMENT_METHOD_TO_DB(tx.paymentMethod),
              status: tx.status === 'Confirmado' ? 'paid' : 'pending',
              external_reference: tx.description,
              paid_at: tx.status === 'Confirmado' ? combineLocalDateAndTimeToISO(tx.date, '12:00') : null,
              created_by: sb.session?.user?.id ?? null,
            });
            if (res.error) {
              pushToast('Erro ao registrar entrada', res.error.safeMessage, 'danger');
              return;
            }
            await sb.refreshTable('payments');
            pushToast('Entrada registrada', tx.description, 'success');
          } else {
            const res = await expensesRepo.create(sb.role, {
              description: tx.description,
              amount: tx.amount,
              category: tx.category || 'Despesa',
              incurred_on: tx.date,
              notes: tx.expenseKind || null,
              created_by: sb.session?.user?.id ?? null,
            });
            if (res.error) {
              pushToast('Erro ao registrar despesa', res.error.safeMessage, 'danger');
              return;
            }
            await sb.refreshTable('expenses');
            pushToast('Despesa registrada', tx.description, 'success');
          }
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, transactions: [{ ...tx, id: uid('fin') }, ...prev.transactions] }));
      pushToast('Lançamento registrado', tx.description, 'success');
    },
    [sb, pushToast]
  );

  const updateTransaction = useCallback(
    (id: string, patch: Partial<FinancialTransaction>) => {
      if (sb.configured) {
        void (async () => {
          if (id.startsWith('pay:')) {
            const rawId = id.slice(4);
            const nextStatus = patch.status === 'Confirmado' ? 'paid' : 'pending';
            const res = await paymentsRepo.updateStatus(
              sb.role,
              rawId,
              nextStatus,
              nextStatus === 'paid' ? new Date().toISOString() : null
            );
            if (res.error) {
              pushToast('Erro ao atualizar pagamento', res.error.safeMessage, 'danger');
              return;
            }
            await sb.refreshTable('payments');
            pushToast('Pagamento atualizado', undefined, 'success');
            return;
          }
          if (id.startsWith('exp:')) {
            const rawId = id.slice(4);
            const res = await expensesRepo.update(sb.role, rawId, {
              ...(patch.description !== undefined ? { description: patch.description } : {}),
              ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
              ...(patch.category !== undefined ? { category: patch.category } : {}),
              ...(patch.date !== undefined ? { incurred_on: patch.date } : {}),
            });
            if (res.error) {
              pushToast('Erro ao atualizar despesa', res.error.safeMessage, 'danger');
              return;
            }
            await sb.refreshTable('expenses');
            pushToast('Despesa atualizada', undefined, 'success');
            return;
          }
          pushToast('Atualização restrita', 'Comissões são gerenciadas pela área de comissões.', 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
    },
    [sb, pushToast]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          if (id.startsWith('exp:')) {
            const res = await expensesRepo.remove(sb.role, id.slice(4));
            if (res.error) {
              pushToast('Erro ao excluir despesa', res.error.safeMessage, 'danger');
              return;
            }
            await sb.refreshTable('expenses');
            pushToast('Despesa excluída', undefined, 'warning');
            return;
          }
          pushToast(
            'Operação bloqueada por auditoria',
            'Pagamentos confirmados e comissões não podem ser excluídos diretamente.',
            'warning'
          );
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }));
    },
    [sb, pushToast]
  );

  const createPaymentMethod = useCallback(
    (pm: Omit<PaymentMethodConfig, 'id'>) => {
      if (sb.configured) {
        pushToast('Métodos oficiais do banco', 'As formas de pagamento seguem o enum oficial do PostgreSQL.', 'warning');
        return;
      }
      setLocalState((prev) => ({ ...prev, paymentMethods: [...prev.paymentMethods, { ...pm, id: uid('pm') }] }));
    },
    [sb.configured, pushToast]
  );

  const updatePaymentMethod = useCallback(
    (idOrMethod: string, patch: Partial<PaymentMethodConfig>) => {
      if (sb.configured) {
        pushToast('Métodos oficiais do banco', 'As formas de pagamento seguem o enum oficial do PostgreSQL.', 'warning');
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        paymentMethods: prev.paymentMethods.map((pm) =>
          pm.id === idOrMethod || pm.method === idOrMethod ? { ...pm, ...patch } : pm
        ),
      }));
    },
    [sb.configured, pushToast]
  );

  const deletePaymentMethod = useCallback(
    (id: string) => {
      if (sb.configured) {
        pushToast('Métodos oficiais do banco', 'As formas de pagamento seguem o enum oficial do PostgreSQL.', 'warning');
        return;
      }
      setLocalState((prev) => ({ ...prev, paymentMethods: prev.paymentMethods.filter((pm) => pm.id !== id) }));
    },
    [sb.configured, pushToast]
  );

  // Social Networks (`social_links` reais)
  const createSocialNetwork = useCallback(
    (item: Omit<SocialNetworkItem, 'id'>) => {
      if (sb.configured) {
        void (async () => {
          const res = await socialLinksRepo.create(sb.role, {
            label: item.name,
            url: item.url,
            icon: item.icon,
            sort_order: item.order,
            is_active: item.active,
          });
          if (res.error) {
            pushToast('Erro ao cadastrar rede social', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('social_links');
          pushToast('Rede social cadastrada', item.name, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, socialNetworks: [...prev.socialNetworks, { ...item, id: uid('soc') }] }));
      pushToast('Rede social cadastrada', item.name, 'success');
    },
    [sb, pushToast]
  );

  const updateSocialNetwork = useCallback(
    (id: string, patch: Partial<SocialNetworkItem>) => {
      if (sb.configured) {
        void (async () => {
          const res = await socialLinksRepo.update(sb.role, id, {
            ...(patch.name !== undefined ? { label: patch.name } : {}),
            ...(patch.url !== undefined ? { url: patch.url } : {}),
            ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
            ...(patch.order !== undefined ? { sort_order: patch.order } : {}),
            ...(patch.active !== undefined ? { is_active: patch.active } : {}),
          });
          if (res.error) {
            pushToast('Erro ao atualizar rede social', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('social_links');
          pushToast('Rede social atualizada', undefined, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        socialNetworks: prev.socialNetworks.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    [sb, pushToast]
  );

  const deleteSocialNetwork = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await socialLinksRepo.remove(sb.role, id);
          if (res.error) {
            pushToast('Erro ao excluir rede social', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('social_links');
          pushToast('Rede social excluída', undefined, 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, socialNetworks: prev.socialNetworks.filter((s) => s.id !== id) }));
    },
    [sb, pushToast]
  );

  const reorderSocialNetwork = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const sorted = [...effectiveState.socialNetworks].sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((s) => s.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
      [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];

      if (sb.configured) {
        void (async () => {
          const a = sorted[idx];
          const b = sorted[swapIdx];
          await Promise.all([
            socialLinksRepo.update(sb.role, a.id, { sort_order: idx + 1 }),
            socialLinksRepo.update(sb.role, b.id, { sort_order: swapIdx + 1 }),
          ]);
          await sb.refreshTable('social_links');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        socialNetworks: sorted.map((s, i) => ({ ...s, order: i + 1 })),
      }));
    },
    [effectiveState.socialNetworks, sb]
  );

  // Day offs (sem tabela dedicada) & Time blocks (`blocked_times` reais)
  const createDayOffRequest = useCallback(
    (req: Omit<DayOffRequest, 'id' | 'status' | 'createdAt'>) => {
      if (sb.configured) {
        void (async () => {
          const res = await blockedTimesRepo.create(sb.role, {
            professional_id: req.professionalId,
            starts_at: combineLocalDateAndTimeToISO(req.date, '08:00'),
            ends_at: combineLocalDateAndTimeToISO(req.date, '20:00'),
            reason: `Folga: ${req.reason}`,
            created_by: sb.session?.user?.id ?? null,
          });
          if (res.error) {
            pushToast('Erro ao registrar bloqueio de folga', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('blocked_times');
          pushToast('Folga registrada como bloqueio', req.date, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        dayOffRequests: [
          { ...req, id: uid('dof'), status: 'Pendente', createdAt: getTodayISO() },
          ...prev.dayOffRequests,
        ],
      }));
    },
    [sb, pushToast]
  );

  const updateDayOffStatus = useCallback(
    (id: string, status: DayOffRequest['status']) => {
      if (sb.configured) {
        warnUnsupportedTable('Fluxo de aprovação de folgas');
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        dayOffRequests: prev.dayOffRequests.map((r) => (r.id === id ? { ...r, status } : r)),
      }));
    },
    [sb.configured, warnUnsupportedTable]
  );

  const createTimeBlock = useCallback(
    (blk: Omit<TimeBlock, 'id'>) => {
      if (sb.configured) {
        void (async () => {
          const res = await blockedTimesRepo.create(sb.role, {
            professional_id: blk.professionalId,
            starts_at: combineLocalDateAndTimeToISO(blk.date, blk.startTime),
            ends_at: combineLocalDateAndTimeToISO(blk.date, blk.endTime),
            reason: blk.reason || 'Horário bloqueado',
            created_by: sb.session?.user?.id ?? null,
          });
          if (res.error) {
            pushToast('Erro ao bloquear horário', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('blocked_times');
          pushToast('Horário bloqueado', `${blk.startTime} às ${blk.endTime}`, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, timeBlocks: [{ ...blk, id: uid('blk') }, ...prev.timeBlocks] }));
      pushToast('Horário bloqueado', `${blk.startTime} às ${blk.endTime}`, 'gold');
    },
    [sb, pushToast]
  );

  const deleteTimeBlock = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await blockedTimesRepo.remove(sb.role, id);
          if (res.error) {
            pushToast('Erro ao remover bloqueio', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('blocked_times');
          pushToast('Bloqueio removido', undefined, 'gold');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, timeBlocks: prev.timeBlocks.filter((b) => b.id !== id) }));
    },
    [sb, pushToast]
  );

  // Notifications (`notifications` reais)
  const markNotificationRead = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await notificationsRepo.markRead(id);
          if (res.error) {
            pushToast('Erro ao atualizar notificação', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('notifications');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
    },
    [sb, pushToast]
  );

  const markAllNotificationsRead = useCallback(
    (audience: 'client' | 'pro' | 'admin') => {
      if (sb.configured) {
        const unread = effectiveState.notifications.filter((n) => !n.read);
        if (unread.length === 0) return;
        void (async () => {
          await Promise.all(unread.map((n) => notificationsRepo.markRead(n.id)));
          await sb.refreshTable('notifications');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.audience === audience || n.audience === 'all' ? { ...n, read: true } : n
        ),
      }));
    },
    [sb, effectiveState.notifications]
  );

  // Admin Users & Salon Settings (`profiles` + `salon_settings` reais)
  const createAdminUser = useCallback(
    (u: Omit<AdminUser, 'id' | 'lastAccess'>) => {
      if (sb.configured) {
        pushToast(
          'Gerencie contas no card Supabase',
          'Use o painel de Contas Individuais para atribuir papéis com segurança.',
          'warning'
        );
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        adminUsers: [...prev.adminUsers, { ...u, id: uid('adm'), lastAccess: 'Nunca acessou' }],
      }));
    },
    [sb.configured, pushToast]
  );

  const updateAdminUser = useCallback(
    (id: string, patch: Partial<AdminUser>) => {
      if (sb.configured) {
        void (async () => {
          const nextRole =
            patch.role === 'Proprietário'
              ? 'admin'
              : patch.role === 'Gerente'
              ? 'manager'
              : undefined;
          if (nextRole) {
            const res = await professionalAuthRepo.assignAccountRole(
              sb.role,
              id,
              nextRole,
              patch.active ?? true
            );
            if (res.error) {
              pushToast('Erro ao atualizar permissões', res.error.safeMessage, 'danger');
              return;
            }
          } else if (patch.active !== undefined) {
            const res = await profilesRepo.updateByAdmin(sb.role, id, { is_active: patch.active });
            if (res.error) {
              pushToast('Erro ao atualizar status', res.error.safeMessage, 'danger');
              return;
            }
          }
          await sb.refreshTable('profiles');
          pushToast('Permissões atualizadas', undefined, 'success');
        })();
        return;
      }
      setLocalState((prev) => ({
        ...prev,
        adminUsers: prev.adminUsers.map((u) => (u.id === id ? { ...u, ...patch } : u)),
      }));
    },
    [sb, pushToast]
  );

  const deleteAdminUser = useCallback(
    (id: string) => {
      if (sb.configured) {
        void (async () => {
          const res = await profilesRepo.updateByAdmin(sb.role, id, { is_active: false });
          if (res.error) {
            pushToast('Erro ao desativar usuário', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('profiles');
          pushToast('Usuário desativado', undefined, 'warning');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, adminUsers: prev.adminUsers.filter((u) => u.id !== id) }));
    },
    [sb, pushToast]
  );

  const updateSettings = useCallback(
    (patch: Partial<SalonSettings>) => {
      if (sb.configured) {
        void (async () => {
          const row = sb.data.salon_settings[0];
          if (!row?.id) {
            pushToast(
              'Configuração inicial ausente',
              'Crie o registro inicial na tabela salon_settings do Supabase.',
              'warning'
            );
            return;
          }
          const res = await salonSettingsRepo.update(sb.role, row.id, {
            ...(patch.name !== undefined ? { salon_name: patch.name } : {}),
            ...(patch.logoDataUrl !== undefined ? { logo_url: patch.logoDataUrl || null } : {}),
            ...(patch.phone !== undefined ? { phone: patch.phone || null } : {}),
            ...(patch.address !== undefined ? { address: patch.address || null } : {}),
            ...(patch.bookingAdvanceHours !== undefined
              ? { booking_lead_time_minutes: Math.max(0, Math.round(patch.bookingAdvanceHours * 60)) }
              : {}),
          });
          if (res.error) {
            pushToast('Erro ao salvar configurações', res.error.safeMessage, 'danger');
            return;
          }
          await sb.refreshTable('salon_settings');
          pushToast('Configurações salvas', 'Dados sincronizados com o Supabase.', 'success');
        })();
        return;
      }
      setLocalState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
      pushToast('Configurações salvas', 'Alterações aplicadas no aplicativo.', 'success');
    },
    [sb, pushToast]
  );

  const resetDemoData = useCallback(() => {
    if (sb.configured) {
      pushToast(
        'Ação indisponível em modo Supabase',
        'Os dados reais do banco não podem ser restaurados para dados demonstrativos.',
        'warning'
      );
      return;
    }
    localStorage.removeItem(STORAGE_KEY);
    setLocalState(defaultPersisted);
    setCart([]);
    pushToast('Dados demonstrativos restaurados', undefined, 'gold');
  }, [sb.configured, pushToast]);

  const toggleFavoriteService = useCallback(
    (id: string) => {
      setPrefs((prev) => {
        const exists = prev.favoriteServiceIds.includes(id);
        return {
          ...prev,
          favoriteServiceIds: exists
            ? prev.favoriteServiceIds.filter((x) => x !== id)
            : [...prev.favoriteServiceIds, id],
        };
      });
      if (!sb.configured) {
        setLocalState((prev) => {
          const exists = prev.favoriteServiceIds.includes(id);
          return {
            ...prev,
            favoriteServiceIds: exists
              ? prev.favoriteServiceIds.filter((x) => x !== id)
              : [...prev.favoriteServiceIds, id],
          };
        });
      }
      pushToast('Favoritos atualizados', undefined, 'gold');
    },
    [sb.configured, pushToast]
  );

  const toggleFavoriteProduct = useCallback(
    (id: string) => {
      setPrefs((prev) => {
        const exists = prev.favoriteProductIds.includes(id);
        return {
          ...prev,
          favoriteProductIds: exists
            ? prev.favoriteProductIds.filter((x) => x !== id)
            : [...prev.favoriteProductIds, id],
        };
      });
      if (!sb.configured) {
        setLocalState((prev) => {
          const exists = prev.favoriteProductIds.includes(id);
          return {
            ...prev,
            favoriteProductIds: exists
              ? prev.favoriteProductIds.filter((x) => x !== id)
              : [...prev.favoriteProductIds, id],
          };
        });
      }
      pushToast('Favoritos atualizados', undefined, 'gold');
    },
    [sb.configured, pushToast]
  );

  const toggleFavoritePro = useCallback(
    (id: string) => {
      setPrefs((prev) => {
        const exists = prev.favoriteProIds.includes(id);
        return {
          ...prev,
          favoriteProIds: exists
            ? prev.favoriteProIds.filter((x) => x !== id)
            : [...prev.favoriteProIds, id],
        };
      });
      if (!sb.configured) {
        setLocalState((prev) => {
          const exists = prev.favoriteProIds.includes(id);
          return {
            ...prev,
            favoriteProIds: exists
              ? prev.favoriteProIds.filter((x) => x !== id)
              : [...prev.favoriteProIds, id],
          };
        });
      }
      pushToast('Favoritos atualizados', undefined, 'gold');
    },
    [sb.configured, pushToast]
  );

  const currentClient =
    effectiveState.clients.find((c) => c.id === currentClientId) ||
    (authClient && authClient.id === currentClientId ? authClient : undefined);
  const currentPro =
    effectiveState.professionals.find((p) => p.id === currentProId) ||
    (authPro && authPro.id === currentProId ? authPro : undefined);
  const currentAdmin =
    effectiveState.adminUsers.find((u) => u.id === currentAdminId) ||
    (authAdmin && authAdmin.id === currentAdminId ? authAdmin : undefined);
  const cartCount = cart.reduce((acc, i) => acc + i.quantity, 0);

  return (
    <AppContext.Provider
      value={{
        ...effectiveState,
        currentClientId,
        currentProId,
        currentAdminId,
        loginClient,
        loginClientSession,
        registerClient,
        logoutClient,
        loginPro,
        loginProSession,
        logoutPro,
        loginAdmin,
        loginAdminSession,
        logoutAdmin,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        checkoutCart,
        createAppointment,
        updateAppointment,
        deleteAppointment,
        requestReschedule,
        respondReschedule,
        createClient,
        updateClient,
        deleteClient,
        createProfessional,
        updateProfessional,
        deleteProfessional,
        createService,
        updateService,
        deleteService,
        createProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        createBanner,
        updateBanner,
        deleteBanner,
        reorderBanner,
        addGalleryItems,
        updateGalleryItem,
        deleteGalleryItem,
        createCoupon,
        updateCoupon,
        deleteCoupon,
        createTransaction,
        updateTransaction,
        deleteTransaction,
        createPaymentMethod,
        updatePaymentMethod,
        deletePaymentMethod,
        createSocialNetwork,
        updateSocialNetwork,
        deleteSocialNetwork,
        reorderSocialNetwork,
        createDayOffRequest,
        updateDayOffStatus,
        createTimeBlock,
        deleteTimeBlock,
        markNotificationRead,
        markAllNotificationsRead,
        createAdminUser,
        updateAdminUser,
        deleteAdminUser,
        updateSettings,
        resetDemoData,
        toasts,
        pushToast,
        dismissToast,
        toggleFavoriteService,
        toggleFavoriteProduct,
        toggleFavoritePro,
        currentClient,
        currentPro,
        currentAdmin,
        cartCount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
